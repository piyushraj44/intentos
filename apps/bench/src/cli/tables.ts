import { readFileSync } from "node:fs";
import path from "node:path";
import type { RunRecord } from "../record";
import type { Summary } from "../summary";

const file = process.argv[2];
if (!file) {
  console.error("usage: tsx src/cli/tables.ts <results.json>");
  process.exit(1);
}
const doc = JSON.parse(readFileSync(file, "utf8")) as { records: RunRecord[]; summary: Summary; totalComputeMs: number; plan: Record<string, unknown>; environment: Record<string, unknown> };
const s = doc.summary;
const f1 = (n: number | null | undefined) => (n === null || n === undefined ? "undefined" : (n / 1000).toFixed(1));
const sp = (x: { n: number; median: number | null; min: number | null; max: number | null }, k = 1) => (x.n === 0 ? "no samples" : `${k === 1000 ? f1(x.median) : x.median} (${k === 1000 ? f1(x.min) : x.min} to ${k === 1000 ? f1(x.max) : x.max})${x.n === 1 ? ", demo" : ""}`);
const out: string[] = [`Source: \`${path.basename(file)}\`. Total compute ${(doc.totalComputeMs / 60000).toFixed(1)} min. Plan ${JSON.stringify({ cold: doc.plan.coldReps, warm: doc.plan.warmReps, ablation: doc.plan.ablationReps, pilotArmRunMs: doc.plan.pilotArmRunMs })}. Contaminated runs: ${s.contaminatedRuns.length}.`, ""];
for (const b of s.blocks) {
  out.push(`### ${b.block}`, "", "| Arm | Runs | Passes | Total wall s | Wall s per pass | Model calls | Output tokens | Fee | Fee per pass |", "|---|---|---|---|---|---|---|---|---|");
  for (const [n, a] of [["Baseline", b.baseline], ["IntentOS", b.intentos]] as const) out.push(`| ${n} | ${a.runs} | ${a.passes} | ${f1(a.totalWallMs)} | ${f1(a.wallMsPerPass)} | ${a.modelCalls} | ${a.outputTokens}${a.outputTokensPartial ? " (partial)" : ""} | ₹${a.totalFeeInr} | ${a.feeInrPerPass === undefined ? "undefined" : `₹${a.feeInrPerPass}`} |`);
  out.push("", `Fee saving: ${b.fees.percent}.`, "", "| Paired difference (IntentOS minus baseline) | Comparable pairs | Median (range), comparable | Median (range), all pairs | Pairs where IntentOS used more |", "|---|---|---|---|---|");
  for (const d of b.diffs) {
    const k = d.metric.startsWith("wallMs") ? 1000 : 1;
    out.push(`| ${d.metric.replace(" (IntentOS minus baseline)", "")}${k === 1000 ? " (s)" : ""} | ${d.comparablePairs} of ${d.totalPairs} | ${sp(d.comparable, k)} | ${sp(d.allPairs, k)} | ${d.negativeResults} |`);
  }
  out.push("", "| Fixture | Baseline passes | IntentOS passes | Baseline wall s per pass | IntentOS wall s per pass |", "|---|---|---|---|---|");
  for (const f of b.byFixture) out.push(`| ${f.fixture} | ${f.baseline.passes} of ${f.baseline.runs} | ${f.intentos.passes} of ${f.intentos.runs} | ${f1(f.baseline.wallMsPerPass)} | ${f1(f.intentos.wallMsPerPass)} |`);
  out.push("");
}
out.push("### ablations", "", "| Toggle | Passes | Full passes | Wall s, toggle minus full (comparable) | Output tokens, toggle minus full (comparable) | Repairs seen |", "|---|---|---|---|---|---|");
for (const a of s.ablations) {
  const w = a.diffs.find((d) => d.metric.startsWith("wallMs"))!;
  const o = a.diffs.find((d) => d.metric.startsWith("outputTokens"))!;
  out.push(`| ${a.variant} | ${a.passes} of ${a.runs} | ${a.fullPasses} of ${a.runs} | ${sp(w.comparable, 1000)} | ${sp(o.comparable)} | ${a.repairsSeen} |`);
}
out.push("", "### failures (all runs that failed, and first-attempt failures that were repaired)", "", "| Run | Result | Repairs | First attempt failures | Final failures |", "|---|---|---|---|---|");
for (const r of doc.records) if (!r.passed || r.repairs) out.push(`| ${r.runId} | ${r.passed ? "pass" : "fail"} | ${r.repairs} | ${r.firstAttemptFailures.slice(0, 3).join("; ").replace(/\|/g, "/")} | ${r.passed ? "" : r.finalFailures.slice(0, 3).join("; ").replace(/\|/g, "/")} |`);
out.push("", "### IntentOS planning and detector", "", "| Run | Brief calls | Skills | Context est. tokens (first attempt) | Detector |", "|---|---|---|---|---|");
for (const r of doc.records)
  if (r.arm === "intentos" && r.planning)
    out.push(`| ${r.runId} | ${r.planningModelCalls} | ${[...r.planning.skills.mandatory, ...r.planning.skills.optional].join(", ")} | ${r.planning.context[0]?.estimatedTokens ?? ""} | ${r.tools.map((t) => `${t.status}${t.total ? ` (${t.total})` : ""}, ${t.wallMs} ms`).join("; ") || "skipped"} |`);
console.log(out.join("\n"));
