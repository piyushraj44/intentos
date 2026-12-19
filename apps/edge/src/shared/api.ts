import type { Goal, Patch, PatchPath, SiteSpec, TaskEvent, ViewportClass } from "@intentos/contracts";
import type { AbstainReason, ClassifyStatus } from "./classify.ts";
import type { Category, IssueCategory } from "./taxonomy.ts";

export type Role = "host" | "guest";
export type Outcome = "open" | "success" | "gave_up" | "abandoned";
export type Arm = "A" | "B";

export interface SessionView {
  id: string;
  label: string;
  joinedAt: number;
  arm: Arm | null;
  assignedRev: number;
  firstRev: number;
  left: boolean;
  viewport: ViewportClass;
  joinedDuringAb: boolean;
}

export interface AttemptView {
  id: number;
  session: string;
  rev: number;
  outcome: Outcome;
  startedAt: number;
  durationMs: number | null;
  actions: number;
  misses: number;
  rejected: number;
  claimedGoal: boolean;
  claimMismatch: boolean;
  path: string[];
}

export interface NoteClassification {
  source: "ai" | "manual";
  status: ClassifyStatus | "manual";
  category: Category | null;
  reason: AbstainReason | null;
  best: { category: Category; score: number; example: string } | null;
  runnerUp: { category: Category; score: number; example: string } | null;
  contrast: { score: number; example: string } | null;
  provenance: { model: string; taxonomyVersion: string; anchorsGeneratedAt: string; batchId: string; mode: "live" | "fixture" } | null;
}

export interface NoteView {
  id: number;
  session: string;
  sessionLabel: string;
  rev: number;
  componentId: string;
  componentLabel: string;
  text: string;
  norm: string;
  createdAt: number;
  duplicates: number;
  classification: NoteClassification | null;
}

export interface RevisionView {
  rev: number;
  digest: string;
  kind: "initial" | "patch" | "undo";
  parent: number | null;
  createdAt: number;
  patch: Patch | null;
  changedPaths: PatchPath[];
  note: string;
}

export interface Metrics {
  sessions: number;
  attempts: number;
  successes: number;
  gaveUp: number;
  abandoned: number;
  open: number;
  misses: number;
  extraClicks: number;
  extraClicksPerAttempt: number | null;
  medianSuccessMs: number | null;
}

export interface EvidenceCategory {
  category: IssueCategory;
  sessions: number;
  notes: number;
  duplicates: number;
  sources: ("ai" | "manual" | "observed")[];
  noteIds: number[];
}

export interface Candidate {
  id: string;
  title: string;
  ops: Patch["ops"];
  addresses: { category: IssueCategory; strength: "full" | "partial" }[];
  cost: number;
  status: "chosen" | "rejected";
  reason: string;
  patch: Patch | null;
  simulated: SimulatedEvidence | null;
}

export interface SimulatedEvidence {
  label: "mechanical compatibility only";
  pathsReplayed: number;
  pathSource: "recorded" | "canonical";
  successPathStillWorks: boolean;
  unrelatedStateUnchanged: boolean;
  contentUnchanged: boolean;
  changedPaths: PatchPath[];
  notes: string[];
}

export interface Analysis {
  id: string;
  rev: number;
  digest: string;
  createdAt: number;
  mode: "live" | "fixture";
  ai: {
    status: "ok" | "partial" | "failed" | "quota" | "skipped";
    message: string;
    callsMade: number;
    textsEmbedded: number;
    textsReused: number;
    duplicateNotes: number;
    callsAvoidedByDedupe: number;
    inputTokens: number | null;
    neurons: number | null;
  };
  observed: Metrics;
  categories: EvidenceCategory[];
  needsConfirmation: number[];
  primary: IssueCategory | null;
  hypothesis: string;
  candidates: Candidate[];
  combosConsidered: number;
}

export interface AbState {
  active: boolean;
  aRev: number;
  bRev: number;
  startedAt: number;
  stoppedAt: number | null;
}

export interface RoomMeta {
  id: string;
  createdAt: number;
  expiresAt: number;
  goal: Goal;
  liveRev: number;
  aiMode: "live" | "fixture";
  usage: { sessions: number; notes: number; aiCalls: number; events: number; revisions: number };
  caps: { sessions: number; notes: number; aiCalls: number; events: number; revisions: number };
  ab: AbState | null;
}

export interface HostSnapshot {
  role: "host";
  seq: number;
  room: RoomMeta;
  liveSpec: SiteSpec;
  revisions: RevisionView[];
  sessions: SessionView[];
  attempts: AttemptView[];
  notes: NoteView[];
  analysis: Analysis | null;
}

export interface GuestSnapshot {
  role: "guest";
  seq: number;
  sessionId: string;
  label: string;
  expiresAt: number;
  goal: Goal;
  spec: SiteSpec;
  notesLeft: number;
  myAttempts: { rev: number; outcome: Outcome }[];
}

export type HostDelta =
  | { kind: "session"; session: SessionView }
  | { kind: "attempt"; attempt: AttemptView }
  | { kind: "note"; note: NoteView }
  | { kind: "notes_removed"; session: string }
  | { kind: "room"; room: RoomMeta }
  | { kind: "revision"; revision: RevisionView; liveSpec: SiteSpec; room: RoomMeta }
  | { kind: "analysis"; analysis: Analysis };

export type GuestDelta = { kind: "revision"; rev: number } | { kind: "closed" };

export type ServerMessage =
  | { type: "snapshot"; snapshot: HostSnapshot | GuestSnapshot }
  | { type: "delta"; seq: number; delta: HostDelta | GuestDelta }
  | { type: "closed"; reason: string }
  | { type: "pong" };

export type ClientMessage = { type: "resync" } | { type: "ping" };

export interface CreateRoomRequest {
  operatorCode: string;
  spec: unknown;
  goal?: unknown;
}

export interface CreateRoomResponse {
  roomId: string;
  hostToken: string;
  inviteToken: string;
  expiresAt: number;
}

export interface JoinResponse {
  sessionId: string;
  sessionToken: string;
  expiresAt: number;
}

export interface EventsRequest {
  requestId: string;
  expectedRevision: number;
  epoch: string;
  events: TaskEvent[];
}

export interface EventsResponse {
  accepted: number;
  duplicates: number;
  rejected: number;
  replayed: boolean;
  noteStatus: "none" | "stored" | "throttled" | "limit" | "empty";
}

export type RevisionAction =
  | { action: "approve"; candidateId: string }
  | { action: "undo" }
  | { action: "ab_start" }
  | { action: "ab_stop" };

export type AnalyzeRequest = { requestId: string; expectedRevision: number; manual?: { noteId: number; category: Category } };

export interface ApiError {
  error: string;
  code: string;
  liveRev?: number;
}

export interface PatchExport {
  format: "intentos.playtest.patch";
  formatVersion: 1;
  schemaVersion: number;
  exportedAt: string;
  specId: string;
  base: { revision: number; digest: string };
  result: { revision: number; digest: string };
  patch: Patch;
  evidence: {
    observedBefore: Metrics;
    retestedAfter: Metrics & { firstTimeSessions: number; repeatSessions: number };
    simulated: SimulatedEvidence | null;
    reported: { category: IssueCategory; sessions: number; notes: number; sources: string[] }[];
    ai: { model: string; taxonomyVersion: string; mode: "live" | "fixture" } | null;
    caveat: string;
  };
}
