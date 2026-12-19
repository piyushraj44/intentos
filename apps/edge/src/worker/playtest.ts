import { GoalSchema, SAMPLE_GOAL, filterIds, parseSiteSpec, supportedActions, targetIds, type Goal, type SiteSpec } from "@intentos/contracts";
import { BASE_PATH, LIMITS } from "../shared/limits.ts";
import { RUNTIME_SCRIPT_HASH } from "./csp.generated.ts";
import type { PlaytestRoom, Reply } from "./room.ts";
import { viewportFrom } from "./room.ts";
import { bearer, constantTimeEqual, fail, json, originAllowed, randomToken, readJsonLimited, ROOM_RE, sha256Hex, TOKEN_RE } from "./security.ts";

export interface PlaytestEnv {
  AI: Ai;
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<PlaytestRoom>;
  OPERATOR_CODE?: string;
  AI_MODE?: string;
  ROOM_TTL_MINUTES?: string;
  ALLOWED_ORIGINS?: string;
}

export const PAGE_CSP = [
  "default-src 'self'",
  `script-src 'self' ${RUNTIME_SCRIPT_HASH}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

const PAGE_HEADERS: Record<string, string> = {
  "content-security-policy": PAGE_CSP,
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), geolocation=(), microphone=(self)",
  "cache-control": "no-store",
};

const toResponse = (r: unknown) => json((r as Reply).body, (r as Reply).status);

function roomStub(env: PlaytestEnv, roomId: string) {
  return env.ROOMS.get(env.ROOMS.idFromName(roomId));
}

export function goalProblem(spec: SiteSpec, goal: Goal): string | null {
  const actions = supportedActions(spec);
  if (goal.kind === "saved" && (!actions.includes("save") || !targetIds(spec).includes(goal.targetId))) return "The goal must save a match that exists on this page.";
  if (goal.kind === "shortlisted" && (!actions.includes("shortlist_add") || !targetIds(spec).includes(goal.targetId))) return "The goal must shortlist an item that exists on this page.";
  if (goal.kind === "filtered" && !filterIds(spec).includes(goal.filterId)) return "The goal must use a filter that exists on this page.";
  if (goal.kind === "rsvp" && !actions.includes("rsvp")) return "This page has no reply button for the goal.";
  return null;
}

async function createRoom(request: Request, env: PlaytestEnv): Promise<Response> {
  const body = await readJsonLimited(request, LIMITS.maxSpecBytes);
  if (!body.ok) return body.res;
  const b = body.value as { operatorCode?: unknown; spec?: unknown; goal?: unknown };
  if (!env.OPERATOR_CODE || env.OPERATOR_CODE.length < 8) return fail(503, "not_configured", "Room creation is not set up on this server.");
  if (typeof b.operatorCode !== "string" || !(await constantTimeEqual(b.operatorCode, env.OPERATOR_CODE))) return fail(403, "bad_code", "That access code is not right.");
  const parsed = parseSiteSpec(b.spec);
  if (!parsed.ok) return fail(400, "bad_spec", "This site file is not a valid IntentOS SiteSpec.", { issues: parsed.issues.slice(0, 8) });
  const spec = parsed.spec;
  let goal: Goal;
  if (b.goal === undefined || b.goal === null) {
    if (spec.id !== "sample-badminton") return fail(400, "no_goal", "Add a goal for testers.");
    goal = SAMPLE_GOAL;
  } else {
    const g = GoalSchema.safeParse(b.goal);
    if (!g.success) return fail(400, "bad_goal", "The goal is not in the expected format.");
    goal = g.data;
  }
  const problem = goalProblem(spec, goal);
  if (problem) return fail(400, "unsupported_goal", problem);
  const roomId = randomToken(16);
  const hostToken = randomToken(32);
  const inviteToken = randomToken(24);
  const ttlMin = Math.min(Math.max(Number(env.ROOM_TTL_MINUTES ?? LIMITS.roomTtlMinutes) || LIMITS.roomTtlMinutes, 1), LIMITS.roomTtlMinutes);
  const r = await roomStub(env, roomId).init({
    roomId,
    hostHash: await sha256Hex(hostToken),
    inviteHash: await sha256Hex(inviteToken),
    spec,
    goal,
    ttlMs: ttlMin * 60_000,
    aiMode: env.AI_MODE === "fixture" ? "fixture" : "live",
  });
  const reply = r as unknown as Reply;
  if (reply.status !== 200) return toResponse(reply);
  return json({ roomId, hostToken, inviteToken, expiresAt: (reply.body as { expiresAt: number }).expiresAt }, 201);
}

async function join(request: Request, env: PlaytestEnv): Promise<Response> {
  const body = await readJsonLimited(request, 2048);
  if (!body.ok) return body.res;
  const b = body.value as { roomId?: unknown; invite?: unknown; consent?: unknown; width?: unknown };
  if (typeof b.roomId !== "string" || !ROOM_RE.test(b.roomId) || typeof b.invite !== "string" || !TOKEN_RE.test(b.invite)) return fail(400, "bad_invite", "This invite link is not complete.");
  return toResponse(await roomStub(env, b.roomId).join({ invite: b.invite, consent: b.consent === true, viewport: viewportFrom(b.width) }));
}

async function servePage(request: Request, env: PlaytestEnv): Promise<Response> {
  const res = await env.ASSETS.fetch(request);
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("text/html")) return res;
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(PAGE_HEADERS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

export async function handlePlaytest(request: Request, env: PlaytestEnv, _ctx?: ExecutionContext): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const base = BASE_PATH.slice(0, -1);
  if (request.method === "GET" && (path === base || path === BASE_PATH || path === `${BASE_PATH}join` || path === `${BASE_PATH}join/`)) return servePage(request, env);

  const isWs = path.startsWith("/ws/");
  const isApi = path === "/api/rooms" || path === "/api/join" || path.startsWith("/api/rooms/");
  if (!isWs && !isApi) return null;

  if (request.method !== "GET" || isWs) {
    if (!originAllowed(request, env.ALLOWED_ORIGINS)) return fail(403, "bad_origin", "Requests must come from the Playtest page.");
  }

  if (isWs) {
    const m = /^\/ws\/([A-Za-z0-9_-]{22})$/.exec(path);
    if (!m || request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") return fail(400, "bad_ws", "Expected a WebSocket connection.");
    return roomStub(env, m[1]!).fetch(request);
  }

  if (path === "/api/rooms") return request.method === "POST" ? createRoom(request, env) : fail(405, "method", "Use POST.");
  if (path === "/api/join") return request.method === "POST" ? join(request, env) : fail(405, "method", "Use POST.");

  const m = /^\/api\/rooms\/([A-Za-z0-9_-]{22})(?:\/(state|events|analyze|revisions|export|leave))?$/.exec(path);
  if (!m) return fail(404, "not_found", "Not found.");
  const stub = roomStub(env, m[1]!);
  const token = bearer(request);
  const action = m[2];
  const method = request.method;
  if (!action) return method === "DELETE" ? toResponse(await stub.remove(token)) : fail(405, "method", "Use DELETE.");
  if (action === "state" || action === "export") {
    if (method !== "GET") return fail(405, "method", "Use GET.");
    return toResponse(action === "state" ? await stub.state(token) : await stub.exportPatch(token));
  }
  if (method !== "POST") return fail(405, "method", "Use POST.");
  if (action === "leave") return toResponse(await stub.leave(token));
  const body = await readJsonLimited(request, LIMITS.maxBodyBytes);
  if (!body.ok) return body.res;
  if (action === "events") return toResponse(await stub.events(token, body.value));
  if (action === "analyze") return toResponse(await stub.analyze(token, body.value));
  return toResponse(await stub.revise(token, body.value));
}

export { PlaytestRoom } from "./room.ts";
