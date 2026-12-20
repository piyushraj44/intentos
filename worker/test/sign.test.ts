import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";
import { readSign } from "../src/sign";
import { parseSignRequest } from "../src/validate";

const FRAME = "/9j/4AAQSkZJRg==";
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

function gemini(answer: unknown) {
  const bodies: Record<string, any>[] = [];
  const impl = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string));
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
  }) as unknown as typeof fetch;
  return { impl, bodies };
}

describe("sign reading", () => {
  it("sends every frame as inline JPEG and returns a bounded reading", async () => {
    const g = gemini({ reading: "thank you", alternatives: ["good", "hello", "extra"], confidence: "medium", handsVisible: true });
    const r = await readSign({ GEMINI_API_KEY: "k" }, { frames: [FRAME, FRAME, FRAME] }, g.impl);
    expect(r).toEqual({ reading: "thank you", alternatives: ["good", "hello"], confidence: "medium", handsVisible: true, model: "gemini-3.5-flash-lite", via: "direct" });
    const parts = g.bodies[0]!.contents[0].parts;
    expect(parts.filter((p: any) => p.inlineData?.mimeType === "image/jpeg")).toHaveLength(3);
    expect(g.bodies[0]!.generationConfig.temperature).toBe(0);
  });

  it("treats an unexpected confidence as low and missing fields as empty", async () => {
    const g = gemini({ reading: 42, confidence: "certain" });
    expect(await readSign({ GEMINI_API_KEY: "k" }, { frames: [FRAME] }, g.impl)).toMatchObject({ reading: "", alternatives: [], confidence: "low", handsVisible: false });
  });

  it("rejects bad frames at the boundary", () => {
    expect(() => parseSignRequest({ frames: [] })).toThrow(/1 to 6/);
    expect(() => parseSignRequest({ frames: ["data:image/jpeg;base64,abc"] })).toThrow(/without a data: prefix/);
    expect(() => parseSignRequest({ frames: Array(7).fill(FRAME) })).toThrow(/1 to 6/);
    expect(parseSignRequest({ frames: [FRAME] })).toEqual({ frames: [FRAME] });
  });

  it("answers 503 with a setup hint when no Gemini key is set", async () => {
    const env = { AI: { run: async () => ({}) } } as unknown as Env;
    const res = await worker.fetch(new Request("http://x/api/sign", { method: "POST", headers: { "content-type": "application/json", "x-intentos-provider": "gemini" }, body: JSON.stringify({ frames: [FRAME] }) }) as never, env, ctx);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Sign reading needs Gemini. Set the GEMINI_API_KEY secret on the Worker." });
  });

  it("refuses frames that did not come through the app's consent flow", async () => {
    const env = { AI: { run: async () => ({}) }, GEMINI_API_KEY: "g" } as unknown as Env;
    const res = await worker.fetch(new Request("http://x/api/sign", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ frames: [FRAME] }) }) as never, env, ctx);
    expect(res.status).toBe(403);
  });
});
