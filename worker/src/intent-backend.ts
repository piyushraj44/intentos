import type { AiRun, ChatRun } from "./intent";
import { DEFAULT_INTENT_MODEL } from "./intent";

export interface IntentBackendEnv {
  INTENT_MODEL?: string;
  INTENT_ENDPOINT_URL?: string;
  INTENT_ENDPOINT_MODEL?: string;
  INTENT_ENDPOINT_KEY?: string;
  INTENT_ENDPOINT_TIMEOUT_MS?: string;
}

const DEFAULT_TIMEOUT_MS = 15000;

export function intentRunner(env: IntentBackendEnv, ai: AiRun, fetchImpl: typeof fetch = fetch): ChatRun {
  const model = env.INTENT_MODEL?.trim() || DEFAULT_INTENT_MODEL;
  const workersAi: ChatRun = async (body) => ({ out: await ai(model, body), source: `workers-ai:${model}` });
  const url = env.INTENT_ENDPOINT_URL?.trim();
  if (!url) return workersAi;

  const timeoutMs = Number(env.INTENT_ENDPOINT_TIMEOUT_MS) > 0 ? Number(env.INTENT_ENDPOINT_TIMEOUT_MS) : DEFAULT_TIMEOUT_MS;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (env.INTENT_ENDPOINT_KEY) headers.authorization = `Bearer ${env.INTENT_ENDPOINT_KEY}`;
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
      return { out: await res.json(), source: "endpoint" };
    } catch (e) {
      console.warn("intent endpoint failed, using Workers AI", e instanceof Error ? e.message : e);
      return workersAi(body);
    }
  };
}
