import { DurableObject } from "cloudflare:workers";
import {
  INITIAL_STATE,
  SCHEMA_VERSION,
  TaskEventSchema,
  applyPatch,
  digestSpec,
  goalMet,
  parseSiteSpec,
  reduce,
  viewportClass,
  type Action,
  type Goal,
  type Patch,
  type SiteSpec,
  type SiteState,
  type TaskEvent,
  type ViewportClass,
} from "@intentos/contracts";
import type {
  AbState,
  Analysis,
  AnalyzeRequest,
  AttemptView,
  Candidate,
  ClientMessage,
  GuestDelta,
  GuestSnapshot,
  HostDelta,
  HostSnapshot,
  NoteClassification,
  NoteView,
  Outcome,
  PatchExport,
  RevisionAction,
  RevisionView,
  RoomMeta,
  ServerMessage,
  SessionView,
} from "../shared/api.ts";
import { EMBED_MODEL, MAX_BATCH, classifyVector } from "../shared/classify.ts";
import { diagnose } from "../shared/diagnosis.ts";
import { metrics, splitByRepeat } from "../shared/evidence.ts";
import { LIMITS } from "../shared/limits.ts";
import { componentKind, searchPatches } from "../shared/patchsearch.ts";
import { CATEGORIES, normaliseNote, type Category } from "../shared/taxonomy.ts";
import type { PlaytestEnv } from "./playtest.ts";
import { fixtureEmbedder, getAnchors, liveEmbedder, type Embedder } from "./embed.ts";
import { constantTimeEqual, randomToken, REQUEST_ID_RE, sha256Hex, TOKEN_RE } from "./security.ts";

export interface Reply {
  status: number;
  body: unknown;
}

const ok = (body: unknown, status = 200): Reply => ({ status, body });
const err = (status: number, code: string, error: string, extra: Record<string, unknown> = {}): Reply => ({ status, body: { error, code, ...extra } });

type Actor = { role: "host" } | { role: "guest"; session: SessionRow };

type SessionRow = {
  id: string;
  label: string;
  joined_at: number;
  arm: string | null;
  assigned_rev: number;
  first_rev: number;
  left_at: number | null;
  viewport: string;
  during_ab: number;
  notes: number;
  last_note_at: number;
  events: number;
};

type AttemptRow = {
  id: number;
  session: string;
  rev: number;
  epoch: string;
  started_t: number;
  outcome: Outcome;
  duration: number | null;
  actions: number;
  misses: number;
  rejected: number;
  claimed: number;
  mismatch: number;
  state: string;
  path: string;
  acts: string;
  created_at: number;
};

interface WsAttachment {
  role: "host" | "guest";
  session: string | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS revisions (rev INTEGER PRIMARY KEY, spec TEXT NOT NULL, digest TEXT NOT NULL, kind TEXT NOT NULL, parent INTEGER, patch TEXT, changed TEXT NOT NULL, note TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, label TEXT NOT NULL, joined_at INTEGER NOT NULL, arm TEXT, assigned_rev INTEGER NOT NULL, first_rev INTEGER NOT NULL, left_at INTEGER, viewport TEXT NOT NULL, during_ab INTEGER NOT NULL DEFAULT 0, notes INTEGER NOT NULL DEFAULT 0, last_note_at INTEGER NOT NULL DEFAULT 0, events INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS joins (at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS requests (key TEXT PRIMARY KEY, status INTEGER NOT NULL, body TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT NOT NULL, rev INTEGER NOT NULL, epoch TEXT NOT NULL, seq INTEGER NOT NULL, type TEXT NOT NULL, t INTEGER NOT NULL, component TEXT, action TEXT, target TEXT, outcome TEXT, viewport TEXT NOT NULL, received_at INTEGER NOT NULL, UNIQUE(session, epoch, seq, type));
CREATE TABLE IF NOT EXISTS attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT NOT NULL, rev INTEGER NOT NULL, epoch TEXT NOT NULL, started_t INTEGER NOT NULL, outcome TEXT NOT NULL, duration INTEGER, actions INTEGER NOT NULL DEFAULT 0, misses INTEGER NOT NULL DEFAULT 0, rejected INTEGER NOT NULL DEFAULT 0, claimed INTEGER NOT NULL DEFAULT 0, mismatch INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL, path TEXT NOT NULL, acts TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, session TEXT NOT NULL, rev INTEGER NOT NULL, component TEXT NOT NULL, text TEXT NOT NULL, norm TEXT NOT NULL, created_at INTEGER NOT NULL, classification TEXT);
CREATE TABLE IF NOT EXISTS vectors (norm TEXT NOT NULL, rev INTEGER NOT NULL, vec BLOB NOT NULL, batch TEXT NOT NULL, PRIMARY KEY (norm, rev));
CREATE TABLE IF NOT EXISTS batches (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, digest TEXT NOT NULL, status TEXT NOT NULL, texts INTEGER NOT NULL, created_at INTEGER NOT NULL, finished_at INTEGER, input_tokens INTEGER, neurons REAL, error TEXT);
CREATE TABLE IF NOT EXISTS analyses (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL);
`;

export class PlaytestRoom extends DurableObject<PlaytestEnv> {
  private specCache = new Map<number, SiteSpec>();
  private closed = false;

  private get sql() {
    return this.ctx.storage.sql;
  }

  private now(): number {
    return Date.now();
  }

  private hasRoom(): boolean {
    if (this.closed) return false;
    const t = this.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray();
    if (!t.length) return false;
    return this.sql.exec("SELECT value FROM meta WHERE key = 'id'").toArray().length > 0;
  }

  private meta(key: string): string | null {
    const r = this.sql.exec<{ value: string }>("SELECT value FROM meta WHERE key = ?", key).toArray();
    return r[0]?.value ?? null;
  }

  private setMeta(key: string, value: string | number): void {
    this.sql.exec("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, String(value));
  }

  private num(key: string): number {
    return Number(this.meta(key) ?? "0");
  }

  private async purge(reason: string): Promise<void> {
    this.closed = true;
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(JSON.stringify({ type: "closed", reason } satisfies ServerMessage));
        ws.close(4000, reason.slice(0, 100));
      } catch {}
    }
    this.specCache.clear();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private async alive(): Promise<Reply | null> {
    if (!this.hasRoom()) return err(404, "no_room", "This room does not exist or has been closed.");
    if (this.now() >= this.num("expires_at")) {
      await this.purge("This room has expired.");
      return err(410, "expired", "This room has expired.");
    }
    return null;
  }

  private spec(rev: number): SiteSpec {
    const cached = this.specCache.get(rev);
    if (cached) return cached;
    const row = this.sql.exec<{ spec: string }>("SELECT spec FROM revisions WHERE rev = ?", rev).toArray()[0];
    if (!row) throw new Error("missing revision");
    const spec = JSON.parse(row.spec) as SiteSpec;
    this.specCache.set(rev, spec);
    return spec;
  }

  private goal(): Goal {
    return JSON.parse(this.meta("goal")!) as Goal;
  }

  private liveRev(): number {
    return this.num("live_rev");
  }

  private ab(): AbState | null {
    const v = this.meta("ab");
    return v ? (JSON.parse(v) as AbState) : null;
  }

  private embedder(): Embedder {
    return this.meta("ai_mode") === "fixture" ? fixtureEmbedder() : liveEmbedder(this.env.AI, LIMITS.aiTimeoutMs);
  }

  private async authenticate(token: string | null): Promise<Actor | null> {
    if (!token || !TOKEN_RE.test(token)) return null;
    const hash = await sha256Hex(token);
    const hostHash = this.meta("host_hash");
    if (hostHash && (await constantTimeEqual(hash, hostHash))) return { role: "host" };
    const s = this.sql.exec<SessionRow>("SELECT * FROM sessions WHERE token_hash = ? AND left_at IS NULL", hash).toArray()[0];
    return s ? { role: "guest", session: s } : null;
  }

  private cachedRequest(key: string): Reply | null {
    const r = this.sql.exec<{ status: number; body: string | null }>("SELECT status, body FROM requests WHERE key = ?", key).toArray()[0];
    if (!r) return null;
    if (r.status === 0) return err(409, "in_progress", "That request is still running.");
    const body = JSON.parse(r.body ?? "null");
    return ok(body && typeof body === "object" ? { ...body, replayed: true } : body, r.status);
  }

  private remember(key: string, reply: Reply): Reply {
    this.sql.exec("INSERT INTO requests (key, status, body, at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET status = excluded.status, body = excluded.body", key, reply.status, JSON.stringify(reply.body), this.now());
    return reply;
  }

  private nextSeq(audience: "host" | "guest"): number {
    const k = `${audience}_seq`;
    const n = this.num(k) + 1;
    this.setMeta(k, n);
    return n;
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {}
  }

  private broadcastHost(delta: HostDelta): void {
    const seq = this.nextSeq("host");
    for (const ws of this.ctx.getWebSockets("host")) this.send(ws, { type: "delta", seq, delta });
  }

  private broadcastGuests(delta: GuestDelta): void {
    const seq = this.nextSeq("guest");
    for (const ws of this.ctx.getWebSockets("guest")) this.send(ws, { type: "delta", seq, delta });
  }

  async init(args: { roomId: string; hostHash: string; inviteHash: string; spec: SiteSpec; goal: Goal; ttlMs: number; aiMode: "live" | "fixture" }): Promise<Reply> {
    if (this.hasRoom()) return err(409, "exists", "Room already exists.");
    this.closed = false;
    this.sql.exec(SCHEMA);
    const now = this.now();
    const spec = { ...args.spec, revision: 0 };
    const digest = await digestSpec(spec);
    this.ctx.storage.transactionSync(() => {
      this.setMeta("id", args.roomId);
      this.setMeta("created_at", now);
      this.setMeta("expires_at", now + args.ttlMs);
      this.setMeta("host_hash", args.hostHash);
      this.setMeta("invite_hash", args.inviteHash);
      this.setMeta("goal", JSON.stringify(args.goal));
      this.setMeta("live_rev", 0);
      this.setMeta("ai_mode", args.aiMode);
      this.setMeta("ai_calls", 0);
      this.setMeta("host_seq", 0);
      this.setMeta("guest_seq", 0);
      this.sql.exec("INSERT INTO revisions (rev, spec, digest, kind, parent, patch, changed, note, created_at) VALUES (0, ?, ?, 'initial', NULL, NULL, '[]', 'Shared version', ?)", JSON.stringify(spec), digest, now);
    });
    await this.ctx.storage.setAlarm(now + args.ttlMs);
    return ok({ expiresAt: now + args.ttlMs });
  }

  async alarm(): Promise<void> {
    if (!this.hasRoom()) {
      await this.ctx.storage.deleteAll();
      return;
    }
    const exp = this.num("expires_at");
    if (this.now() >= exp - 1000) await this.purge("This room has expired.");
    else await this.ctx.storage.setAlarm(exp);
  }

  async join(args: { invite: string; viewport: ViewportClass; consent: boolean }): Promise<Reply> {
    const dead = await this.alive();
    if (dead) return dead;
    if (!args.consent) return err(400, "consent", "Consent is needed to join.");
    if (!TOKEN_RE.test(args.invite) || !(await constantTimeEqual(await sha256Hex(args.invite), this.meta("invite_hash")!)))
      return err(403, "bad_invite", "This invite link is not valid for this room.");
    const now = this.now();
    this.sql.exec("DELETE FROM joins WHERE at < ?", now - LIMITS.joinWindowMs);
    const recent = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM joins").one().n;
    if (recent >= LIMITS.joinBurst) return err(429, "join_throttled", "Too many people joined at once. Try again in a few seconds.");
    const total = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM sessions").one().n;
    if (total >= LIMITS.maxSessions) return err(429, "room_full", "This room is full.");
    const id = randomToken(9);
    const token = randomToken(32);
    const ab = this.ab();
    const live = this.liveRev();
    let arm: "A" | "B" | null = null;
    let rev = live;
    if (ab?.active) {
      arm = (crypto.getRandomValues(new Uint8Array(1))[0]! & 1) === 0 ? "A" : "B";
      rev = arm === "A" ? ab.aRev : ab.bRev;
    }
    const label = `Tester ${total + 1}`;
    this.sql.exec("INSERT INTO joins (at) VALUES (?)", now);
    this.sql.exec(
      "INSERT INTO sessions (id, token_hash, label, joined_at, arm, assigned_rev, first_rev, viewport, during_ab) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id,
      await sha256Hex(token),
      label,
      now,
      arm,
      rev,
      rev,
      args.viewport,
      ab?.active ? 1 : 0,
    );
    this.broadcastHost({ kind: "session", session: this.sessionView(this.sessionRow(id)!) });
    this.broadcastHost({ kind: "room", room: this.roomMeta() });
    return ok({ sessionId: id, sessionToken: token, expiresAt: this.num("expires_at") });
  }

  private sessionRow(id: string): SessionRow | undefined {
    return this.sql.exec<SessionRow>("SELECT * FROM sessions WHERE id = ?", id).toArray()[0];
  }

  private sessionView(s: SessionRow): SessionView {
    return {
      id: s.id,
      label: s.label,
      joinedAt: s.joined_at,
      arm: (s.arm as "A" | "B" | null) ?? null,
      assignedRev: s.assigned_rev,
      firstRev: s.first_rev,
      left: s.left_at !== null,
      viewport: s.viewport as ViewportClass,
      joinedDuringAb: s.during_ab === 1,
    };
  }

  private attemptView(a: AttemptRow): AttemptView {
    return {
      id: a.id,
      session: a.session,
      rev: a.rev,
      outcome: a.outcome,
      startedAt: a.created_at,
      durationMs: a.duration,
      actions: a.actions,
      misses: a.misses,
      rejected: a.rejected,
      claimedGoal: a.claimed === 1,
      claimMismatch: a.mismatch === 1,
      path: JSON.parse(a.path) as string[],
    };
  }

  private componentLabel(componentId: string, rev: number): string {
    const spec = this.spec(rev);
    const [kind, ...parts] = componentId.split(":");
    const fixture = (id: string | undefined) => (spec.content.kind === "tournament" ? spec.content.fixtures.find((f) => f.id === id) : undefined);
    if (kind === "action") {
      const f = fixture(parts[1]);
      return f ? `${spec.primaryAction.label} control, ${f.category} ${f.time ?? ""}`.trim() : `${spec.primaryAction.label} control`;
    }
    if (kind === "row") {
      const f = fixture(parts[0]);
      return f ? `Match row, ${f.category} ${f.time ?? ""}`.trim() : "List row";
    }
    const names: Record<string, string> = { card: "Card", filter: "Filter", section: "Section", heading: "Heading", nav: "Navigation" };
    return names[kind ?? ""] ?? "Page";
  }

  private noteViews(): NoteView[] {
    const rows = this.sql
      .exec<{ id: number; session: string; rev: number; component: string; text: string; norm: string; created_at: number; classification: string | null; label: string }>(
        "SELECT n.*, s.label FROM notes n JOIN sessions s ON s.id = n.session ORDER BY n.id",
      )
      .toArray();
    const firstByKey = new Map<string, number>();
    const dupCount = new Map<number, number>();
    const out: NoteView[] = [];
    for (const r of rows) {
      const key = `${r.rev}\u0000${r.norm}`;
      const first = firstByKey.get(key);
      if (first !== undefined) {
        dupCount.set(first, (dupCount.get(first) ?? 0) + 1);
      } else firstByKey.set(key, r.id);
      out.push({
        id: r.id,
        session: r.session,
        sessionLabel: r.label,
        rev: r.rev,
        componentId: r.component,
        componentLabel: this.componentLabel(r.component, r.rev),
        text: r.text,
        norm: r.norm,
        createdAt: r.created_at,
        duplicates: 0,
        classification: r.classification ? (JSON.parse(r.classification) as NoteClassification) : null,
      });
    }
    for (const n of out) n.duplicates = dupCount.get(n.id) ?? 0;
    return out;
  }

  private roomMeta(): RoomMeta {
    const count = (t: string) => this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`).one().n;
    return {
      id: this.meta("id")!,
      createdAt: this.num("created_at"),
      expiresAt: this.num("expires_at"),
      goal: this.goal(),
      liveRev: this.liveRev(),
      aiMode: this.meta("ai_mode") === "fixture" ? "fixture" : "live",
      usage: { sessions: count("sessions"), notes: count("notes"), aiCalls: this.num("ai_calls"), events: count("events"), revisions: count("revisions") },
      caps: { sessions: LIMITS.maxSessions, notes: LIMITS.maxNotesPerRoom, aiCalls: LIMITS.maxAiCallsPerRoom, events: LIMITS.maxEventsPerRoom, revisions: LIMITS.maxRevisions },
      ab: this.ab(),
    };
  }

  private revisionViews(): RevisionView[] {
    return this.sql
      .exec<{ rev: number; digest: string; kind: string; parent: number | null; created_at: number; patch: string | null; changed: string; note: string }>(
        "SELECT rev, digest, kind, parent, created_at, patch, changed, note FROM revisions ORDER BY rev",
      )
      .toArray()
      .map((r) => ({
        rev: r.rev,
        digest: r.digest,
        kind: r.kind as RevisionView["kind"],
        parent: r.parent,
        createdAt: r.created_at,
        patch: r.patch ? (JSON.parse(r.patch) as Patch) : null,
        changedPaths: JSON.parse(r.changed),
        note: r.note,
      }));
  }

  private latestAnalysis(): Analysis | null {
    const r = this.sql.exec<{ body: string }>("SELECT body FROM analyses ORDER BY created_at DESC LIMIT 1").toArray()[0];
    return r ? (JSON.parse(r.body) as Analysis) : null;
  }

  private hostSnapshot(): HostSnapshot {
    return {
      role: "host",
      seq: this.num("host_seq"),
      room: this.roomMeta(),
      liveSpec: this.spec(this.liveRev()),
      revisions: this.revisionViews(),
      sessions: this.sql.exec<SessionRow>("SELECT * FROM sessions ORDER BY joined_at").toArray().map((s) => this.sessionView(s)),
      attempts: this.sql.exec<AttemptRow>("SELECT * FROM attempts ORDER BY id").toArray().map((a) => this.attemptView(a)),
      notes: this.noteViews(),
      analysis: this.latestAnalysis(),
    };
  }

  private guestSnapshot(s: SessionRow): GuestSnapshot {
    return {
      role: "guest",
      seq: this.num("guest_seq"),
      sessionId: s.id,
      label: s.label,
      expiresAt: this.num("expires_at"),
      goal: this.goal(),
      spec: this.spec(s.assigned_rev),
      notesLeft: Math.max(0, LIMITS.maxNotesPerSession - s.notes),
      myAttempts: this.sql
        .exec<{ rev: number; outcome: Outcome }>("SELECT rev, outcome FROM attempts WHERE session = ? ORDER BY id", s.id)
        .toArray()
        .map((a) => ({ rev: a.rev, outcome: a.outcome })),
    };
  }

  async state(token: string | null): Promise<Reply> {
    const dead = await this.alive();
    if (dead) return dead;
    const actor = await this.authenticate(token);
    if (!actor) return err(403, "forbidden", "You do not have access to this room.");
    return ok(actor.role === "host" ? this.hostSnapshot() : this.guestSnapshot(actor.session));
  }

  async events(token: string | null, body: unknown): Promise<Reply> {
    const dead = await this.alive();
    if (dead) return dead;
    const actor = await this.authenticate(token);
    if (!actor) return err(403, "forbidden", "You do not have access to this room.");
    if (actor.role !== "guest") return err(403, "guest_only", "Only testers send task events.");
    const b = body as { requestId?: unknown; expectedRevision?: unknown; epoch?: unknown; events?: unknown };
    if (typeof b?.requestId !== "string" || !REQUEST_ID_RE.test(b.requestId)) return err(400, "bad_request_id", "Missing request ID.");
    if (typeof b.epoch !== "string" || !/^[A-Za-z0-9_-]{6,32}$/.test(b.epoch)) return err(400, "bad_epoch", "Missing page load ID.");
    if (!Array.isArray(b.events) || b.events.length === 0 || b.events.length > LIMITS.maxEventsPerRequest) return err(400, "bad_events", "Send between 1 and 40 events.");
    const key = `${actor.session.id}:${b.requestId}`;
    const cached = this.cachedRequest(key);
    if (cached) return cached;
    const s = actor.session;
    if (b.expectedRevision !== s.assigned_rev) return err(409, "stale_revision", "The page changed. Reload the latest version.", { liveRev: s.assigned_rev });
    const parsed: TaskEvent[] = [];
    for (const raw of b.events) {
      const p = TaskEventSchema.safeParse(raw);
      if (!p.success || p.data.revision !== s.assigned_rev) return err(400, "bad_event", "An event was not in the expected format.");
      parsed.push(p.data);
    }
    const roomEvents = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM events").one().n;
    if (s.events + parsed.length > LIMITS.maxEventsPerSession || roomEvents + parsed.length > LIMITS.maxEventsPerRoom)
      return this.remember(key, err(429, "event_cap", "This room has recorded as many events as it can hold."));
    const spec = this.spec(s.assigned_rev);
    const goal = this.goal();
    const now = this.now();
    let accepted = 0;
    let duplicates = 0;
    let noteStatus: "none" | "stored" | "throttled" | "limit" | "empty" = "none";
    const touched = new Set<number>();
    const newNotes: number[] = [];
    const epoch = b.epoch;
    const openAttempt = (t: number): AttemptRow => {
      const cur = this.sql.exec<AttemptRow>("SELECT * FROM attempts WHERE session = ? AND epoch = ? AND rev = ? ORDER BY id DESC LIMIT 1", s.id, epoch, s.assigned_rev).toArray()[0];
      if (cur) return cur;
      return this.createAttempt(s.id, s.assigned_rev, epoch, t, now);
    };
    this.ctx.storage.transactionSync(() => {
      for (const ev of parsed) {
        const ins = this.sql.exec(
          "INSERT INTO events (session, rev, epoch, seq, type, t, component, action, target, outcome, viewport, received_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id",
          s.id,
          ev.revision,
          epoch,
          ev.seq,
          ev.type,
          ev.t,
          "componentId" in ev ? ev.componentId : null,
          ev.type === "action" ? ev.action : null,
          ev.type === "action" ? ev.targetId : null,
          ev.type === "target_selected" ? ev.outcome : null,
          ev.viewport,
          now,
        );
        if (ins.toArray().length === 0) {
          duplicates++;
          continue;
        }
        accepted++;
        if (ev.type === "task_start") {
          const prev = this.sql.exec<AttemptRow>("SELECT * FROM attempts WHERE session = ? AND rev = ? AND outcome = 'open'", s.id, s.assigned_rev).toArray();
          for (const p of prev) {
            this.sql.exec("UPDATE attempts SET outcome = 'abandoned' WHERE id = ?", p.id);
            touched.add(p.id);
          }
          touched.add(this.createAttempt(s.id, s.assigned_rev, epoch, ev.t, now).id);
          continue;
        }
        if (ev.type === "feedback") {
          const text = ev.note.trim();
          if (!text) {
            noteStatus = "empty";
            continue;
          }
          const sess = this.sessionRow(s.id)!;
          const roomNotes = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM notes").one().n;
          if (sess.notes >= LIMITS.maxNotesPerSession || roomNotes >= LIMITS.maxNotesPerRoom) {
            noteStatus = "limit";
            continue;
          }
          if (now - sess.last_note_at < LIMITS.noteGapMs) {
            noteStatus = "throttled";
            continue;
          }
          const r = this.sql.exec<{ id: number }>(
            "INSERT INTO notes (session, rev, component, text, norm, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
            s.id,
            s.assigned_rev,
            ev.componentId,
            text,
            normaliseNote(text),
            now,
          ).one();
          this.sql.exec("UPDATE sessions SET notes = notes + 1, last_note_at = ? WHERE id = ?", now, s.id);
          newNotes.push(r.id);
          noteStatus = "stored";
          continue;
        }
        const a = openAttempt(ev.t);
        touched.add(a.id);
        const path = JSON.parse(a.path) as string[];
        if (ev.type === "target_selected") {
          if (path.length < LIMITS.maxPathSteps) path.push(`${ev.outcome === "miss" ? "miss" : "tap"}>${ev.componentId}`);
          this.sql.exec("UPDATE attempts SET misses = misses + ?, path = ? WHERE id = ?", ev.outcome === "miss" ? 1 : 0, JSON.stringify(path), a.id);
        } else if (ev.type === "action") {
          const acts = JSON.parse(a.acts) as Action[];
          const state = JSON.parse(a.state) as SiteState;
          const action: Action = { type: ev.action, targetId: ev.targetId };
          const r = reduce(spec, state, action);
          if (acts.length < LIMITS.maxActionsPerAttempt) acts.push(action);
          if (path.length < LIMITS.maxPathSteps) path.push(`act>${ev.componentId}`);
          const next = r.ok ? r.state : state;
          const reached = a.outcome === "open" && goalMet(goal, next);
          this.sql.exec(
            "UPDATE attempts SET actions = actions + 1, rejected = rejected + ?, state = ?, acts = ?, path = ?, outcome = ?, duration = ? WHERE id = ?",
            r.ok ? 0 : 1,
            JSON.stringify(next),
            JSON.stringify(acts),
            JSON.stringify(path),
            reached ? "success" : a.outcome,
            reached ? Math.max(0, ev.t - a.started_t) : a.duration,
            a.id,
          );
        } else if (ev.type === "goal_reached") {
          const state = JSON.parse(a.state) as SiteState;
          this.sql.exec("UPDATE attempts SET claimed = 1, mismatch = ? WHERE id = ?", goalMet(goal, state) ? 0 : 1, a.id);
        } else if (ev.type === "give_up") {
          if (a.outcome === "open") this.sql.exec("UPDATE attempts SET outcome = 'gave_up' WHERE id = ?", a.id);
        }
      }
      this.sql.exec("UPDATE sessions SET events = events + ? WHERE id = ?", accepted, s.id);
    });
    for (const id of touched) {
      const row = this.sql.exec<AttemptRow>("SELECT * FROM attempts WHERE id = ?", id).toArray()[0];
      if (row) this.broadcastHost({ kind: "attempt", attempt: this.attemptView(row) });
    }
    if (newNotes.length) {
      const views = this.noteViews();
      for (const id of newNotes) {
        const v = views.find((n) => n.id === id);
        if (v) this.broadcastHost({ kind: "note", note: v });
      }
    }
    if (accepted) this.broadcastHost({ kind: "room", room: this.roomMeta() });
    return this.remember(key, ok({ accepted, duplicates, rejected: 0, replayed: false, noteStatus }));
  }

  private createAttempt(session: string, rev: number, epoch: string, t: number, now: number): AttemptRow {
    return this.sql
      .exec<AttemptRow>(
        "INSERT INTO attempts (session, rev, epoch, started_t, outcome, state, path, acts, created_at) VALUES (?, ?, ?, ?, 'open', ?, '[]', '[]', ?) RETURNING *",
        session,
        rev,
        epoch,
        t,
        JSON.stringify(INITIAL_STATE),
        now,
      )
      .one();
  }

  async leave(token: string | null): Promise<Reply> {
    const dead = await this.alive();
    if (dead) return dead;
    const actor = await this.authenticate(token);
    if (!actor || actor.role !== "guest") return err(403, "forbidden", "You do not have access to this room.");
    const id = actor.session.id;
    this.ctx.storage.transactionSync(() => {
      this.sql.exec("DELETE FROM notes WHERE session = ?", id);
      this.sql.exec("DELETE FROM vectors WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.norm = vectors.norm AND n.rev = vectors.rev)");
      this.sql.exec("UPDATE sessions SET left_at = ?, token_hash = ? WHERE id = ?", this.now(), `left:${randomToken(16)}`, id);
      this.sql.exec("UPDATE attempts SET outcome = 'abandoned' WHERE session = ? AND outcome = 'open'", id);
    });
    for (const ws of this.ctx.getWebSockets(`s:${id}`)) ws.close(4001, "left");
    this.broadcastHost({ kind: "notes_removed", session: id });
    this.broadcastHost({ kind: "session", session: this.sessionView(this.sessionRow(id)!) });
    return ok({ left: true });
  }

  async analyze(token: string | null, body: unknown): Promise<Reply> {
    const dead = await this.alive();
    if (dead) return dead;
    const actor = await this.authenticate(token);
    if (!actor) return err(403, "forbidden", "You do not have access to this room.");
    if (actor.role !== "host") return err(403, "host_only", "Only the host can analyse feedback.");
    const b = body as AnalyzeRequest;
    if (typeof b?.requestId !== "string" || !REQUEST_ID_RE.test(b.requestId)) return err(400, "bad_request_id", "Missing request ID.");
    const key = `host:${b.requestId}`;
    const cached = this.cachedRequest(key);
    if (cached) return cached;
    const rev = this.liveRev();
    if (b.expectedRevision !== rev) return err(409, "stale_revision", "The live version changed. Refresh and try again.", { liveRev: rev });
    const digest = (this.sql.exec<{ digest: string }>("SELECT digest FROM revisions WHERE rev = ?", rev).one()).digest;

    if (b.manual) {
      const m = b.manual;
      if (typeof m.noteId !== "number" || !(CATEGORIES as readonly string[]).includes(m.category)) return err(400, "bad_manual", "Pick one of the listed issues.");
      const note = this.sql.exec<{ id: number; norm: string; rev: number; classification: string | null }>("SELECT id, norm, rev, classification FROM notes WHERE id = ?", m.noteId).toArray()[0];
      if (!note) return err(404, "no_note", "That note was removed.");
      const prev = note.classification ? (JSON.parse(note.classification) as NoteClassification) : null;
      const manual: NoteClassification = { ...(prev ?? { reason: null, best: null, runnerUp: null, contrast: null, provenance: null }), source: "manual", status: "manual", category: m.category as Category };
      this.sql.exec("UPDATE notes SET classification = ? WHERE rev = ? AND norm = ?", JSON.stringify(manual), note.rev, note.norm);
      const before = this.latestAnalysis();
      const ai: Analysis["ai"] =
        before && before.rev === rev
          ? { ...before.ai, message: `${before.ai.message.replace(/ One note was then picked by hand\.$/, "")} One note was then picked by hand.` }
          : { status: "skipped", message: "Issue picked by hand. No AI call was made.", callsMade: 0, textsEmbedded: 0, textsReused: 0, duplicateNotes: 0, callsAvoidedByDedupe: 0, inputTokens: null, neurons: null };
      const a = await this.buildAnalysis(rev, digest, prev?.provenance?.mode ?? this.embedder().mode, ai);
      return this.remember(key, ok(a));
    }

    this.sql.exec("UPDATE batches SET status = 'lost', finished_at = ? WHERE status = 'reserved' AND created_at < ?", this.now(), this.now() - 4 * LIMITS.aiTimeoutMs);
    if (this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM batches WHERE status = 'reserved'").one().n > 0) return err(409, "in_progress", "An analysis is already running.");
    const notes = this.sql.exec<{ id: number; text: string; norm: string; classification: string | null }>("SELECT id, text, norm, classification FROM notes WHERE rev = ? ORDER BY id", rev).toArray();
    const groups = new Map<string, { text: string; ids: number[] }>();
    for (const n of notes) {
      const g = groups.get(n.norm);
      if (g) g.ids.push(n.id);
      else groups.set(n.norm, { text: n.text, ids: [n.id] });
    }
    const pendingNorms = [...groups.entries()].filter(([norm]) => {
      const cls = notes.find((n) => n.norm === norm)?.classification;
      return !cls || (JSON.parse(cls) as NoteClassification).source !== "manual";
    });
    const haveVec = new Set(this.sql.exec<{ norm: string }>("SELECT norm FROM vectors WHERE rev = ?", rev).toArray().map((r) => r.norm));
    const toEmbed = pendingNorms.filter(([norm]) => !haveVec.has(norm));
    const reused = pendingNorms.length - toEmbed.length;
    const duplicateNotes = notes.length - groups.size;
    const chunks: { id: string; items: [string, { text: string; ids: number[] }][] }[] = [];
    for (let i = 0; i < toEmbed.length; i += MAX_BATCH) chunks.push({ id: `b-${randomToken(9)}`, items: toEmbed.slice(i, i + MAX_BATCH) });
    const naiveCalls = Math.ceil(notes.filter((n) => pendingNorms.some(([norm]) => norm === n.norm)).length / MAX_BATCH);
    const embedder = this.embedder();

    let reservedChunks = chunks;
    let quotaHit = false;
    this.sql.exec("INSERT INTO requests (key, status, body, at) VALUES (?, 0, NULL, ?)", key, this.now());
    this.ctx.storage.transactionSync(() => {
      const used = this.num("ai_calls");
      const room = Math.max(0, LIMITS.maxAiCallsPerRoom - used);
      if (chunks.length > room) {
        reservedChunks = chunks.slice(0, room);
        quotaHit = true;
      }
      for (const c of reservedChunks)
        this.sql.exec("INSERT INTO batches (id, rev, digest, status, texts, created_at) VALUES (?, ?, ?, 'reserved', ?, ?)", c.id, rev, digest, c.items.length, this.now());
      this.setMeta("ai_calls", used + reservedChunks.length);
    });

    let callsMade = 0;
    let textsEmbedded = 0;
    let inputTokens: number | null = null;
    let neurons: number | null = null;
    let failure: string | null = null;
    const anchors = getAnchors();
    for (const c of reservedChunks) {
      const res = await embedder.embed(c.items.map(([, g]) => g.text));
      callsMade++;
      if (!this.hasRoom()) return err(410, "expired", "This room closed during analysis.");
      const stillSame = this.liveRev() === rev && this.sql.exec<{ digest: string }>("SELECT digest FROM revisions WHERE rev = ?", rev).one().digest === digest;
      if (!res.ok) {
        this.sql.exec("UPDATE batches SET status = 'failed', finished_at = ?, error = ? WHERE id = ?", this.now(), res.code, c.id);
        failure = res.message;
        for (const rest of reservedChunks.slice(reservedChunks.indexOf(c) + 1)) {
          this.sql.exec("UPDATE batches SET status = 'released', finished_at = ? WHERE id = ?", this.now(), rest.id);
          this.setMeta("ai_calls", Math.max(0, this.num("ai_calls") - 1));
        }
        break;
      }
      if (!stillSame) {
        this.sql.exec("UPDATE batches SET status = 'stale', finished_at = ?, input_tokens = ?, neurons = ? WHERE id = ?", this.now(), res.inputTokens, res.neurons, c.id);
        failure = "The live version changed while the analysis ran, so its result was ignored.";
        break;
      }
      textsEmbedded += c.items.length;
      if (res.inputTokens !== null) inputTokens = (inputTokens ?? 0) + res.inputTokens;
      if (res.neurons !== null) neurons = (neurons ?? 0) + res.neurons;
      this.ctx.storage.transactionSync(() => {
        c.items.forEach(([norm], i) => {
          const v = res.vectors[i]!;
          this.sql.exec("INSERT OR REPLACE INTO vectors (norm, rev, vec, batch) VALUES (?, ?, ?, ?)", norm, rev, v.buffer, c.id);
        });
        this.sql.exec("UPDATE batches SET status = 'done', finished_at = ?, input_tokens = ?, neurons = ? WHERE id = ?", this.now(), res.inputTokens, res.neurons, c.id);
      });
    }

    const vecRows = this.sql.exec<{ norm: string; vec: ArrayBuffer; batch: string }>("SELECT norm, vec, batch FROM vectors WHERE rev = ?", rev).toArray();
    for (const [norm] of pendingNorms) {
      const vr = vecRows.find((r) => r.norm === norm);
      if (!vr) continue;
      const vec = new Float32Array(vr.vec.slice(0));
      const c = classifyVector(vec, anchors, anchors.thresholds);
      const cls: NoteClassification = {
        source: "ai",
        status: c.status,
        category: c.category,
        reason: c.reason,
        best: { category: c.best.category, score: round3(c.best.score), example: c.best.example },
        runnerUp: { category: c.runnerUp.category, score: round3(c.runnerUp.score), example: c.runnerUp.example },
        contrast: c.contrast ? { score: round3(c.contrast.score), example: c.contrast.example } : null,
        provenance: { model: EMBED_MODEL, taxonomyVersion: anchors.taxonomyVersion, anchorsGeneratedAt: anchors.generatedAt, batchId: vr.batch, mode: embedder.mode },
      };
      this.sql.exec("UPDATE notes SET classification = ? WHERE rev = ? AND norm = ?", JSON.stringify(cls), rev, norm);
    }
    const aiStatus: Analysis["ai"]["status"] = pendingNorms.length === 0 ? "skipped" : failure ? (textsEmbedded > 0 ? "partial" : "failed") : quotaHit ? "quota" : "ok";
    const message =
      aiStatus === "skipped"
        ? notes.length
          ? "All notes were already analysed or picked by hand."
          : "No notes on this version yet. Showing observed taps only."
        : aiStatus === "quota"
          ? "This room used its Workers AI allowance. Remaining notes need a manual pick."
          : failure
            ? `${failure} Pick the issue by hand below. Counts are still shown.`
            : `Workers AI read ${textsEmbedded} distinct note${textsEmbedded === 1 ? "" : "s"}.`;
    const a = await this.buildAnalysis(rev, digest, embedder.mode, {
      status: aiStatus,
      message,
      callsMade,
      textsEmbedded,
      textsReused: reused,
      duplicateNotes,
      callsAvoidedByDedupe: Math.max(0, naiveCalls - chunks.length),
      inputTokens,
      neurons,
    });
    return this.remember(key, ok(a));
  }

  private async buildAnalysis(rev: number, digest: string, mode: "live" | "fixture", ai: Analysis["ai"]): Promise<Analysis> {
    const notes = this.noteViews().filter((n) => n.rev === rev);
    const attemptRows = this.sql.exec<AttemptRow>("SELECT * FROM attempts WHERE rev = ? ORDER BY id", rev).toArray();
    const attempts = attemptRows.map((a) => this.attemptView(a));
    const firstOfGroup = notes.filter((n) => !notes.some((m) => m.norm === n.norm && m.id < n.id));
    const d = diagnose(firstOfGroup.map((n) => ({ ...n, duplicates: notes.filter((m) => m.norm === n.norm).length - 1 })), attempts);
    for (const c of d.categories)
      if (c.sources.includes("ai") || c.sources.includes("manual")) {
        const ids = notes.filter((n) => firstOfGroup.some((f) => f.norm === n.norm && c.noteIds.includes(f.id))).map((n) => n.session);
        c.sessions = new Set(ids).size;
      }
    const primaryNotes = d.primary ? firstOfGroup.filter((n) => n.classification?.category === d.primary) : [];
    const pointedKinds = [...new Set(notes.filter((n) => primaryNotes.some((p) => p.norm === n.norm)).map((n) => componentKind(n.componentId)))];
    const recorded = attemptRows
      .filter((a) => a.outcome === "success" || (JSON.parse(a.acts) as Action[]).length > 0)
      .slice(-20)
      .map((a) => ({ actions: JSON.parse(a.acts) as Action[], success: a.outcome === "success" }));
    const { candidates, combosConsidered } = await searchPatches({ spec: this.spec(rev), digest, goal: this.goal(), categories: d.categories, primary: d.primary, pointedKinds, recorded });
    const analysis: Analysis = {
      id: `a-${randomToken(9)}`,
      rev,
      digest,
      createdAt: this.now(),
      mode,
      ai,
      observed: metrics(attempts),
      categories: d.categories,
      needsConfirmation: d.needsConfirmation,
      primary: d.primary,
      hypothesis: d.hypothesis,
      candidates,
      combosConsidered,
    };
    this.sql.exec("INSERT INTO analyses (id, rev, digest, body, created_at) VALUES (?, ?, ?, ?, ?)", analysis.id, rev, digest, JSON.stringify(analysis), analysis.createdAt);
    for (const n of this.noteViews().filter((x) => x.rev === rev)) this.broadcastHost({ kind: "note", note: n });
    this.broadcastHost({ kind: "analysis", analysis });
    this.broadcastHost({ kind: "room", room: this.roomMeta() });
    return analysis;
  }

  async revise(token: string | null, body: unknown): Promise<Reply> {
    const dead = await this.alive();
    if (dead) return dead;
    const actor = await this.authenticate(token);
    if (!actor) return err(403, "forbidden", "You do not have access to this room.");
    if (actor.role !== "host") return err(403, "host_only", "Only the host can change the live version.");
    const b = body as RevisionAction & { requestId?: unknown; expectedRevision?: unknown };
    if (typeof b?.requestId !== "string" || !REQUEST_ID_RE.test(b.requestId)) return err(400, "bad_request_id", "Missing request ID.");
    const key = `host:${b.requestId}`;
    const cached = this.cachedRequest(key);
    if (cached) return cached;
    const live = this.liveRev();
    if (b.expectedRevision !== live) return err(409, "stale_revision", "The live version changed. Refresh and try again.", { liveRev: live });
    const ab = this.ab();
    const count = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM revisions").one().n;
    const now = this.now();

    if (b.action === "ab_start" || b.action === "ab_stop") {
      if (b.action === "ab_start") {
        if (ab?.active) return err(409, "ab_active", "A comparison is already running.");
        const cur = this.revisionViews().find((r) => r.rev === live)!;
        if (cur.kind !== "patch" || cur.parent === null) return err(409, "no_pair", "Approve a change first, then compare old and new.");
        const next: AbState = { active: true, aRev: cur.parent, bRev: live, startedAt: now, stoppedAt: null };
        this.setMeta("ab", JSON.stringify(next));
      } else {
        if (!ab?.active) return err(409, "ab_inactive", "No comparison is running.");
        this.setMeta("ab", JSON.stringify({ ...ab, active: false, stoppedAt: now }));
        this.sql.exec("UPDATE sessions SET assigned_rev = ? WHERE arm IS NOT NULL", live);
        this.broadcastGuests({ kind: "revision", rev: live });
      }
      const room = this.roomMeta();
      this.broadcastHost({ kind: "room", room });
      return this.remember(key, ok({ room }));
    }

    if (ab?.active) return err(409, "ab_active", "Stop the comparison before changing the live version.");
    if (count >= LIMITS.maxRevisions) return this.remember(key, err(429, "revision_cap", "This room has reached its limit of versions."));
    const liveSpec = this.spec(live);
    let newSpec: SiteSpec;
    let kind: "patch" | "undo";
    let parent: number;
    let patch: Patch | null = null;
    let changed: string[];
    let note: string;
    if (b.action === "approve") {
      const analysis = this.latestAnalysis();
      const cand: Candidate | undefined = analysis?.candidates.find((c) => c.id === b.candidateId);
      if (!cand?.patch) return err(404, "no_candidate", "That suggestion is not available. Analyse again.");
      const applied = await applyPatch(liveSpec, cand.patch);
      if (!applied.ok) return err(409, "stale_patch", `This suggestion no longer applies: ${applied.reason}.`, { liveRev: live });
      newSpec = applied.spec;
      kind = "patch";
      parent = live;
      patch = cand.patch;
      changed = applied.changedPaths;
      note = cand.title;
    } else if (b.action === "undo") {
      const cur = this.revisionViews().find((r) => r.rev === live)!;
      if (cur.kind === "initial" || cur.parent === null) return err(409, "nothing_to_undo", "There is no change to undo.");
      const target = this.spec(cur.parent);
      newSpec = { ...structuredClone(target), revision: live + 1 };
      const check = parseSiteSpec(newSpec);
      if (!check.ok) return err(500, "undo_failed", "Could not restore the earlier version.");
      kind = "undo";
      parent = live;
      changed = cur.changedPaths;
      note = `Undid: ${cur.note}`;
    } else return err(400, "bad_action", "Unknown action.");

    const digest = await digestSpec(newSpec);
    const stillLive = this.liveRev() === live;
    if (!stillLive) return err(409, "stale_revision", "The live version changed. Refresh and try again.", { liveRev: this.liveRev() });
    this.ctx.storage.transactionSync(() => {
      this.sql.exec(
        "INSERT INTO revisions (rev, spec, digest, kind, parent, patch, changed, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        newSpec.revision,
        JSON.stringify(newSpec),
        digest,
        kind,
        parent,
        patch ? JSON.stringify(patch) : null,
        JSON.stringify(changed),
        note.slice(0, 200),
        now,
      );
      this.setMeta("live_rev", newSpec.revision);
      this.sql.exec("UPDATE sessions SET assigned_rev = ? WHERE left_at IS NULL", newSpec.revision);
    });
    this.specCache.set(newSpec.revision, newSpec);
    const revision = this.revisionViews().find((r) => r.rev === newSpec.revision)!;
    this.broadcastHost({ kind: "revision", revision, liveSpec: newSpec, room: this.roomMeta() });
    this.broadcastGuests({ kind: "revision", rev: newSpec.revision });
    return this.remember(key, ok({ revision }));
  }

  async exportPatch(token: string | null): Promise<Reply> {
    const dead = await this.alive();
    if (dead) return dead;
    const actor = await this.authenticate(token);
    if (!actor || actor.role !== "host") return err(403, "host_only", "Only the host can export.");
    const live = this.liveRev();
    const revs = this.revisionViews();
    const cur = revs.find((r) => r.rev === live)!;
    if (cur.kind !== "patch" || !cur.patch || cur.parent === null) return err(409, "nothing_to_export", "The live version has no approved change to export.");
    const base = revs.find((r) => r.rev === cur.parent)!;
    const attempts = this.sql.exec<AttemptRow>("SELECT * FROM attempts ORDER BY id").toArray().map((a) => this.attemptView(a));
    const sessions = this.sql.exec<SessionRow>("SELECT * FROM sessions").toArray().map((s) => this.sessionView(s));
    const after = splitByRepeat(attempts, sessions, [live]);
    const analysis = this.sql
      .exec<{ body: string }>("SELECT body FROM analyses WHERE rev = ? ORDER BY created_at DESC", base.rev)
      .toArray()
      .map((r) => JSON.parse(r.body) as Analysis)
      .find((a) => a.candidates.some((c) => c.id === cur.patch!.id));
    const chosen = analysis?.candidates.find((c) => c.id === cur.patch!.id) ?? null;
    const anchors = getAnchors();
    const out: PatchExport = {
      format: "intentos.playtest.patch",
      formatVersion: 1,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date(this.now()).toISOString(),
      specId: this.spec(live).id,
      base: { revision: base.rev, digest: base.digest },
      result: { revision: cur.rev, digest: cur.digest },
      patch: cur.patch,
      evidence: {
        observedBefore: metrics(attempts.filter((a) => a.rev === base.rev)),
        retestedAfter: { ...after.all, firstTimeSessions: after.firstTime.sessions, repeatSessions: after.repeat.sessions },
        simulated: chosen?.simulated ?? null,
        reported: (analysis?.categories ?? []).map((c) => ({ category: c.category, sessions: c.sessions, notes: c.notes, sources: c.sources })),
        ai: analysis && analysis.ai.callsMade + analysis.ai.textsReused > 0 ? { model: EMBED_MODEL, taxonomyVersion: anchors.taxonomyVersion, mode: analysis.mode } : null,
        caveat: "Events are client-reported, not tamper-proof. Simulated replay shows mechanical compatibility only. Small samples support no causal claim.",
      },
    };
    return ok(out);
  }

  async remove(token: string | null): Promise<Reply> {
    if (!this.hasRoom()) return err(404, "no_room", "This room does not exist or has been closed.");
    const actor = await this.authenticate(token);
    if (!actor || actor.role !== "host") return err(403, "host_only", "Only the host can close the room.");
    await this.purge("The host closed this room.");
    return ok({ deleted: true });
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected WebSocket", { status: 426 });
    const dead = await this.alive();
    if (dead) return new Response(null, { status: dead.status });
    const protos = (request.headers.get("sec-websocket-protocol") ?? "").split(",").map((s) => s.trim());
    if (!protos.includes("intentos.v1")) return new Response(null, { status: 400 });
    const tokenProto = protos.find((p) => p.startsWith("t."));
    const actor = await this.authenticate(tokenProto ? tokenProto.slice(2) : null);
    if (!actor) return new Response(null, { status: 403 });
    if (this.ctx.getWebSockets().length >= LIMITS.maxSessions + 8) return new Response(null, { status: 429 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const tags = actor.role === "host" ? ["host"] : ["guest", `s:${actor.session.id}`];
    this.ctx.acceptWebSocket(server, tags);
    server.serializeAttachment({ role: actor.role, session: actor.role === "guest" ? actor.session.id : null } satisfies WsAttachment);
    this.send(server, { type: "snapshot", snapshot: actor.role === "host" ? this.hostSnapshot() : this.guestSnapshot(actor.session) });
    return new Response(null, { status: 101, webSocket: client, headers: { "sec-websocket-protocol": "intentos.v1" } });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const dead = await this.alive();
    if (dead) {
      try {
        ws.close(4000, "room closed");
      } catch {}
      return;
    }
    const size = typeof message === "string" ? message.length : message.byteLength;
    if (size > LIMITS.maxWsMessageBytes || typeof message !== "string") {
      ws.close(1009, "message too large");
      return;
    }
    let msg: ClientMessage;
    try {
      msg = JSON.parse(message) as ClientMessage;
    } catch {
      ws.close(1003, "bad message");
      return;
    }
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att) {
      ws.close(1008, "no session");
      return;
    }
    if (msg.type === "ping") return this.send(ws, { type: "pong" });
    if (msg.type === "resync") {
      if (att.role === "host") return this.send(ws, { type: "snapshot", snapshot: this.hostSnapshot() });
      const s = att.session ? this.sessionRow(att.session) : undefined;
      if (!s || s.left_at !== null) {
        ws.close(4001, "left");
        return;
      }
      return this.send(ws, { type: "snapshot", snapshot: this.guestSnapshot(s) });
    }
    ws.close(1003, "unknown message");
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 ? 1000 : code, "closing");
    } catch {}
  }

  async webSocketError(): Promise<void> {}
}

function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

export function viewportFrom(width: unknown): ViewportClass {
  return typeof width === "number" && Number.isFinite(width) ? viewportClass(width) : "narrow";
}
