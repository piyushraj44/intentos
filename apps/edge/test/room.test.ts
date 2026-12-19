import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { SAMPLE_GOAL, SAMPLE_TOURNAMENT, digestSpec } from "@intentos/contracts";
import { describe, expect, it } from "vitest";
import type { Analysis, GuestSnapshot, PatchExport, ServerMessage } from "../src/shared/api.ts";
import { LIMITS } from "../src/shared/limits.ts";
import { analyze, call, CODE, createRoom, ev, hostState, joinRoom, ORIGIN, revise, rid, send, stub } from "./helpers.ts";

const ENGLISH = "I can't see where to save the match";
const BENGALI = "শুধু একটা তারা দেখছি, সেভ কোথায়?";

async function openSocket(roomId: string, token: string) {
  const res = await exports.default.fetch(new Request(`${ORIGIN}/ws/${roomId}`, { headers: { upgrade: "websocket", origin: ORIGIN, "sec-websocket-protocol": `intentos.v1, t.${token}` } }));
  expect(res.status).toBe(101);
  const ws = res.webSocket!;
  const messages: ServerMessage[] = [];
  const waiters: (() => void)[] = [];
  ws.accept();
  ws.addEventListener("message", (e) => {
    messages.push(JSON.parse(e.data as string));
    waiters.splice(0).forEach((w) => w());
  });
  const next = async (pred: (m: ServerMessage) => boolean) => {
    for (let i = 0; i < 50; i++) {
      const m = messages.find(pred);
      if (m) return m;
      await new Promise<void>((r) => {
        waiters.push(r);
        setTimeout(r, 50);
      });
    }
    throw new Error("message not received");
  };
  return { ws, messages, next };
}

describe("room creation and auth", () => {
  it("needs the operator code and a same-origin request", async () => {
    expect((await call("/api/rooms", { body: { operatorCode: "wrong-code-wrong", spec: SAMPLE_TOURNAMENT } })).status).toBe(403);
    expect((await call("/api/rooms", { body: { operatorCode: CODE, spec: SAMPLE_TOURNAMENT }, origin: null })).status).toBe(403);
    expect((await call("/api/rooms", { body: { operatorCode: CODE, spec: SAMPLE_TOURNAMENT }, origin: "https://evil.test" })).status).toBe(403);
    const bad = await call("/api/rooms", { body: { operatorCode: CODE, spec: { ...SAMPLE_TOURNAMENT, title: "" } } });
    expect(bad.status).toBe(400);
    const room = await createRoom();
    expect(room.roomId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(room.hostToken).not.toBe(room.inviteToken);
    expect(room.expiresAt - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(room.expiresAt - Date.now()).toBeLessThanOrEqual(30 * 60_000);
  });

  it("rejects a goal the page cannot reach", async () => {
    const r = await call("/api/rooms", { body: { operatorCode: CODE, spec: SAMPLE_TOURNAMENT, goal: { ...SAMPLE_GOAL, targetId: "m99" } } });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { code: string }).code).toBe("unsupported_goal");
  });

  it("separates host and guest credentials and denies other rooms", async () => {
    const a = await createRoom();
    const b = await createRoom();
    const guest = await joinRoom(a);
    expect((await call(`/api/rooms/${b.roomId}/state`, { token: guest.sessionToken })).status).toBe(403);
    expect((await call(`/api/rooms/${b.roomId}/state`, { token: a.hostToken })).status).toBe(403);
    expect((await call("/api/join", { body: { roomId: b.roomId, invite: a.inviteToken, consent: true } })).status).toBe(403);
    const gs = (await (await call(`/api/rooms/${a.roomId}/state`, { token: guest.sessionToken })).json()) as GuestSnapshot;
    expect(gs.role).toBe("guest");
    expect(JSON.stringify(gs)).not.toContain(a.hostToken);
    expect("notes" in gs).toBe(false);
    expect((await call("/api/join", { body: { roomId: a.roomId, invite: a.inviteToken, consent: false } })).status).toBe(400);
  });

  it("does not let a guest analyse, approve, undo, export or delete", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    expect((await analyze({ ...room, hostToken: g.sessionToken }, 0)).status).toBe(403);
    expect((await revise(room, 0, { action: "undo" }, g.sessionToken)).status).toBe(403);
    expect((await revise(room, 0, { action: "approve", candidateId: "p0-show-label" }, g.sessionToken)).status).toBe(403);
    expect((await call(`/api/rooms/${room.roomId}/export`, { token: g.sessionToken })).status).toBe(403);
    expect((await call(`/api/rooms/${room.roomId}`, { method: "DELETE", token: g.sessionToken })).status).toBe(403);
    expect((await hostState(room)).room.liveRev).toBe(0);
  });
});

describe("task events", () => {
  it("keeps two sessions independent and recomputes the goal on the server", async () => {
    const room = await createRoom();
    const g1 = await joinRoom(room);
    const g2 = await joinRoom(room);
    const e1 = ev(0);
    const e2 = ev(0);
    expect((await send(room, g1, 0, [e1.start(), e1.miss(), e1.miss(), e1.hit(), e1.save(), e1.goal()])).status).toBe(200);
    expect((await send(room, g2, 0, [e2.start(), e2.goal()], { epoch: "epoch-two" })).status).toBe(200);
    const s = await hostState(room);
    expect(s.sessions).toHaveLength(2);
    const a1 = s.attempts.find((a) => a.session === g1.sessionId)!;
    const a2 = s.attempts.find((a) => a.session === g2.sessionId)!;
    expect(a1.outcome).toBe("success");
    expect(a1.misses).toBe(2);
    expect(a1.durationMs).toBe(3600);
    expect(a2.outcome).toBe("open");
    expect(a2.claimedGoal).toBe(true);
    expect(a2.claimMismatch).toBe(true);
    expect(s.attempts).toHaveLength(2);
    await send(room, g1, 0, [e1.giveUp()]);
    const after = await hostState(room);
    expect(after.attempts).toHaveLength(2);
    expect(after.attempts.find((a) => a.session === g1.sessionId)!.outcome).toBe("success");
    await send(room, g1, 0, [e1.start()]);
    expect((await hostState(room)).attempts).toHaveLength(3);
  });

  it("ignores duplicate events and replays a repeated request", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    const e = ev(0);
    const batch = [e.start(), e.miss()];
    const requestId = rid();
    const first = await (await send(room, g, 0, batch, { requestId })).json();
    const again = await (await send(room, g, 0, batch, { requestId })).json();
    const resent = await (await send(room, g, 0, batch)).json();
    expect(first).toMatchObject({ accepted: 2, duplicates: 0 });
    expect(again).toMatchObject({ accepted: 2, replayed: true });
    expect(resent).toMatchObject({ accepted: 0, duplicates: 2 });
    const s = await hostState(room);
    expect(s.attempts).toHaveLength(1);
    expect(s.attempts[0]!.misses).toBe(1);
    expect(s.room.usage.events).toBe(2);
  });

  it("rejects malformed, oversized and wrong-revision events", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    expect((await send(room, g, 0, [{ seq: 0, t: 0, revision: 0, viewport: "narrow", type: "task_start", extra: 1 } as never])).status).toBe(400);
    expect((await send(room, g, 1, [ev(1).start()])).status).toBe(409);
    expect((await send(room, g, 0, Array.from({ length: 41 }, () => ev(0).start()))).status).toBe(400);
    const big = await call(`/api/rooms/${room.roomId}/events`, { token: g.sessionToken, body: { requestId: rid(), expectedRevision: 0, epoch: "epoch-one", events: [], pad: "x".repeat(LIMITS.maxBodyBytes) } });
    expect(big.status).toBe(413);
  });
});

describe("expiry and deletion", () => {
  it("refuses access after expiry and the alarm purges storage", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    await runInDurableObject(stub(room.roomId), (_i, state) => {
      state.storage.sql.exec("UPDATE meta SET value = ? WHERE key = 'expires_at'", String(Date.now() - 1));
    });
    expect((await call(`/api/rooms/${room.roomId}/state`, { token: g.sessionToken })).status).toBe(410);
    expect((await call(`/api/rooms/${room.roomId}/state`, { token: room.hostToken })).status).toBe(404);
    const room2 = await createRoom();
    await runInDurableObject(stub(room2.roomId), (_i, state) => {
      state.storage.sql.exec("UPDATE meta SET value = ? WHERE key = 'expires_at'", String(Date.now() - 1));
    });
    expect(await runDurableObjectAlarm(stub(room2.roomId))).toBe(true);
    const tables = await runInDurableObject(stub(room2.roomId), (_i, state) => state.storage.sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'meta'").toArray());
    expect(tables).toHaveLength(0);
    expect(await runDurableObjectAlarm(stub(room2.roomId))).toBe(false);
  });

  it("closes open sockets on expiry and when the host deletes the room", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    const sock = await openSocket(room.roomId, g.sessionToken);
    await sock.next((m) => m.type === "snapshot");
    const closed = new Promise<number>((r) => sock.ws.addEventListener("close", (e) => r(e.code)));
    expect((await call(`/api/rooms/${room.roomId}`, { method: "DELETE", token: room.hostToken })).status).toBe(200);
    expect(await closed).toBe(4000);
    expect((await call(`/api/rooms/${room.roomId}/state`, { token: room.hostToken })).status).toBe(404);

    const r2 = await createRoom();
    const host = await openSocket(r2.roomId, r2.hostToken);
    await host.next((m) => m.type === "snapshot");
    await runInDurableObject(stub(r2.roomId), (_i, state) => {
      state.storage.sql.exec("UPDATE meta SET value = ? WHERE key = 'expires_at'", String(Date.now() - 1));
    });
    const closed2 = new Promise<number>((r) => host.ws.addEventListener("close", (e) => r(e.code)));
    host.ws.send(JSON.stringify({ type: "ping" }));
    expect(await closed2).toBe(4000);
  });
});

describe("live updates", () => {
  it("sends ordered deltas, resyncs on request and survives hibernation", async () => {
    const room = await createRoom();
    const host = await openSocket(room.roomId, room.hostToken);
    const snap = await host.next((m) => m.type === "snapshot");
    expect(snap.type === "snapshot" && snap.snapshot.role).toBe("host");
    const g = await joinRoom(room);
    const e = ev(0);
    await send(room, g, 0, [e.start(), e.miss()]);
    await host.next((m) => m.type === "delta" && m.delta.kind === "attempt");
    const seqs = host.messages.filter((m) => m.type === "delta").map((m) => (m as { seq: number }).seq);
    expect(seqs.length).toBeGreaterThan(2);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(new Set(seqs).size).toBe(seqs.length);

    await evictDurableObject(stub(room.roomId));
    const before = host.messages.length;
    await send(room, g, 0, [e.hit(), e.save()]);
    const delta = await host.next((m, i = host.messages.indexOf(m)) => i >= before && m.type === "delta" && m.delta.kind === "attempt" && m.delta.attempt.outcome === "success");
    expect(delta.type === "delta" && delta.seq).toBeGreaterThan(Math.max(...seqs));

    const reconnect = await openSocket(room.roomId, room.hostToken);
    const s2 = await reconnect.next((m) => m.type === "snapshot");
    expect(s2.type === "snapshot" && s2.snapshot.role === "host" && s2.snapshot.attempts[0]!.outcome).toBe("success");
    reconnect.ws.send(JSON.stringify({ type: "resync" }));
    await new Promise((r) => setTimeout(r, 100));
    expect(reconnect.messages.filter((m) => m.type === "snapshot")).toHaveLength(2);
  });

  it("rejects sockets without a valid token or origin", async () => {
    const room = await createRoom();
    const noToken = await exports.default.fetch(new Request(`${ORIGIN}/ws/${room.roomId}`, { headers: { upgrade: "websocket", origin: ORIGIN, "sec-websocket-protocol": "intentos.v1" } }));
    expect(noToken.status).toBe(403);
    const badOrigin = await exports.default.fetch(new Request(`${ORIGIN}/ws/${room.roomId}`, { headers: { upgrade: "websocket", origin: "https://evil.test", "sec-websocket-protocol": `intentos.v1, t.${room.hostToken}` } }));
    expect(badOrigin.status).toBe(403);
  });
});

describe("analysis, patches and undo", () => {
  async function roomWithFeedback() {
    const room = await createRoom();
    const g1 = await joinRoom(room);
    const g2 = await joinRoom(room);
    const g3 = await joinRoom(room);
    const e1 = ev(0);
    await send(room, g1, 0, [e1.start(), e1.miss(), e1.miss(), e1.note(ENGLISH)]);
    const e2 = ev(0);
    await send(room, g2, 0, [e2.start(), e2.miss(), e2.note(ENGLISH)], { epoch: "epoch-two" });
    const e3 = ev(0);
    await send(room, g3, 0, [e3.start(), e3.note(BENGALI), e3.giveUp()], { epoch: "epoch-three" });
    return { room, g1, g2, g3 };
  }

  it("classifies recorded notes, dedupes before inference and suggests the smallest patch", async () => {
    const { room } = await roomWithFeedback();
    const r = await analyze(room, 0);
    expect(r.status).toBe(200);
    const a = (await r.json()) as Analysis;
    expect(a.mode).toBe("fixture");
    expect(a.ai.status).toBe("ok");
    expect(a.ai.textsEmbedded).toBe(2);
    expect(a.ai.duplicateNotes).toBe(1);
    expect(a.ai.callsMade).toBe(1);
    expect(a.primary).toBe("unclear_label");
    const unclear = a.categories.find((c) => c.category === "unclear_label" && c.sources.includes("ai"))!;
    expect(unclear.sessions).toBe(2);
    expect(unclear.duplicates).toBe(1);
    expect(a.needsConfirmation).toHaveLength(1);
    expect(a.categories.find((c) => c.sources.includes("observed"))?.sessions).toBe(2);
    expect(a.observed).toMatchObject({ sessions: 3, attempts: 3, successes: 0, gaveUp: 1, misses: 3 });
    const chosen = a.candidates.find((c) => c.status === "chosen")!;
    expect(chosen.ops).toEqual([{ path: "primaryAction.showLabel", value: true }]);
    expect(chosen.simulated).toMatchObject({ label: "mechanical compatibility only", successPathStillWorks: true, unrelatedStateUnchanged: true, contentUnchanged: true });
    const rejected = a.candidates.filter((c) => c.status === "rejected").map((c) => c.id);
    expect(rejected).toEqual(expect.arrayContaining(["p0-bigger-target", "p0-row-end"]));
    expect(a.candidates.every((c) => c.ops.every((o) => !o.path.startsWith("content")))).toBe(true);

    const s = await hostState(room);
    const bn = s.notes.find((n) => n.text === BENGALI)!;
    expect(bn.classification).toMatchObject({ source: "ai", status: "abstain", reason: "low_margin" });
    expect(bn.classification!.provenance).toMatchObject({ model: "@cf/baai/bge-m3", mode: "fixture" });

    const again = (await (await analyze(room, 0)).json()) as Analysis;
    expect(again.ai.callsMade).toBe(0);
    expect(again.ai.textsReused).toBe(2);
  });

  it("lets the host confirm an abstained note by hand, labelled manual", async () => {
    const { room } = await roomWithFeedback();
    await analyze(room, 0);
    const s = await hostState(room);
    const bn = s.notes.find((n) => n.text === BENGALI)!;
    const r = (await (await analyze(room, 0, { manual: { noteId: bn.id, category: "unclear_label" } })).json()) as Analysis;
    expect(r.ai.message).toContain("picked by hand");
    expect((await hostState(room)).room.usage.aiCalls).toBe(1);
    const cat = r.categories.find((c) => c.category === "unclear_label")!;
    expect(cat.sessions).toBe(3);
    expect(cat.sources.sort()).toEqual(["ai", "manual"]);
    const after = await hostState(room);
    expect(after.notes.find((n) => n.id === bn.id)!.classification).toMatchObject({ source: "manual", status: "manual", category: "unclear_label" });
  });

  it("falls back to manual when the embedding call fails", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    const e = ev(0);
    await send(room, g, 0, [e.start(), e.note("this note was never recorded from Workers AI")]);
    const a = (await (await analyze(room, 0)).json()) as Analysis;
    expect(a.ai.status).toBe("failed");
    expect(a.ai.message).toContain("Pick the issue by hand");
    expect(a.ai.message).not.toMatch(/stack|Error:/);
    expect(a.primary).toBeNull();
    const s = await hostState(room);
    expect(s.notes[0]!.classification).toBeNull();
    expect(s.room.usage.aiCalls).toBe(1);
    const manual = (await (await analyze(room, 0, { manual: { noteId: s.notes[0]!.id, category: "missing_feedback" } })).json()) as Analysis;
    expect(manual.primary).toBe("missing_feedback");
    expect(manual.candidates.find((c) => c.status === "chosen")!.ops[0]!.path).toBe("primaryAction.feedback");
  });

  it("approves, broadcasts the revision, rejects stale patches, undoes and exports", async () => {
    const { room, g1 } = await roomWithFeedback();
    const guestSock = await openSocket(room.roomId, g1.sessionToken);
    await guestSock.next((m) => m.type === "snapshot");
    const a = (await (await analyze(room, 0)).json()) as Analysis;
    const chosen = a.candidates.find((c) => c.status === "chosen")!;
    const other = a.candidates.find((c) => c.id === "p0-bigger-target")!;
    expect((await revise(room, 1, { action: "approve", candidateId: chosen.id })).status).toBe(409);
    const ok = await revise(room, 0, { action: "approve", candidateId: chosen.id });
    expect(ok.status).toBe(200);
    await guestSock.next((m) => m.type === "delta" && m.delta.kind === "revision");
    const gs = (await (await call(`/api/rooms/${room.roomId}/state`, { token: g1.sessionToken })).json()) as GuestSnapshot;
    expect(gs.spec.revision).toBe(1);
    expect(gs.spec.primaryAction).toMatchObject({ showLabel: true });
    expect((await send(room, g1, 0, [ev(0).start()])).status).toBe(409);

    const stale = await revise(room, 1, { action: "approve", candidateId: other.id });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { code: string }).code).toBe("stale_patch");

    const e = ev(1);
    await send(room, g1, 1, [e.start(), e.hit(), e.save()], { epoch: "epoch-retry" });
    const exp = (await (await call(`/api/rooms/${room.roomId}/export`, { token: room.hostToken })).json()) as PatchExport;
    expect(exp.format).toBe("intentos.playtest.patch");
    expect(exp.base.digest).toBe(await digestSpec(SAMPLE_TOURNAMENT));
    expect(exp.patch.ops).toEqual(chosen.ops);
    expect(exp.evidence.retestedAfter).toMatchObject({ sessions: 1, successes: 1, repeatSessions: 1, firstTimeSessions: 0 });
    expect(exp.evidence.simulated?.label).toBe("mechanical compatibility only");

    const s = await hostState(room);
    expect(s.revisions.map((r) => r.rev)).toEqual([0, 1]);
    expect((await revise(room, 1, { action: "undo" })).status).toBe(200);
    const s2 = await hostState(room);
    expect(s2.room.liveRev).toBe(2);
    expect(s2.liveSpec.primaryAction.showLabel).toBe(false);
    expect(s2.revisions.map((r) => r.kind)).toEqual(["initial", "patch", "undo"]);
    expect(await digestSpec({ ...s2.liveSpec, revision: 0 })).toBe(await digestSpec(SAMPLE_TOURNAMENT));
    expect((await revise(room, 2, { action: "undo" })).status).toBe(200);
    expect((await hostState(room)).liveSpec.primaryAction.showLabel).toBe(true);
  });

  it("assigns new testers to frozen A and B revisions during a comparison", async () => {
    const { room } = await roomWithFeedback();
    const a = (await (await analyze(room, 0)).json()) as Analysis;
    expect((await revise(room, 0, { action: "ab_start" })).status).toBe(409);
    await revise(room, 0, { action: "approve", candidateId: a.candidates[0]!.id });
    expect((await revise(room, 1, { action: "ab_start" })).status).toBe(200);
    expect((await revise(room, 1, { action: "undo" })).status).toBe(409);
    const arms = new Set<string>();
    for (let i = 0; i < 8; i++) {
      const g = await joinRoom(room);
      const gs = (await (await call(`/api/rooms/${room.roomId}/state`, { token: g.sessionToken })).json()) as GuestSnapshot;
      const again = (await (await call(`/api/rooms/${room.roomId}/state`, { token: g.sessionToken })).json()) as GuestSnapshot;
      expect(again.spec.revision).toBe(gs.spec.revision);
      arms.add(String(gs.spec.revision));
      if (arms.size === 2) break;
      await runInDurableObject(stub(room.roomId), (_i, state) => state.storage.sql.exec("DELETE FROM joins"));
    }
    expect([...arms].every((r) => r === "0" || r === "1")).toBe(true);
    const s = await hostState(room);
    expect(s.sessions.filter((x) => x.joinedDuringAb).every((x) => x.arm === (x.assignedRev === 0 ? "A" : "B"))).toBe(true);
    expect((await revise(room, 1, { action: "ab_stop" })).status).toBe(200);
    expect((await hostState(room)).sessions.every((x) => x.assignedRev === 1)).toBe(true);
  });
});

describe("caps", () => {
  it("throttles joins and caps sessions", async () => {
    const room = await createRoom();
    for (let i = 0; i < LIMITS.joinBurst; i++) await joinRoom(room);
    const r = await call("/api/join", { body: { roomId: room.roomId, invite: room.inviteToken, consent: true } });
    expect(r.status).toBe(429);
    await runInDurableObject(stub(room.roomId), (_i, state) => state.storage.sql.exec("DELETE FROM joins"));
    for (let i = LIMITS.joinBurst; i < LIMITS.maxSessions; i++) {
      await joinRoom(room);
      await runInDurableObject(stub(room.roomId), (_i, state) => state.storage.sql.exec("DELETE FROM joins"));
    }
    const full = await call("/api/join", { body: { roomId: room.roomId, invite: room.inviteToken, consent: true } });
    expect(((await full.json()) as { code: string }).code).toBe("room_full");
  });

  it("throttles notes per session and caps them", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    const e = ev(0);
    expect(await (await send(room, g, 0, [e.note(ENGLISH)])).json()).toMatchObject({ noteStatus: "stored" });
    expect(await (await send(room, g, 0, [e.note("the star is so small")])).json()).toMatchObject({ noteStatus: "throttled" });
    for (let i = 0; i < LIMITS.maxNotesPerSession; i++) {
      await runInDurableObject(stub(room.roomId), (_i, state) => state.storage.sql.exec("UPDATE sessions SET last_note_at = 0"));
      await send(room, g, 0, [e.note(`note ${i}`)]);
    }
    const s = await hostState(room);
    expect(s.notes).toHaveLength(LIMITS.maxNotesPerSession);
    await runInDurableObject(stub(room.roomId), (_i, state) => state.storage.sql.exec("UPDATE sessions SET last_note_at = 0"));
    expect(await (await send(room, g, 0, [e.note("one more")])).json()).toMatchObject({ noteStatus: "limit" });
  });

  it("stops gracefully when the room's inference allowance is used", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    await send(room, g, 0, [ev(0).note(ENGLISH)]);
    await runInDurableObject(stub(room.roomId), (_i, state) => state.storage.sql.exec("UPDATE meta SET value = ? WHERE key = 'ai_calls'", String(LIMITS.maxAiCallsPerRoom)));
    const a = (await (await analyze(room, 0)).json()) as Analysis;
    expect(a.ai.status).toBe("quota");
    expect(a.ai.callsMade).toBe(0);
    expect((await hostState(room)).room.usage.aiCalls).toBe(LIMITS.maxAiCallsPerRoom);
  });

  it("removes a guest's comments when they leave", async () => {
    const room = await createRoom();
    const g = await joinRoom(room);
    await send(room, g, 0, [ev(0).note(ENGLISH)]);
    expect((await hostState(room)).notes).toHaveLength(1);
    expect((await call(`/api/rooms/${room.roomId}/leave`, { token: g.sessionToken, body: {} })).status).toBe(200);
    const s = await hostState(room);
    expect(s.notes).toHaveLength(0);
    expect(s.sessions[0]!.left).toBe(true);
    expect((await call(`/api/rooms/${room.roomId}/state`, { token: g.sessionToken })).status).toBe(403);
  });
});
