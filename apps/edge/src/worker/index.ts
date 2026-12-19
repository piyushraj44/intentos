import { BASE_PATH } from "../shared/limits.ts";
import { handlePlaytest, type PlaytestEnv } from "./playtest.ts";

export { PlaytestRoom } from "./room.ts";
export { handlePlaytest } from "./playtest.ts";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const res = await handlePlaytest(request, env, ctx);
    if (res) return res;
    const url = new URL(request.url);
    if (url.pathname === "/") return Response.redirect(new URL(BASE_PATH, url).toString(), 302);
    if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/ws/")) return new Response(JSON.stringify({ error: "Not found.", code: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<PlaytestEnv>;
