import type { EngineId, EnginesResponse } from "../../shared/contract";
import type { AiRun, ChatRun } from "./intent";
import { DEFAULT_INTENT_MODEL } from "./intent";
import { geminiGenerate, geminiKey } from "./gemini";
import { gatewayConfigured, type ProviderEnv } from "./providers";

export interface IntentBackendEnv extends ProviderEnv {
  INTENT_MODEL?: string;
  INTENT_ENDPOINT_URL?: string;
  INTENT_ENDPOINT_MODEL?: string;
  INTENT_ENDPOINT_KEY?: string;
  INTENT_ENDPOINT_TIMEOUT_MS?: string;
}

export const ENGINE_LABELS: Record<EngineId, string> = {
  cloud: "Cloud: Qwen 3.8 27B on Workers AI",
  local: "Local: fine-tuned Qwen3-4B (via Cloudflare Tunnel)",
  gemini: "Gemini on Google AI Studio",
};

interface ChatMessage {
  role: string;
  content: string;
}

function geminiChat(env: IntentBackendEnv, fetchImpl: typeof fetch): ChatRun {
  return async (body) => {
    const messages = (body.messages ?? []) as ChatMessage[];
    const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
    const user = messages.filter((m) => m.role !== "system").map((m) => m.content).join("\n\n");
    const format = body.response_format as { json_schema?: { schema?: Record<string, unknown> } } | undefined;
    const r = await geminiGenerate(
      env,
      { system, parts: [{ text: user }], schema: format?.json_schema?.schema, maxOutputTokens: Number(body.max_tokens) || 1200, temperature: Number(body.temperature ?? 0.2) },
      undefined,
      fetchImpl,
    );
    return {
      out: { choices: [{ message: { content: r.text } }], usage: { prompt_tokens: r.promptTokens, completion_tokens: r.completionTokens } },
      source: `gemini:${r.model} via ${r.via}${r.schemaDropped ? " (schema dropped)" : ""}`,
      engine: "gemini",
    };
  };
}

const DEFAULT_TIMEOUT_MS = 15000;

function endpointHeaders(env: IntentBackendEnv): Record<string, string> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (env.INTENT_ENDPOINT_KEY) headers.authorization = `Bearer ${env.INTENT_ENDPOINT_KEY}`;
  return headers;
}

export function intentRunner(env: IntentBackendEnv, ai: AiRun, engine: EngineId, fetchImpl: typeof fetch = fetch): ChatRun {
  const model = env.INTENT_MODEL?.trim() || DEFAULT_INTENT_MODEL;
  const workersAi: ChatRun = async (body) => ({ out: await ai(model, body), source: `workers-ai:${model}`, engine: "cloud" });
  if (engine === "gemini") {
    if (!geminiKey(env)) return workersAi;
    const gemini = geminiChat(env, fetchImpl);
    return async (body) => {
      try {
        return await gemini(body);
      } catch (e) {
        console.warn("Gemini failed, using Workers AI", e instanceof Error ? e.message : e);
        return workersAi(body);
      }
    };
  }
  const url = env.INTENT_ENDPOINT_URL?.trim();
  if (engine === "cloud" || !url) return workersAi;

  const timeoutMs = Number(env.INTENT_ENDPOINT_TIMEOUT_MS) > 0 ? Number(env.INTENT_ENDPOINT_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
  const headers = endpointHeaders(env);
  const endpointModel = env.INTENT_ENDPOINT_MODEL?.trim();

  return async (body) => {
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(endpointModel ? { ...body, model: endpointModel } : body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`endpoint returned ${res.status}`);
      return { out: await res.json(), source: "endpoint", engine: "local" };
    } catch (e) {
      console.warn("intent endpoint failed, using Workers AI", e instanceof Error ? e.message : e);
      return workersAi(body);
    }
  };
}

export function modelsUrl(endpointUrl: string): string {
  const u = new URL(endpointUrl);
  const path = u.pathname.replace(/\/+$/, "");
  if (/\/chat\/completions$/.test(path)) u.pathname = path.replace(/\/chat\/completions$/, "/models");
  else if (/\/v1$/.test(path)) u.pathname = `${path}/models`;
  else u.pathname = `${path}/v1/models`;
  u.search = "";
  return u.toString();
}

export interface EngineProbeOptions {
  ttlMs?: number;
  timeoutMs?: number;
  now?: () => number;
}

export type EngineProbe = (env: IntentBackendEnv, fetchImpl?: typeof fetch) => Promise<EnginesResponse>;

export function createEngineProbe({ ttlMs = 15000, timeoutMs = 2000, now = Date.now }: EngineProbeOptions = {}): EngineProbe {
  let cached: { url: string; at: number; available: Promise<boolean> } | null = null;

  async function check(url: string, env: IntentBackendEnv, fetchImpl: typeof fetch): Promise<boolean> {
    try {
      const res = await fetchImpl(modelsUrl(url), { headers: endpointHeaders(env), signal: AbortSignal.timeout(timeoutMs) });
      await res.body?.cancel();
      return res.ok;
    } catch {
      return false;
    }
  }

  return async (env, fetchImpl = fetch) => {
    const url = env.INTENT_ENDPOINT_URL?.trim();
    let available = false;
    if (url) {
      if (!cached || cached.url !== url || now() - cached.at >= ttlMs) {
        cached = { url, at: now(), available: check(url, env, fetchImpl) };
      }
      available = await cached.available;
    }
    return {
      cloud: { available: true, label: ENGINE_LABELS.cloud },
      local: { available, label: ENGINE_LABELS.local },
      gemini: { available: Boolean(geminiKey(env)), label: ENGINE_LABELS.gemini, via: geminiKey(env) ? (gatewayConfigured(env) ? "ai-gateway" : "direct") : null },
    };
  };
}
