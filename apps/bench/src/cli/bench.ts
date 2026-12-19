import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBroker } from "@intentos/broker";
import { ABLATIONS, VARIANTS, type Variant } from "../ablation";
import { CONTEXT_BUDGET_TOKENS, SKILL_BUDGET_TOKENS } from "../arms";
import { BUILD_NUM_PREDICT, BUILDER_RULES, REPAIR_ALLOWANCE } from "../builder";
import { toCsv } from "../csv";
import { MLX_PORT, portListening, redact, RequestLogWatch } from "../env";
import { FIXTURES } from "../fixtures";
import { GATE_IDS, sha256 } from "../gates";
import { CONFIG, createChat, loaded, probe, unload } from "../ollama";
import { runOne, type Arm, type Block, type RunRecord } from "../record";
import { summarize } from "../summary";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const resultsDir = process.env.BENCH_RESULTS_DIR ? path.resolve(process.env.BENCH_RESULTS_DIR) : path.join(root, "results");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const budgetMin = Number(arg("budget-min") ?? 60);
const fixtureFilter = arg("fixtures")?.split(",");
const fixed = { warm: arg("warm-reps"), cold: arg("cold-reps"), ablation: arg("ablation-reps") };

const p = await probe();
if (!p.ok) {
  console.error(`BLOCKED: ${p.reason}. The benchmark needs Ollama with qwen3.5:4b on 127.0.0.1:11434. Nothing was written.`);
  process.exit(2);
}
const runtime = p.runtime;
const chat = createChat(runtime);
const fixtures = FIXTURES.filter((f) => !fixtureFilter || fixtureFilter.includes(f.id));

const benchStarted = new Date();
const stamp = benchStarted.toISOString().replace(/[:.]/g, "-");
const base = `bench-${stamp}`;
const shotsRel = `${base}-shots`;
const work = mkdtempSync(path.join(tmpdir(), "intentos-bench-run-"));
const shotsTmp = path.join(work, "shots");
mkdirSync(shotsTmp, { recursive: true });
const saveShot = (runId: string, png: Buffer) => {
  writeFileSync(path.join(shotsTmp, `${runId}.png`), png);
  return `${shotsRel}/${runId}.png`;
};

const watch = new RequestLogWatch(process.env.BENCH_MLX_LOG);
const sourceFiles = ["fixtures.ts", "gates.ts", "builder.ts", "arms.ts", "browser.ts", "schema.ts", "ablation.ts"];
const predeclared = Object.fromEntries(sourceFiles.map((f) => [`src/${f}`, sha256(readFileSync(path.join(root, "src", f)))]));

const b0 = performance.now();
const broker = await createBroker({ dataDir: path.join(work, "broker"), allowRemote: false, budgetInr: 0, defaults: { stitch: false } });
const probes = await broker.probeAll(AbortSignal.timeout(60_000));
const brokerSetupMs = Math.round(performance.now() - b0);
const detectorProbe = probes["detect-slop.impeccable"] ?? null;

const records: RunRecord[] = [];
const harnessLog: { at: string; event: string; wallMs: number | null }[] = [];
let seq = 0;

async function ensureWarm(): Promise<boolean> {
  if (await loaded()) return true;
  const t = performance.now();
  await chat({ purpose: "harness-warmup", attempt: 1, messages: [{ role: "user", content: "Reply with {}" }], format: { type: "object" }, numPredict: 8 });
  harnessLog.push({ at: new Date().toISOString(), event: "warm-up call (not counted in any arm)", wallMs: Math.round(performance.now() - t) });
  return false;
}

function checkpoint(status: "partial" | "complete", plan: unknown, extra: Record<string, unknown> = {}) {
  const doc = {
    format: "intentos.bench.v1",
    status,
    label: "Experiment A: a comparison of two workflows (direct prompt vs IntentOS planning) on one renderer. It does not measure unrestricted coding agents.",
    startedAt: benchStarted.toISOString(),
    finishedAt: status === "complete" ? new Date().toISOString() : null,
    runtime: { ollamaVersion: runtime.version, model: runtime.model, digest: runtime.digest, endpoint: "127.0.0.1:11434", node: process.version, platform: `${process.platform}-${process.arch}` },
    config: { ...CONFIG, buildNumPredict: BUILD_NUM_PREDICT, briefNumPredict: 768, repairAllowance: REPAIR_ALLOWANCE, contextBudgetTokens: CONTEXT_BUDGET_TOKENS, skillBudgetTokens: SKILL_BUDGET_TOKENS },
    builderRulesSha256: sha256(BUILDER_RULES),
    gates: GATE_IDS,
    predeclaredSourceSha256: predeclared,
    environment: {
      mlxServer: { port: MLX_PORT, listeningAtStart: portListening(MLX_PORT), requestLogMonitored: watch.monitored, rule: "A run is contaminated if a POST request reached the mlx server during it." },
      brokerSetupMs,
      detector: detectorProbe,
      energy: { status: "unavailable", missing: "No power sensor readings were recorded. macOS powermetrics needs sudo and was not used." },
    },
    fees: { currency: "INR", note: "Both arms ran on this device through local Ollama. API fee ₹0 each; percentage saving N/A. No hypothetical cloud price is shown because no versioned price table was fetched." },
    plan,
    fixtures: fixtures.map((f) => ({ id: f.id, label: f.label, domain: f.domain, request: f.request, facts: f.facts, interactions: f.interactions, initialSnapshot: f.initial ? sha256(JSON.stringify(f.initial)) : null, expect: f.expect })),
    harnessLog,
    records,
    summary: summarize(records),
    ...extra,
  };
  mkdirSync(resultsDir, { recursive: true });
  const file = path.join(resultsDir, status === "complete" ? `${base}.json` : `${base}.partial.json`);
  writeFileSync(file, redact(JSON.stringify(doc, null, 2)));
  return file;
}

async function run(block: Block, rep: number, fxIndex: number, arm: Arm, variant: Variant | null, order: number, pairId: string) {
  const fx = fixtures[fxIndex]!;
  const phase = block === "cold" ? "cold" : "warm";
  let wasLoaded: boolean;
  if (phase === "cold") {
    const t = performance.now();
    await unload();
    harnessLog.push({ at: new Date().toISOString(), event: "unload model (keep_alive 0)", wallMs: Math.round(performance.now() - t) });
    wasLoaded = false;
  } else wasLoaded = await ensureWarm();
  const runId = `${String(++seq).padStart(3, "0")}-${block}-${fx.id}-${arm}${variant && variant !== "full" ? `-${variant}` : ""}-r${rep}`;
  const r = await runOne({ runId, pairId, block, phase, rep, order, fx, arm, variant, chat, broker, watch, modelLoadedAtStart: wasLoaded, saveShot });
  records.push(r);
  console.log(`${runId} ${r.passed ? "PASS" : "FAIL"} ${(r.wallMs / 1000).toFixed(1)} s, ${r.modelCalls} call(s), ${r.outputTokens ?? "?"} out tok${r.passed ? "" : ` | ${r.finalFailures.slice(0, 2).join(" | ")}`}${r.env.contaminated ? " CONTAMINATED" : ""}`);
}

async function pair(block: Block, rep: number, fxIndex: number) {
  const order: Arm[] = (rep + fxIndex) % 2 === 0 ? ["baseline", "intentos"] : ["intentos", "baseline"];
  const pairId = `${block}:${fixtures[fxIndex]!.id}:${rep}`;
  for (const [k, arm] of order.entries()) await run(block, rep, fxIndex, arm, arm === "intentos" ? "full" : null, k + 1, pairId);
}

const t0 = performance.now();
await pair("cold", 1, 0);
const pilotMs = records.reduce((n, r) => n + r.wallMs, 0) / records.length;
const perRunMs = pilotMs + 3000;
const budgetMs = budgetMin * 60_000 - (performance.now() - t0);
const n = fixtures.length;
const cost = (cold: number, warm: number, abl: number) => (cold * n * 2 + warm * n * 2 + abl * n * ABLATIONS.length) * perRunMs;
let warmReps = 3;
let coldReps = 1;
let ablReps = 1;
while (warmReps > 1 && cost(coldReps, warmReps, ablReps) - 2 * perRunMs > budgetMs) warmReps--;
if (cost(coldReps, warmReps, ablReps) - 2 * perRunMs > budgetMs) ablReps = 0;
if (cost(2, warmReps, ablReps) - 2 * perRunMs <= budgetMs * 0.9) coldReps = 2;
if (fixed.warm) warmReps = Number(fixed.warm);
if (fixed.cold) coldReps = Number(fixed.cold);
if (fixed.ablation) ablReps = Number(fixed.ablation);
const plan = { pilotArmRunMs: Math.round(pilotMs), budgetMinutes: budgetMin, coldReps, warmReps, ablationReps: ablReps, ablations: ABLATIONS.map((v) => ({ variant: v, flags: VARIANTS[v] })), estimatedTotalMinutes: Math.round(cost(coldReps, warmReps, ablReps) / 60_000) };
console.log(`pilot arm run ${(pilotMs / 1000).toFixed(1)} s; plan ${JSON.stringify(plan)}`);
checkpoint("partial", plan);

for (let rep = 1; rep <= coldReps; rep++)
  for (let i = 0; i < n; i++) {
    if (rep === 1 && i === 0) continue;
    await pair("cold", rep, i);
    checkpoint("partial", plan);
  }
for (let rep = 1; rep <= warmReps; rep++)
  for (let i = 0; i < n; i++) {
    await pair("warm", rep, i);
    checkpoint("partial", plan);
  }
for (let rep = 1; rep <= ablReps; rep++)
  for (let i = 0; i < n; i++)
    for (const v of ABLATIONS) {
      await run("ablation", rep, i, "intentos", v, 1, `ablation:${fixtures[i]!.id}:${rep}:${v}`);
      checkpoint("partial", plan);
    }

const totalComputeMs = Math.round(performance.now() - t0);
await broker.dispose();

const experimentB = (() => {
  const dir = path.resolve(root, "../studio/results");
  try {
    const f = readdirSync(dir).filter((x) => /^9b-live-edit-.*\.json$/.test(x)).sort().at(-1);
    if (!f) return { status: "not found", note: "No saved run of apps/studio/scripts/challenge-9b.ts was found." };
    const text = readFileSync(path.join(dir, f), "utf8");
    const j = JSON.parse(text) as Record<string, unknown>;
    return { status: "referenced", file: `apps/studio/results/${f}`, sha256: sha256(text), note: "Experiment B was run by apps/studio/scripts/challenge-9b.ts, not by this runner. Copied here by reference.", label: j.label, startedAt: j.startedAt, arms: j.arms, sameChangedFields: j.sameChangedFields, sameValues: j.sameValues, contentPreserved: j.contentPreserved, interactionsUnaffected: j.interactionsUnaffected, userDecisionTime: j.userDecisionTime };
  } catch (e) {
    return { status: "unreadable", note: (e as Error).message.slice(0, 200) };
  }
})();

const finalFile = checkpoint("complete", plan, { totalComputeMs, experimentB });
rmSync(path.join(resultsDir, `${base}.partial.json`), { force: true });
renameSync(shotsTmp, path.join(resultsDir, shotsRel));

const runCols = ["runId", "pairId", "block", "phase", "rep", "fixture", "arm", "variant", "order", "startedAt", "passed", "attempts", "repairs", "wallMs", "modelWallMs", "browserMs", "toolWallMs", "modelCalls", "planningModelCalls", "promptTokens", "outputTokens", "tokensPartial", "loadNs", "totalDurationNs", "promptEvalNs", "evalNs", "durationsPartial", "feeInr", "artifactSha256", "specSha256", "screenshot", "contaminated", "mlxListeningBefore", "mlxPostRequests", "firstAttemptFailures", "finalFailures"];
writeFileSync(
  path.join(resultsDir, `${base}-runs.csv`),
  redact(toCsv(runCols, records.map((r) => ({ ...r, variant: r.variant ?? "", contaminated: r.env.contaminated, mlxListeningBefore: r.env.mlxListeningBefore, mlxPostRequests: r.env.mlxPostRequests, firstAttemptFailures: r.firstAttemptFailures.join(" | "), finalFailures: r.finalFailures.join(" | "), gates: undefined, calls: undefined, tools: undefined, planning: undefined, phaseMs: undefined, env: undefined, finalSpec: undefined })))),
);
const callCols = ["runId", "arm", "variant", "purpose", "attempt", "model", "digest", "ollamaVersion", "temperature", "seed", "num_ctx", "num_predict", "startedAt", "wallMs", "ok", "error", "done_reason", "prompt_eval_count", "eval_count", "load_duration_ns", "total_duration_ns", "prompt_eval_duration_ns", "eval_duration_ns", "promptBytes", "outputBytes"];
writeFileSync(
  path.join(resultsDir, `${base}-calls.csv`),
  redact(toCsv(callCols, records.flatMap((r) => r.calls.map((c) => ({ runId: r.runId, arm: r.arm, variant: r.variant ?? "", ...c, temperature: c.config.temperature, seed: c.config.seed, num_ctx: c.config.num_ctx, num_predict: c.config.num_predict, config: undefined }))))),
);
console.log(`total compute ${(totalComputeMs / 60_000).toFixed(1)} min`);
console.log(`Saved ${path.relative(process.cwd(), finalFile)}, ${base}-runs.csv, ${base}-calls.csv and ${shotsRel}/`);
rmSync(work, { recursive: true, force: true });
