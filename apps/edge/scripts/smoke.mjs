import { readFileSync, writeFileSync } from "node:fs";

const BASE = (process.argv[2] ?? process.env.PLAYTEST_URL ?? "http://localhost:8788").replace(/\/$/, "");
const CODE = process.env.OPERATOR_CODE ?? (() => {
  try {
    return readFileSync(new URL("../.dev.vars", import.meta.url), "utf8").match(/OPERATOR_CODE=(.+)/)[1].trim();
  } catch {
    return null;
  }
})();
if (!CODE) throw new Error("Set OPERATOR_CODE");
const origin = new URL(BASE).origin;
const t0 = Date.now();
const rid = () => `smoke-${Math.random().toString(36).slice(2, 12)}`;

async function call(path, { method, body, token } = {}) {
  const headers = { origin };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(`${BASE}${path}`, { method: method ?? (body !== undefined ? "POST" : "GET"), headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${path} ${r.status} ${data?.code ?? ""} ${data?.error ?? ""}`);
  return data;
}

const page = await fetch(`${BASE}/playtest/`);
if (!page.ok || !(page.headers.get("content-security-policy") ?? "").includes("script-src")) throw new Error("host page missing or without CSP");
const { SAMPLE_TOURNAMENT: spec } = await import("../../../packages/contracts/src/fixtures.ts");
const room = await call("/api/rooms", { body: { operatorCode: CODE, spec } });
const notes = process.env.SMOKE_NOTES ? JSON.parse(process.env.SMOKE_NOTES) : ["save button nahi mil raha", "the star icon is too small to tap", "save button nahi mil raha"];
const guests = [];
for (const n of notes) {
  const g = await call("/api/join", { body: { roomId: room.roomId, invite: room.inviteToken, consent: true, width: 360 } });
  guests.push(g);
  const ev = (seq, extra) => ({ seq, t: seq * 700, revision: 0, viewport: "narrow", ...extra });
  await call(`/api/rooms/${room.roomId}/events`, {
    token: g.sessionToken,
    body: {
      requestId: rid(),
      expectedRevision: 0,
      epoch: "smokeepoch",
      events: [ev(0, { type: "task_start" }), ev(1, { type: "target_selected", componentId: "row:m4", outcome: "miss" }), ev(2, { type: "feedback", componentId: "action:save-match:m4", note: n })],
    },
  });
}
const a = await call(`/api/rooms/${room.roomId}/analyze`, { token: room.hostToken, body: { requestId: rid(), expectedRevision: 0 } });
const chosen = a.candidates.find((c) => c.status === "chosen") ?? null;
const state = await call(`/api/rooms/${room.roomId}/state`, { token: room.hostToken });
await call(`/api/rooms/${room.roomId}`, { method: "DELETE", token: room.hostToken });
const receipt = {
  label: "Playtest API smoke run",
  at: new Date().toISOString(),
  host: new URL(BASE).host,
  elapsedMs: Date.now() - t0,
  aiMode: a.mode,
  ai: a.ai,
  model: state.notes.find((n) => n.classification?.provenance)?.classification.provenance.model ?? null,
  notes: state.notes.map((n) => ({ text: n.text, status: n.classification?.status ?? null, category: n.classification?.category ?? null, best: n.classification?.best ?? null, runnerUp: n.classification?.runnerUp ?? null })),
  primary: a.primary,
  suggested: chosen ? chosen.ops : null,
  observed: a.observed,
  roomDeleted: true,
};
console.log(JSON.stringify(receipt, null, 2));
if (process.env.SMOKE_RECEIPT) writeFileSync(process.env.SMOKE_RECEIPT, JSON.stringify(receipt, null, 2) + "\n");
