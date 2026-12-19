import { appendFileSync } from "node:fs";
import { getPlatformProxy } from "wrangler";
import { EMBED_MODEL, validateEmbedResponse } from "../src/shared/classify.ts";

const LEDGER = new URL("../fixtures/ai-ledger.jsonl", import.meta.url);

export async function openLiveAI() {
  if (process.env.INTENTOS_ALLOW_REMOTE_AI !== "1") throw new Error("Set INTENTOS_ALLOW_REMOTE_AI=1 to call Workers AI. This uses the account's Workers AI quota.");
  const { env, dispose } = await getPlatformProxy({ configPath: new URL("./wrangler.tools.jsonc", import.meta.url).pathname, remoteBindings: true });
  const totals = { calls: 0, inputTokens: 0, neurons: 0 };
  async function embed(texts, purpose, batch = 16) {
    const out = [];
    for (let i = 0; i < texts.length; i += batch) {
      const chunk = texts.slice(i, i + batch);
      const raw = await env.AI.run(EMBED_MODEL, { text: chunk });
      const v = validateEmbedResponse(raw, chunk.length);
      if (!v.ok) throw new Error(`Workers AI response rejected: ${v.reason}`);
      totals.calls++;
      totals.inputTokens += v.inputTokens ?? 0;
      totals.neurons += v.neurons ?? 0;
      appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), purpose, model: EMBED_MODEL, texts: chunk.length, inputTokens: v.inputTokens, neurons: v.neurons, pooling: raw.pooling ?? null }) + "\n");
      out.push(...v.vectors);
    }
    return out;
  }
  return { embed, totals, dispose };
}
