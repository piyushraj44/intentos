import { EMBED_MODEL, MAX_BATCH, decodeF32, l2normalise, loadAnchors, validateEmbedResponse, type AnchorFile, type AnchorSet } from "../shared/classify.ts";
import anchorFile from "../shared/anchors.v1.json";
import cassette from "../../fixtures/recorded-embeddings.v1.json";

export type EmbedResult =
  | { ok: true; vectors: Float32Array[]; inputTokens: number | null; neurons: number | null }
  | { ok: false; code: "ai_error" | "ai_invalid" | "ai_timeout" | "not_recorded"; message: string };

export interface Embedder {
  mode: "live" | "fixture";
  embed(texts: string[]): Promise<EmbedResult>;
}

let anchors: AnchorSet | null = null;
export function getAnchors(): AnchorSet {
  anchors ??= loadAnchors(anchorFile as AnchorFile);
  return anchors;
}

export function liveEmbedder(ai: Ai, timeoutMs: number): Embedder {
  return {
    mode: "live",
    async embed(texts) {
      if (texts.length < 1 || texts.length > MAX_BATCH) return { ok: false, code: "ai_invalid", message: "batch size out of range" };
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const run = (ai.run as (m: string, i: unknown) => Promise<unknown>)(EMBED_MODEL, { text: texts });
        const timeout = new Promise<"timeout">((r) => (timer = setTimeout(() => r("timeout"), timeoutMs)));
        const raw = await Promise.race([run, timeout]);
        if (raw === "timeout") return { ok: false, code: "ai_timeout", message: "Workers AI did not answer in time." };
        const v = validateEmbedResponse(raw, texts.length);
        if (!v.ok) return { ok: false, code: "ai_invalid", message: "Workers AI returned an unexpected response, so it was not used." };
        return v;
      } catch {
        return { ok: false, code: "ai_error", message: "Workers AI is unavailable right now, possibly because the daily free allowance is used up." };
      } finally {
        if (timer) clearTimeout(timer);
      }
    },
  };
}

const recorded = (cassette as { vectors: Record<string, string> }).vectors;

export function fixtureEmbedder(): Embedder {
  return {
    mode: "fixture",
    async embed(texts) {
      const out: Float32Array[] = [];
      for (const t of texts) {
        const b64 = recorded[t];
        if (!b64) return { ok: false, code: "not_recorded", message: "Fixture mode only knows notes recorded from an earlier real Workers AI run. Pick the issue by hand." };
        out.push(l2normalise(decodeF32(b64)));
      }
      return { ok: true, vectors: out, inputTokens: null, neurons: null };
    },
  };
}
