import { handlePlaytest } from "@intentos/edge";
import type { Env } from "./env";
import { errorResponse, HttpError, json, readBody, readJson } from "./http";
import { speak, transcribe } from "./audio";
import type { AiRun } from "./intent";
import { createEngineProbe, intentRunner } from "./intent-backend";
import { refine } from "./refine";
import { readSign } from "./sign";
import { leaderboard, logRun, runRow, storeConfig } from "./store";
import { audioContentType, LIMITS, parseRefineRequest, parseSignRequest, parseSpeakRequest } from "./validate";

type Handler = (req: Request, env: Env, ctx: ExecutionContext) => Promise<Response>;

const aiRun = (env: Env): AiRun => (model, input) => (env.AI.run as (m: string, i: unknown) => Promise<unknown>)(model, input);

const probeEngines = createEngineProbe();

const routes: Record<string, { method: string; handler: Handler }> = {
  "/api/refine": {
    method: "POST",
    handler: async (req, env, ctx) => {
      const body = parseRefineRequest(await readJson(req, LIMITS.refineBodyBytes));
      const { report, diagnostics } = await refine(intentRunner(env, aiRun(env), body.engine ?? "cloud"), body);
      ctx.waitUntil(logRun(storeConfig(env), runRow(body.name, report)).catch((e) => console.error("log failed", e)));
      return json(report, 200, { "x-intentos-diagnostics": JSON.stringify(diagnostics).replace(/[^\x20-\x7e]/g, "?") });
    },
  },
  "/api/transcribe": {
    method: "POST",
    handler: async (req, env) => {
      const type = audioContentType(req);
      const audio = await readBody(req, LIMITS.audioBytes);
      return json(await transcribe(aiRun(env), audio, type, { env }));
    },
  },
  "/api/speak": {
    method: "POST",
    handler: async (req, env) => {
      const { text } = parseSpeakRequest(await readJson(req, LIMITS.speakBodyBytes));
      const speech = await speak(aiRun(env), text, { env });
      return new Response(speech.audio, { headers: { "content-type": speech.contentType, "cache-control": "no-store", "x-intentos-voice": speech.provider } });
    },
  },
  "/api/sign": {
    method: "POST",
    handler: async (req, env) => json(await readSign(env, parseSignRequest(await readJson(req, LIMITS.signBodyBytes)))),
  },
  "/api/engines": {
    method: "GET",
    handler: async (_req, env) => json(await probeEngines(env)),
  },
  "/api/leaderboard": {
    method: "GET",
    handler: async (_req, env) => json(await leaderboard(storeConfig(env))),
  },
};

export default {
  async fetch(req, env, ctx): Promise<Response> {
    const playtest = await handlePlaytest(req, env, ctx);
    if (playtest) return playtest;
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) {
      if (env.ASSETS) return env.ASSETS.fetch(req);
      return new Response("Web app not built. Run the web build to create web/dist.", { status: 404 });
    }
    const route = routes[url.pathname];
    if (!route) return errorResponse(404, "Not found");
    if (req.method !== route.method) {
      const res = errorResponse(405, `Method not allowed; use ${route.method}`);
      res.headers.set("allow", route.method);
      return res;
    }
    try {
      return await route.handler(req, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return errorResponse(e.status, e.message);
      console.error("unhandled", e);
      return errorResponse(500, "Internal error");
    }
  },
} satisfies ExportedHandler<Env>;

export { PlaytestRoom } from "@intentos/edge";
