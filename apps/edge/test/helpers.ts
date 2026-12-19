import { exports } from "cloudflare:workers";
import { env } from "cloudflare:test";
import { SAMPLE_GOAL, SAMPLE_TOURNAMENT, type TaskEvent } from "@intentos/contracts";
import type { CreateRoomResponse, HostSnapshot, JoinResponse } from "../src/shared/api.ts";

export const ORIGIN = "https://playtest.test";
export const CODE = "test-operator-code-0123456789";

let n = 0;
export const rid = () => `req-${Date.now().toString(36)}-${(n++).toString(36)}`;

export async function call(path: string, init: { method?: string; body?: unknown; token?: string; origin?: string | null; headers?: Record<string, string> } = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(init.headers ?? {}) };
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  if (init.body !== undefined) headers["content-type"] = "application/json";
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { method: init.method ?? (init.body !== undefined ? "POST" : "GET"), headers, body: init.body !== undefined ? JSON.stringify(init.body) : undefined }));
}

export async function createRoom(spec: unknown = SAMPLE_TOURNAMENT, goal: unknown = SAMPLE_GOAL): Promise<CreateRoomResponse> {
  const r = await call("/api/rooms", { body: { operatorCode: CODE, spec, goal } });
  if (r.status !== 201) throw new Error(`create failed ${r.status} ${await r.text()}`);
  return r.json();
}

export async function joinRoom(room: CreateRoomResponse, width = 360): Promise<JoinResponse> {
  const r = await call("/api/join", { body: { roomId: room.roomId, invite: room.inviteToken, consent: true, width } });
  if (r.status !== 200) throw new Error(`join failed ${r.status} ${await r.text()}`);
  return r.json();
}

export async function hostState(room: CreateRoomResponse): Promise<HostSnapshot> {
  const r = await call(`/api/rooms/${room.roomId}/state`, { token: room.hostToken });
  if (r.status !== 200) throw new Error(`state failed ${r.status}`);
  return r.json();
}

export function ev(revision: number) {
  let seq = 0;
  let t = 0;
  const base = () => ({ seq: seq++, t: (t += 900), revision, viewport: "narrow" as const });
  return {
    start: (): TaskEvent => ({ ...base(), type: "task_start" }),
    miss: (fx = "m4"): TaskEvent => ({ ...base(), type: "target_selected", componentId: `row:${fx}`, outcome: "miss" }),
    hit: (fx = "m4"): TaskEvent => ({ ...base(), type: "target_selected", componentId: `action:save-match:${fx}`, outcome: "hit" }),
    save: (fx = "m4"): TaskEvent => ({ ...base(), type: "action", componentId: `action:save-match:${fx}`, action: "save", targetId: fx }),
    goal: (): TaskEvent => ({ ...base(), type: "goal_reached" }),
    giveUp: (): TaskEvent => ({ ...base(), type: "give_up" }),
    note: (note: string, componentId = "action:save-match:m4"): TaskEvent => ({ ...base(), type: "feedback", componentId, note }),
  };
}

export async function send(room: CreateRoomResponse, guest: JoinResponse, revision: number, events: TaskEvent[], opts: { requestId?: string; epoch?: string } = {}) {
  return call(`/api/rooms/${room.roomId}/events`, { token: guest.sessionToken, body: { requestId: opts.requestId ?? rid(), expectedRevision: revision, epoch: opts.epoch ?? "epoch-one", events } });
}

export function stub(roomId: string) {
  return env.ROOMS.get(env.ROOMS.idFromName(roomId));
}

export async function analyze(room: CreateRoomResponse, revision: number, extra: Record<string, unknown> = {}) {
  return call(`/api/rooms/${room.roomId}/analyze`, { token: room.hostToken, body: { requestId: rid(), expectedRevision: revision, ...extra } });
}

export async function revise(room: CreateRoomResponse, revision: number, body: Record<string, unknown>, token = room.hostToken) {
  return call(`/api/rooms/${room.roomId}/revisions`, { token, body: { requestId: rid(), expectedRevision: revision, ...body } });
}
