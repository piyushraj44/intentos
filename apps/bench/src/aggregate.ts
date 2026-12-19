export interface Spread {
  n: number;
  median: number | null;
  min: number | null;
  max: number | null;
  label: "demo (one sample)" | "sample" | "no samples";
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function spread(xs: number[]): Spread {
  if (xs.length === 0) return { n: 0, median: null, min: null, max: null, label: "no samples" };
  return { n: xs.length, median: median(xs), min: Math.min(...xs), max: Math.max(...xs), label: xs.length === 1 ? "demo (one sample)" : "sample" };
}

export function costPerSuccess(totalSpend: number, passes: number): number | undefined {
  return passes > 0 ? totalSpend / passes : undefined;
}

export function percentSaving(baseline: number, optimized: number): number | null {
  return baseline > 0 ? (100 * (baseline - optimized)) / baseline : null;
}

export function formatPercent(p: number | null): string {
  return p === null ? "N/A" : `${p.toFixed(1)}%`;
}

export interface ArmRunLike {
  pairId: string;
  arm: string;
  passed: boolean;
  wallMs: number;
  feeInr: number;
  modelCalls: number;
  promptTokens: number | null;
  outputTokens: number | null;
}

export interface ArmSummary {
  runs: number;
  passes: number;
  failures: number;
  totalWallMs: number;
  totalFeeInr: number;
  wallMsPerPass: number | undefined;
  feeInrPerPass: number | undefined;
  modelCalls: number;
  outputTokens: number;
  outputTokensPartial: boolean;
}

export function summarizeArm(runs: ArmRunLike[]): ArmSummary {
  const passes = runs.filter((r) => r.passed).length;
  const totalWallMs = runs.reduce((n, r) => n + r.wallMs, 0);
  const totalFeeInr = runs.reduce((n, r) => n + r.feeInr, 0);
  return {
    runs: runs.length,
    passes,
    failures: runs.length - passes,
    totalWallMs,
    totalFeeInr,
    wallMsPerPass: costPerSuccess(totalWallMs, passes),
    feeInrPerPass: costPerSuccess(totalFeeInr, passes),
    modelCalls: runs.reduce((n, r) => n + r.modelCalls, 0),
    outputTokens: runs.reduce((n, r) => n + (r.outputTokens ?? 0), 0),
    outputTokensPartial: runs.some((r) => r.outputTokens === null),
  };
}

export interface PairedDiff {
  metric: string;
  comparable: Spread;
  allPairs: Spread;
  comparablePairs: number;
  totalPairs: number;
  negativeResults: number;
}

export function pairedDiffs<T extends ArmRunLike>(a: T[], b: T[], metric: (r: T) => number | null, name: string): PairedDiff {
  const byPair = new Map(a.map((r) => [r.pairId, r]));
  const comparable: number[] = [];
  const all: number[] = [];
  let total = 0;
  for (const rb of b) {
    const ra = byPair.get(rb.pairId);
    if (!ra) continue;
    total++;
    const x = metric(ra);
    const y = metric(rb);
    if (x === null || y === null) continue;
    all.push(y - x);
    if (ra.passed && rb.passed) comparable.push(y - x);
  }
  return { metric: name, comparable: spread(comparable), allPairs: spread(all), comparablePairs: comparable.length, totalPairs: total, negativeResults: comparable.filter((d) => d > 0).length };
}
