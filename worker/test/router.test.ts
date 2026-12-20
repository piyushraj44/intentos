import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";

const env = { AI: { run: async () => ({ response: "{}" }) } } as unknown as Env;
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const call = (path: string, init?: RequestInit) => worker.fetch(new Request("http://x" + path, init) as never, env, ctx);

describe("router", () => {
  it("rejects wrong methods with 405 and Allow", async () => {
    const res = await call("/api/refine");
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect(await res.json()).toEqual({ error: "Method not allowed; use POST" });
  });

  it("returns 404 JSON for unknown api routes", async () => {
    const res = await call("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Not found" });
  });

  it("rejects bad JSON, wrong content type and oversized bodies", async () => {
    const post = (body: string, type = "application/json") => call("/api/refine", { method: "POST", headers: { "content-type": type }, body });
    expect((await post("{bad")).status).toBe(400);
    expect(await (await post("{bad")).json()).toEqual({ error: "Body is not valid JSON" });
    expect((await post("{}", "text/plain")).status).toBe(415);
    const big = await post(JSON.stringify({ name: "a", transcript: "x".repeat(40000) }));
    expect(big.status).toBe(413);
  });

  it("rejects transcribe without an audio content type", async () => {
    const res = await call("/api/transcribe", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" });
    expect(res.status).toBe(415);
  });

  it("returns an empty leaderboard without Supabase secrets", async () => {
    const res = await call("/api/leaderboard");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("lists engines with Local unavailable when no endpoint is set", async () => {
    const res = await call("/api/engines");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      cloud: { available: true, label: "Cloud: Qwen 3.8 27B on Workers AI" },
      local: { available: false, label: "Local: fine-tuned Qwen3-4B (via Cloudflare Tunnel)" },
      gemini: { available: false, label: "Gemini on Google AI Studio", via: null },
    });
  });

  it("answers a local refine with Cloud when no endpoint is set", async () => {
    const res = await call("/api/refine", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "a", transcript: "swarm it", engine: "local" }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { engine: unknown }).engine).toEqual({ id: "cloud", label: "Cloud: Qwen 3.8 27B on Workers AI", fellBack: true });
  });

  it("rejects an unknown engine with 400", async () => {
    const res = await call("/api/refine", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "a", transcript: "swarm it", engine: "gpu" }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'engine must be "cloud", "local" or "gemini"' });
  });

  it("returns a fallback report when the model gives empty output", async () => {
    const res = await call("/api/refine", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "a", transcript: "swarm it" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { transcript: string; xqc: { total: number } };
    expect(body.transcript).toBe("swarm it");
    expect(body.xqc.total).toBe(1);
  });
});
