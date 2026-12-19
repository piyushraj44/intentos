import { describe, expect, it } from "vitest";
import { costPerSuccess, formatPercent, median, pairedDiffs, percentSaving, spread, summarizeArm, type ArmRunLike } from "../src/aggregate";
import { csvCell, toCsv } from "../src/csv";
import { totals } from "../src/record";
import { nsToMs, nsToS, sumNullable } from "../src/units";
import type { CallRecord } from "../src/ollama";

describe("nanosecond conversion", () => {
  it("converts Ollama durations exactly", () => {
    expect(nsToMs(1_717_784_833)).toBeCloseTo(1717.784833, 6);
    expect(nsToS(20_777_158_042)).toBeCloseTo(20.777158042, 9);
    expect(nsToMs(0)).toBe(0);
    expect(nsToMs(null)).toBeNull();
  });
  it("marks sums with a missing value as partial", () => {
    expect(sumNullable([1, null, 2])).toEqual({ value: 3, partial: true, missing: 1 });
    expect(sumNullable([1, 2])).toEqual({ value: 3, partial: false, missing: 0 });
  });
  it("keeps nanosecond totals per run, null when every call lacks a value", () => {
    const call = (over: Partial<CallRecord>): CallRecord => ({ purpose: "build", attempt: 1, model: "m", digest: null, ollamaVersion: null, config: { temperature: 0, seed: 1, num_ctx: 4096, num_predict: 10, think: false, stream: false }, startedAt: "", wallMs: 1, ok: true, error: null, done_reason: "stop", prompt_eval_count: 10, eval_count: 5, load_duration_ns: 1_000_000, total_duration_ns: 2_000_000_000, prompt_eval_duration_ns: 1, eval_duration_ns: 1, promptBytes: 1, outputBytes: 1, ...over });
    const t = totals([call({}), call({ eval_count: null, load_duration_ns: null })]);
    expect(t.promptTokens).toBe(20);
    expect(t.outputTokens).toBe(5);
    expect(t.tokensPartial).toBe(true);
    expect(t.totalDurationNs).toBe(4_000_000_000);
    expect(t.durationsPartial).toBe(true);
    expect(totals([call({ eval_count: null })]).outputTokens).toBeNull();
    expect(totals([]).promptTokens).toBeNull();
  });
});

const run = (pairId: string, arm: string, passed: boolean, wallMs: number, outputTokens: number | null = 100): ArmRunLike => ({ pairId, arm, passed, wallMs, feeInr: 0, modelCalls: 1, promptTokens: 10, outputTokens });

describe("aggregates", () => {
  it("cost per success is undefined at zero passes and includes failed runs otherwise", () => {
    expect(costPerSuccess(0, 0)).toBeUndefined();
    expect(costPerSuccess(90, 3)).toBe(30);
    const s = summarizeArm([run("a", "x", false, 10_000), run("b", "x", false, 20_000)]);
    expect(s.passes).toBe(0);
    expect(s.wallMsPerPass).toBeUndefined();
    expect(s.feeInrPerPass).toBeUndefined();
    const t = summarizeArm([run("a", "x", true, 10_000), run("b", "x", false, 20_000)]);
    expect(t.wallMsPerPass).toBe(30_000);
    expect(t.feeInrPerPass).toBe(0);
  });
  it("percent saving is N/A for zero fees and keeps negative values", () => {
    expect(percentSaving(0, 0)).toBeNull();
    expect(formatPercent(percentSaving(0, 0))).toBe("N/A");
    expect(percentSaving(100, 150)).toBe(-50);
    expect(formatPercent(-50)).toBe("-50.0%");
    expect(percentSaving(200, 50)).toBe(75);
  });
  it("median and range, with a demo label for one sample", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(spread([5, -2, 9])).toEqual({ n: 3, median: 5, min: -2, max: 9, label: "sample" });
    expect(spread([7]).label).toBe("demo (one sample)");
    expect(spread([]).label).toBe("no samples");
  });
  it("paired differences count only both-pass pairs as comparable and keep negative results", () => {
    const base = [run("p1", "baseline", true, 10_000), run("p2", "baseline", true, 10_000), run("p3", "baseline", false, 5_000)];
    const io = [run("p1", "intentos", true, 12_000), run("p2", "intentos", true, 7_000), run("p3", "intentos", true, 9_000)];
    const d = pairedDiffs(base, io, (r) => r.wallMs, "wall");
    expect(d.comparablePairs).toBe(2);
    expect(d.totalPairs).toBe(3);
    expect(d.comparable).toEqual({ n: 2, median: -500, min: -3000, max: 2000, label: "sample" });
    expect(d.allPairs.n).toBe(3);
    expect(d.negativeResults).toBe(1);
  });
  it("skips pairs whose metric is unavailable", () => {
    const d = pairedDiffs([run("p1", "b", true, 1, null)], [run("p1", "i", true, 1, 50)], (r) => r.outputTokens, "out");
    expect(d.comparable.n).toBe(0);
    expect(d.totalPairs).toBe(1);
  });
});

describe("CSV writer", () => {
  it("quotes commas, quotes, newlines and edge spaces, and leaves nulls empty", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(" pad")).toBe('" pad"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(false)).toBe("false");
    expect(csvCell(1.5)).toBe("1.5");
    expect(csvCell("₹40")).toBe("₹40");
  });
  it("writes a header and CRLF rows in column order", () => {
    expect(toCsv(["a", "b"], [{ b: 2, a: "x,y" }, { a: null }])).toBe('a,b\r\n"x,y",2\r\n,\r\n');
  });
});
