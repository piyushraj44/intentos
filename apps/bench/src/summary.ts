import { ABLATIONS } from "./ablation";
import { formatPercent, pairedDiffs, percentSaving, summarizeArm, type ArmSummary, type PairedDiff } from "./aggregate";
import type { RunRecord } from "./record";

export interface BlockSummary {
  block: "cold" | "warm";
  baseline: ArmSummary;
  intentos: ArmSummary;
  byFixture: { fixture: string; baseline: ArmSummary; intentos: ArmSummary }[];
  diffs: PairedDiff[];
  fees: { baselineInr: number; intentosInr: number; percent: string };
}

export interface AblationSummary {
  variant: string;
  pairedWith: string;
  runs: number;
  passes: number;
  fullPasses: number;
  diffs: PairedDiff[];
  repairsSeen: number;
  note: string;
}

export interface Summary {
  contaminatedRuns: string[];
  excludedFromComparisons: string[];
  blocks: BlockSummary[];
  ablations: AblationSummary[];
}

const metrics: [string, (r: RunRecord) => number | null][] = [
  ["wallMs (IntentOS minus baseline)", (r) => r.wallMs],
  ["modelCalls (IntentOS minus baseline)", (r) => r.modelCalls],
  ["promptTokens (IntentOS minus baseline)", (r) => (r.tokensPartial ? null : r.promptTokens)],
  ["outputTokens (IntentOS minus baseline)", (r) => (r.tokensPartial ? null : r.outputTokens)],
];

export function summarize(records: RunRecord[]): Summary {
  const contaminated = records.filter((r) => r.env.contaminated === true).map((r) => r.runId);
  const clean = records.filter((r) => r.env.contaminated !== true);
  const blocks: BlockSummary[] = [];
  for (const block of ["cold", "warm"] as const) {
    const rs = clean.filter((r) => r.block === block);
    if (!rs.length) continue;
    const base = rs.filter((r) => r.arm === "baseline");
    const io = rs.filter((r) => r.arm === "intentos");
    const fixtures = [...new Set(rs.map((r) => r.fixture))];
    const b = summarizeArm(base);
    const i = summarizeArm(io);
    blocks.push({
      block,
      baseline: b,
      intentos: i,
      byFixture: fixtures.map((f) => ({ fixture: f, baseline: summarizeArm(base.filter((r) => r.fixture === f)), intentos: summarizeArm(io.filter((r) => r.fixture === f)) })),
      diffs: metrics.map(([name, m]) => pairedDiffs(base, io, m, name)),
      fees: { baselineInr: b.totalFeeInr, intentosInr: i.totalFeeInr, percent: formatPercent(percentSaving(b.totalFeeInr, i.totalFeeInr)) },
    });
  }
  const ablations: AblationSummary[] = [];
  const full = clean.filter((r) => r.block === "warm" && r.arm === "intentos");
  for (const v of ABLATIONS) {
    const vs = clean.filter((r) => r.block === "ablation" && r.variant === v);
    if (!vs.length) continue;
    const partner = vs.map((r) => full.find((f) => f.fixture === r.fixture && f.rep === r.rep)).filter((x): x is RunRecord => !!x);
    const asPairs = (rs: RunRecord[]) => rs.map((r) => ({ ...r, pairId: `${r.fixture}:${r.rep}` }));
    const a = asPairs(partner);
    const bb = asPairs(vs);
    const repairsSeen = vs.reduce((n, r) => n + r.repairs, 0) + partner.reduce((n, r) => n + r.repairs, 0);
    ablations.push({
      variant: v,
      pairedWith: "IntentOS full workflow, warm block, same fixture and repetition",
      runs: vs.length,
      passes: vs.filter((r) => r.passed).length,
      fullPasses: partner.filter((r) => r.passed).length,
      diffs: metrics.map(([name, m]) => pairedDiffs(a, bb, m, name.replace("IntentOS minus baseline", `${v} minus full`))),
      repairsSeen,
      note:
        v === "no-policies" && repairsSeen === 0
          ? "No repair happened in these runs, and the policy only acts on a repair, so this toggle had no opportunity to change the outcome."
          : v === "no-detector"
            ? "The detector reports findings and never edits the artifact, so this toggle changes time spent and evidence recorded, not the artifact."
            : "",
    });
  }
  return { contaminatedRuns: contaminated, excludedFromComparisons: contaminated, blocks, ablations };
}
