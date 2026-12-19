export const OLLAMA_BASE = process.env.BENCH_OLLAMA_BASE ?? "http://127.0.0.1:11434";
export const MODEL = "qwen3.5:4b";

export interface ModelConfig {
  temperature: 0;
  seed: number;
  num_ctx: 4096;
  num_predict: number;
  think: false;
  stream: false;
}

export const CONFIG: ModelConfig = { temperature: 0, seed: 20261219, num_ctx: 4096, num_predict: 1800, think: false, stream: false };

export type Message = { role: "system" | "user" | "assistant"; content: string };

export interface CallRecord {
  purpose: string;
  attempt: number;
  model: string;
  digest: string | null;
  ollamaVersion: string | null;
  config: ModelConfig;
  startedAt: string;
  wallMs: number;
  ok: boolean;
  error: string | null;
  done_reason: string | null;
  prompt_eval_count: number | null;
  eval_count: number | null;
  load_duration_ns: number | null;
  total_duration_ns: number | null;
  prompt_eval_duration_ns: number | null;
  eval_duration_ns: number | null;
  promptBytes: number;
  outputBytes: number;
}

export interface ChatOutcome {
  content: string;
  record: CallRecord;
}

export interface Chat {
  (req: { purpose: string; attempt: number; messages: Message[]; format: object; numPredict?: number; signal?: AbortSignal }): Promise<ChatOutcome>;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

export interface Runtime {
  version: string | null;
  model: string;
  digest: string | null;
}

export async function probe(base = OLLAMA_BASE, f: typeof fetch = fetch): Promise<{ ok: true; runtime: Runtime } | { ok: false; reason: string }> {
  try {
    const tags = (await (await f(`${base}/api/tags`, { signal: AbortSignal.timeout(2000) })).json()) as { models?: { name?: string; digest?: string }[] };
    const m = (tags.models ?? []).find((x) => x.name === MODEL);
    if (!m) return { ok: false, reason: `${MODEL} is not installed in Ollama` };
    let version: string | null = null;
    try {
      version = String(((await (await f(`${base}/api/version`, { signal: AbortSignal.timeout(2000) })).json()) as { version?: string }).version ?? "") || null;
    } catch {
      version = null;
    }
    return { ok: true, runtime: { version, model: MODEL, digest: m.digest ?? null } };
  } catch {
    return { ok: false, reason: `Ollama is not reachable at ${base}` };
  }
}

export async function unload(base = OLLAMA_BASE, f: typeof fetch = fetch): Promise<void> {
  await f(`${base}/api/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, keep_alive: 0 }), signal: AbortSignal.timeout(30_000) });
  for (let i = 0; i < 50; i++) {
    const ps = (await (await f(`${base}/api/ps`)).json()) as { models?: { name?: string }[] };
    if (!(ps.models ?? []).some((m) => m.name === MODEL)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("model did not unload within 10 s");
}

export async function loaded(base = OLLAMA_BASE, f: typeof fetch = fetch): Promise<boolean> {
  const ps = (await (await f(`${base}/api/ps`)).json()) as { models?: { name?: string }[] };
  return (ps.models ?? []).some((m) => m.name === MODEL);
}

export function createChat(runtime: Runtime, opts: { base?: string; fetch?: typeof fetch; config?: ModelConfig } = {}): Chat {
  const base = opts.base ?? OLLAMA_BASE;
  const f = opts.fetch ?? fetch;
  const config = opts.config ?? CONFIG;
  return async ({ purpose, attempt, messages, format, numPredict, signal }) => {
    const cfg: ModelConfig = { ...config, num_predict: Math.min(numPredict ?? config.num_predict, config.num_predict) };
    const body = JSON.stringify({
      model: runtime.model,
      messages,
      stream: false,
      think: false,
      format,
      keep_alive: "10m",
      options: { temperature: cfg.temperature, seed: cfg.seed, num_ctx: cfg.num_ctx, num_predict: cfg.num_predict },
    });
    const record: CallRecord = {
      purpose,
      attempt,
      model: runtime.model,
      digest: runtime.digest,
      ollamaVersion: runtime.version,
      config: cfg,
      startedAt: new Date().toISOString(),
      wallMs: 0,
      ok: false,
      error: null,
      done_reason: null,
      prompt_eval_count: null,
      eval_count: null,
      load_duration_ns: null,
      total_duration_ns: null,
      prompt_eval_duration_ns: null,
      eval_duration_ns: null,
      promptBytes: new TextEncoder().encode(messages.map((m) => m.content).join("")).byteLength,
      outputBytes: 0,
    };
    const t0 = performance.now();
    try {
      const res = await f(`${base}/api/chat`, { method: "POST", headers: { "content-type": "application/json" }, body, signal: signal ?? AbortSignal.timeout(240_000) });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const j = (await res.json()) as Record<string, unknown> & { message?: { content?: string }; model?: string };
      const content = String(j.message?.content ?? "");
      Object.assign(record, {
        model: String(j.model ?? runtime.model),
        ok: true,
        done_reason: typeof j.done_reason === "string" ? j.done_reason : null,
        prompt_eval_count: num(j.prompt_eval_count),
        eval_count: num(j.eval_count),
        load_duration_ns: num(j.load_duration),
        total_duration_ns: num(j.total_duration),
        prompt_eval_duration_ns: num(j.prompt_eval_duration),
        eval_duration_ns: num(j.eval_duration),
        outputBytes: new TextEncoder().encode(content).byteLength,
      });
      record.wallMs = Math.round(performance.now() - t0);
      return { content, record };
    } catch (e) {
      record.wallMs = Math.round(performance.now() - t0);
      record.error = (e as Error).message.slice(0, 200);
      return { content: "", record };
    }
  };
}

export function chatClientAdapter(chat: Chat, sink: (r: CallRecord) => void, purpose: string) {
  let n = 0;
  return {
    async chat(req: { model: string; messages: Message[]; format: object; signal: AbortSignal; numPredict?: number }) {
      n++;
      const out = await chat({ purpose: n === 1 ? purpose : `${purpose}-repair`, attempt: n, messages: req.messages, format: req.format, numPredict: req.numPredict ?? 768, signal: req.signal });
      sink(out.record);
      if (!out.record.ok) throw new Error(out.record.error ?? "model call failed");
      const r = out.record;
      return {
        content: out.content,
        model: r.model,
        wallMs: r.wallMs,
        done_reason: r.done_reason,
        prompt_eval_count: r.prompt_eval_count,
        eval_count: r.eval_count,
        load_duration: r.load_duration_ns,
        total_duration: r.total_duration_ns,
        prompt_eval_duration: r.prompt_eval_duration_ns,
        eval_duration: r.eval_duration_ns,
      };
    },
  };
}
