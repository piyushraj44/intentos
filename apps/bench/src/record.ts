import type { IntentBroker } from "@intentos/broker";
import type { SiteSpec } from "@intentos/contracts";
import { VARIANTS, type Variant } from "./ablation";
import { runBaseline, runIntentos, type ArmOutcome, type Planning, type ToolCall } from "./arms";
import type { RequestLogWatch } from "./env";
import { portListening, MLX_PORT } from "./env";
import type { Fixture } from "./fixtures";
import type { GateResult } from "./gates";
import type { CallRecord, Chat } from "./ollama";
import { sumNullable } from "./units";

export type Arm = "baseline" | "intentos";
export type Block = "cold" | "warm" | "ablation";

export interface RunRecord {
  runId: string;
  pairId: string;
  block: Block;
  phase: "cold" | "warm";
  rep: number;
  fixture: string;
  arm: Arm;
  variant: Variant | null;
  order: number;
  startedAt: string;
  wallMs: number;
  passed: boolean;
  attempts: number;
  repairs: number;
  firstAttemptFailures: string[];
  finalFailures: string[];
  gates: { attempt: number; results: GateResult[]; output: string; outputSha256: string }[];
  modelCalls: number;
  planningModelCalls: number;
  promptTokens: number | null;
  outputTokens: number | null;
  tokensPartial: boolean;
  loadNs: number | null;
  totalDurationNs: number | null;
  promptEvalNs: number | null;
  evalNs: number | null;
  durationsPartial: boolean;
  modelWallMs: number;
  browserMs: number;
  toolWallMs: number;
  feeInr: number;
  artifactSha256: string | null;
  specSha256: string | null;
  screenshot: string | null;
  chromeVersion: string | null;
  calls: CallRecord[];
  tools: ToolCall[];
  planning: Planning | null;
  phaseMs: Record<string, number>;
  env: { mlxListeningBefore: boolean; mlxListeningAfter: boolean; mlxLogMonitored: boolean; mlxPostRequests: number | null; mlxOtherRequests: number | null; contaminated: boolean | null; modelLoadedAtStart: boolean };
  finalSpec: SiteSpec | null;
  error: string | null;
}

export interface RunInput {
  runId: string;
  pairId: string;
  block: Block;
  phase: "cold" | "warm";
  rep: number;
  order: number;
  fx: Fixture;
  arm: Arm;
  variant: Variant | null;
  chat: Chat;
  broker: IntentBroker;
  watch: RequestLogWatch;
  modelLoadedAtStart: boolean;
  saveShot: (runId: string, png: Buffer) => string;
}

export function totals(calls: CallRecord[]) {
  const p = sumNullable(calls.map((c) => c.prompt_eval_count));
  const o = sumNullable(calls.map((c) => c.eval_count));
  const load = sumNullable(calls.map((c) => c.load_duration_ns));
  const tot = sumNullable(calls.map((c) => c.total_duration_ns));
  const pe = sumNullable(calls.map((c) => c.prompt_eval_duration_ns));
  const ev = sumNullable(calls.map((c) => c.eval_duration_ns));
  const any = calls.length > 0;
  return {
    promptTokens: any && p.missing < calls.length ? p.value : null,
    outputTokens: any && o.missing < calls.length ? o.value : null,
    tokensPartial: p.partial || o.partial,
    loadNs: any && load.missing < calls.length ? load.value : null,
    totalDurationNs: any && tot.missing < calls.length ? tot.value : null,
    promptEvalNs: any && pe.missing < calls.length ? pe.value : null,
    evalNs: any && ev.missing < calls.length ? ev.value : null,
    durationsPartial: load.partial || tot.partial || pe.partial || ev.partial,
  };
}

export async function runOne(i: RunInput): Promise<RunRecord> {
  const mlxBefore = portListening(MLX_PORT);
  i.watch.mark();
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  let out: ArmOutcome | null = null;
  let error: string | null = null;
  try {
    out = i.arm === "baseline" ? await runBaseline(i.fx, i.chat) : await runIntentos(i.fx, i.chat, i.broker, VARIANTS[i.variant ?? "full"]);
  } catch (e) {
    error = (e as Error).message.slice(0, 300);
  }
  const wallMs = Math.round(performance.now() - t0);
  const log = i.watch.read();
  const mlxAfter = portListening(MLX_PORT);
  const calls = out?.calls ?? [];
  const b = out?.build;
  const last = b?.attempts.at(-1);
  const shot = b?.screenshot ? i.saveShot(i.runId, b.screenshot) : null;
  return {
    runId: i.runId,
    pairId: i.pairId,
    block: i.block,
    phase: i.phase,
    rep: i.rep,
    fixture: i.fx.id,
    arm: i.arm,
    variant: i.variant,
    order: i.order,
    startedAt,
    wallMs,
    passed: !!b?.passed && error === null,
    attempts: b?.attempts.length ?? 0,
    repairs: Math.max(0, (b?.attempts.length ?? 0) - 1),
    firstAttemptFailures: b?.attempts[0]?.failures ?? [],
    finalFailures: error ? [`harness error: ${error}`] : (last?.failures ?? []),
    gates: (b?.attempts ?? []).map((a) => ({ attempt: a.n, results: a.gates, output: a.output, outputSha256: a.outputSha256 })),
    modelCalls: calls.length,
    planningModelCalls: calls.filter((c) => c.purpose.startsWith("brief")).length,
    ...totals(calls),
    modelWallMs: calls.reduce((n, c) => n + c.wallMs, 0),
    browserMs: (b?.attempts ?? []).reduce((n, a) => n + (a.browserMs ?? 0), 0),
    toolWallMs: (out?.tools ?? []).reduce((n, t) => n + t.wallMs, 0),
    feeInr: 0,
    artifactSha256: last?.htmlSha256 ?? null,
    specSha256: last?.specSha256 ?? null,
    screenshot: shot,
    chromeVersion: b?.chromeVersion ?? null,
    calls,
    tools: out?.tools ?? [],
    planning: out?.planning ?? null,
    phaseMs: out?.phaseMs ?? {},
    env: {
      mlxListeningBefore: mlxBefore,
      mlxListeningAfter: mlxAfter,
      mlxLogMonitored: log.logMonitored,
      mlxPostRequests: log.postRequests,
      mlxOtherRequests: log.otherRequests,
      contaminated: log.logMonitored ? (log.postRequests ?? 0) > 0 : null,
      modelLoadedAtStart: i.modelLoadedAtStart,
    },
    finalSpec: b?.spec ?? null,
    error,
  };
}
