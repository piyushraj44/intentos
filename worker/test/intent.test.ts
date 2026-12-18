import { describe, expect, it } from "vitest";
import { chatBody, extractJson, readModelOutput } from "../src/intent";
import { intentRunner } from "../src/intent-backend";
import { detectLexicon } from "../src/lexicon";

const okBody = { choices: [{ message: { content: '{"goal":"g"}' } }], usage: { prompt_tokens: 3, completion_tokens: 4 } };

function workersAi() {
  const models: string[] = [];
  const run = async (model: string) => {
    models.push(model);
    return { choices: [{ message: { content: '{"goal":"from workers ai"}' } }] };
  };
  return { run, models };
}

describe("intent output parsing", () => {
  it("reads OpenAI-style output with usage and neurons", () => {
    const call = readModelOutput({ ...okBody, usage: { ...okBody.usage, neurons: 12.5 } }, "x");
    expect(call).toEqual({ parsed: { goal: "g" }, rawText: '{"goal":"g"}', promptTokens: 3, completionTokens: 4, neurons: 12.5, source: "x" });
  });

  it("reads legacy { response } output that is already an object", () => {
    expect(readModelOutput({ response: { goal: "g" } }).parsed).toEqual({ goal: "g" });
  });

  it("strips think blocks, fences and surrounding prose", () => {
    expect(extractJson('<think>a { b</think>\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":1} hope that helps')).toEqual({ a: 1 });
    expect(extractJson("no json")).toBeUndefined();
  });

  it("disables thinking, caps output and passes lexicon and answers to the model", () => {
    const body = chatBody("swarm it", detectLexicon("swarm it"), [{ questionId: "q1", question: "Backend?", answer: "Supabase" }]);
    expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(body.max_tokens).toBe(1200);
    const user = (body.messages as { content: string }[])[1]!.content;
    expect(user).toContain('- "swarm" (said 1x): Split the work across parallel subagents.');
    expect(user).toContain("- Q: Backend?\n  A: Supabase");
  });
});

describe("intentRunner", () => {
  it("uses Workers AI with the configured model when no endpoint is set", async () => {
    const ai = workersAi();
    const r = await intentRunner({ INTENT_MODEL: "@cf/qwen/qwen3.8-27b" }, ai.run)({});
    expect(r.source).toBe("workers-ai:@cf/qwen/qwen3.8-27b");
    expect(ai.models).toEqual(["@cf/qwen/qwen3.8-27b"]);
  });

  it("uses the endpoint with bearer key and model override when it answers", async () => {
    const ai = workersAi();
    let seen: { url: string; auth: string | null; model: unknown } | null = null;
    const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
      seen = { url: String(url), auth: new Headers(init?.headers).get("authorization"), model: JSON.parse(String(init?.body)).model };
      return Response.json(okBody);
    }) as typeof fetch;
    const run = intentRunner(
      { INTENT_ENDPOINT_URL: "https://tunnel.example/v1/chat/completions", INTENT_ENDPOINT_KEY: "k", INTENT_ENDPOINT_MODEL: "qwen-small-ft" },
      ai.run,
      f,
    );
    const r = await run({ messages: [] });
    expect(r).toEqual({ out: okBody, source: "endpoint" });
    expect(seen).toEqual({ url: "https://tunnel.example/v1/chat/completions", auth: "Bearer k", model: "qwen-small-ft" });
    expect(ai.models).toEqual([]);
  });

  it("falls back to Workers AI when the endpoint errors", async () => {
    const ai = workersAi();
    const f = (async () => new Response("bad gateway", { status: 502 })) as typeof fetch;
    const r = await intentRunner({ INTENT_ENDPOINT_URL: "https://tunnel.example" }, ai.run, f)({});
    expect(r.source).toBe("workers-ai:@cf/qwen/qwen3.8-27b");
  });

  it("falls back to Workers AI when the endpoint times out", async () => {
    const ai = workersAi();
    const f = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as typeof fetch;
    const started = Date.now();
    const r = await intentRunner({ INTENT_ENDPOINT_URL: "https://tunnel.example", INTENT_ENDPOINT_TIMEOUT_MS: "50" }, ai.run, f)({});
    expect(r.source).toBe("workers-ai:@cf/qwen/qwen3.8-27b");
    expect(Date.now() - started).toBeLessThan(2000);
  });
});
