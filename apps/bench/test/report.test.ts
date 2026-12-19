import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { renderReport, type ReportInput, type ReportRun } from "../src/report";
import { summarize } from "../src/summary";
import type { RunRecord } from "../src/record";

const rec = (over: Partial<ReportRun>): ReportRun => ({
  runId: "001-warm-tournament-baseline-r1",
  pairId: "warm:tournament:1",
  block: "warm",
  rep: 1,
  fixture: "tournament",
  arm: "baseline",
  variant: null,
  startedAt: "2026-12-19T12:00:00.000Z",
  wallMs: 20_000,
  passed: true,
  repairs: 0,
  modelCalls: 1,
  promptTokens: 300,
  outputTokens: 600,
  tokensPartial: false,
  modelWallMs: 19_000,
  browserMs: 900,
  toolWallMs: 0,
  feeInr: 0,
  artifactSha256: "a".repeat(64),
  finalFailures: [],
  firstAttemptFailures: [],
  calls: [{ purpose: "build", startedAt: "2026-12-19T12:00:00.010Z", wallMs: 19_000, prompt_eval_count: 300, eval_count: 600, done_reason: "stop", load_duration_ns: 1_000_000 }],
  tools: [],
  phaseMs: { build: 20_000 },
  env: { contaminated: false, mlxListeningBefore: true },
  screenshot: null,
  ...over,
});

function input(records: ReportRun[]): ReportInput {
  return {
    fileName: "bench-test.json",
    shots: {},
    doc: {
      label: "Experiment A: a comparison of two workflows on one renderer. It does not measure unrestricted coding agents.",
      status: "complete",
      startedAt: "2026-12-19T12:00:00.000Z",
      finishedAt: "2026-12-19T12:10:00.000Z",
      totalComputeMs: 600_000,
      runtime: { ollamaVersion: "0.40.24", model: "qwen3.5:4b", digest: "7f3251fa6878" },
      plan: { coldReps: 0, warmReps: 1, ablationReps: 0 },
      environment: { mlxServer: { listeningAtStart: true, requestLogMonitored: true }, detector: null, energy: { status: "unavailable", missing: "no sensor" } },
      records,
      summary: summarize(records as unknown as RunRecord[]),
    },
  };
}

const html = renderReport(
  input([
    rec({}),
    rec({ runId: "002-warm-tournament-intentos-r1", arm: "intentos", variant: "full", passed: false, finalFailures: ['content: missing text "Riverside Open"'], modelCalls: 2, tools: [{ tool: "impeccable detect", wallMs: 150, status: "clean", total: 0 }] }),
  ]),
);

describe("report HTML", () => {
  it("has a strict CSP whose hashes match the inline style and script", () => {
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1]!.replace(/&#39;/g, "'");
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|https?:/);
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)![1]!;
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;
    const h = (s: string) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
    expect(csp).toContain(`style-src ${h(style)}`);
    expect(csp).toContain(`script-src ${h(script)}`);
    expect(html).not.toMatch(/\sstyle="/);
  });
  it("loads nothing external and calls no model", () => {
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/<link\b|<iframe\b|src="(?!data:)/);
    expect(html).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|11434/);
  });
  it("shows Unavailable for energy, carbon and water with what is missing, and labels the scenario", () => {
    expect(html.match(/<p class="unavail">Unavailable<\/p>/g)).toHaveLength(3);
    expect(html).toContain("Missing: power readings");
    expect(html).toContain("Illustrative scenario");
    expect(html).toContain("not a measurement");
  });
  it("shows failures, N/A fee saving and undefined cost per pass at zero passes", () => {
    expect(html).toContain("Fee saving: N/A");
    expect(html).toContain("undefined (0 passes)");
    expect(html).toContain("missing text &quot;Riverside Open&quot;");
    expect(html).toContain("does not measure unrestricted coding agents");
  });
  it("embeds the data safely", () => {
    const evil = renderReport(input([rec({ finalFailures: ["</script><script>alert(1)</script>"], passed: false })]));
    const data = /<script type="application\/json" id="bench-data">([\s\S]*?)<\/script>/.exec(evil)![1]!;
    expect(data).not.toContain("</script>");
    expect(JSON.parse(data).records[0].finalFailures[0]).toBe("</script><script>alert(1)</script>");
  });
});
