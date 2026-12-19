import { exports } from "cloudflare:workers";
import { SAMPLE_GOAL, SAMPLE_TOURNAMENT, digestSpec, type SiteSpec } from "@intentos/contracts";
import { describe, expect, it } from "vitest";
import anchorFile from "../src/shared/anchors.v1.json";
import type { EvidenceCategory } from "../src/shared/api.ts";
import { EMBED_DIMS, EMBED_MODEL, classifyVector, l2normalise, loadAnchors, validateEmbedResponse, type AnchorFile } from "../src/shared/classify.ts";
import { keywordClassify } from "../src/shared/keyword.ts";
import { searchPatches } from "../src/shared/patchsearch.ts";
import { PROTOTYPES, TAXONOMY_VERSION, normaliseNote, type IssueCategory } from "../src/shared/taxonomy.ts";
import { handlePlaytest } from "../src/worker/playtest.ts";
import { ORIGIN } from "./helpers.ts";

const vec = (seed: number) => Array.from({ length: EMBED_DIMS }, (_, i) => Math.sin(i * 0.37 + seed));

describe("Workers AI response validation fails closed", () => {
  it("accepts the observed text-form shape and reads usage", () => {
    const r = validateEmbedResponse({ data: [vec(1), vec(2)], shape: [2, 1024], pooling: "cls", response: null, meta: { cost_metric_name_1: "input_tokens", cost_metric_value_1: 16, neurons: 0.0172 } }, 2);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.vectors).toHaveLength(2);
      expect(r.inputTokens).toBe(16);
      expect(r.neurons).toBeCloseTo(0.0172);
      const n = Math.hypot(...r.vectors[0]!);
      expect(n).toBeCloseTo(1, 5);
    }
  });
  it.each([
    ["contexts form with vectors under response", { response: [vec(1)], shape: [1, 1024] }, 1],
    ["wrong count", { data: [vec(1)], shape: [1, 1024] }, 2],
    ["wrong dims", { data: [vec(1).slice(0, 512)] }, 1],
    ["non-finite value", { data: [[...vec(1).slice(0, 1023), Number.NaN]] }, 1],
    ["all zeros", { data: [Array(1024).fill(0)] }, 1],
    ["shape mismatch", { data: [vec(1)], shape: [1, 768] }, 1],
    ["not an object", "oops", 1],
  ])("rejects %s", (_n, raw, count) => {
    expect(validateEmbedResponse(raw, count).ok).toBe(false);
  });
});

describe("anchor file", () => {
  it("comes from real bge-m3 output with provenance and covers every prototype", () => {
    const f = anchorFile as AnchorFile;
    expect(f.model).toBe(EMBED_MODEL);
    expect(f.taxonomyVersion).toBe(TAXONOMY_VERSION);
    expect(f.dims).toBe(1024);
    expect(f.provenance).toContain("Workers AI binding");
    expect(f.usage.calls).toBeGreaterThan(0);
    expect(f.usage.neurons).toBeGreaterThan(0);
    const expected = PROTOTYPES.reduce((n, p) => n + p.positives.length + p.contrasts.length, 0);
    expect(f.entries).toHaveLength(expected);
    expect(PROTOTYPES.length).toBeGreaterThanOrEqual(6);
    expect(PROTOTYPES.length).toBeLessThanOrEqual(10);
    const a = loadAnchors(f);
    for (const e of a.entries) expect(e.vector.every(Number.isFinite)).toBe(true);
  });
  it("classifies each seed positive into its own category when compared with itself included", () => {
    const a = loadAnchors(anchorFile as AnchorFile);
    const loose = { minBest: 0, minMargin: 0, contrastGap: -1 };
    for (const e of a.entries.filter((x) => x.role === "positive")) expect(classifyVector(e.vector, a, loose).best.category).toBe(e.category);
  });
  it("abstains on a vector unlike any anchor", () => {
    const a = loadAnchors(anchorFile as AnchorFile);
    const c = classifyVector(l2normalise(vec(42)), a, a.thresholds);
    expect(c.status).toBe("abstain");
  });
});

describe("keyword baseline", () => {
  it("matches obvious keywords and abstains otherwise", () => {
    expect(keywordClassify("the button is tiny").category).toBe("small_target");
    expect(keywordClassify("hmm").status).toBe("abstain");
    expect(normaliseNote("  Save   KAHAN hai?? ")).toBe("save kahan hai");
  });
});

describe("constrained patch search", () => {
  const cat = (category: IssueCategory, sessions = 2): EvidenceCategory => ({ category, sessions, notes: sessions, duplicates: 0, sources: ["ai"], noteIds: [] });
  const search = async (spec: SiteSpec, primary: IssueCategory, cats: EvidenceCategory[], pointedKinds: ("action" | "row" | "heading")[] = ["action"]) =>
    searchPatches({ spec, digest: await digestSpec(spec), goal: SAMPLE_GOAL, categories: cats, primary, pointedKinds, recorded: [] });

  it("prefers a visible label for an unclear save control and explains the rejects", async () => {
    const r = await search(SAMPLE_TOURNAMENT, "unclear_label", [cat("unclear_label")]);
    expect(r.candidates[0]!.status).toBe("chosen");
    expect(r.candidates[0]!.ops).toEqual([{ path: "primaryAction.showLabel", value: true }]);
    expect(r.combosConsidered).toBe(0);
    const reasons = Object.fromEntries(r.candidates.slice(1).map((c) => [c.id, c.reason]));
    expect(reasons["p0-row-end"]).toMatch(/partly/);
    expect(reasons["p0-bigger-target"]).toMatch(/partly/);
  });
  it("picks a bigger target for small-target evidence", async () => {
    const r = await search(SAMPLE_TOURNAMENT, "small_target", [cat("small_target")]);
    expect(r.candidates[0]!.ops).toEqual([{ path: "primaryAction.minTargetPx", value: 44 }]);
  });
  it("never touches locked paths and falls back to the next smallest edit", async () => {
    const locked = { ...SAMPLE_TOURNAMENT, locked: ["primaryAction.showLabel"] };
    const r = await search(locked, "unclear_label", [cat("unclear_label")]);
    expect(r.candidates.find((c) => c.id === "p0-show-label")!.reason).toMatch(/locked/);
    const chosen = r.candidates.find((c) => c.status === "chosen")!;
    expect(chosen.ops.some((o) => o.path === "primaryAction.showLabel")).toBe(false);
    expect(chosen.ops.length).toBe(2);
    expect(r.combosConsidered).toBeGreaterThan(0);
  });
  it("rejects control edits when testers pointed at a heading", async () => {
    const r = await search(SAMPLE_TOURNAMENT, "unclear_label", [cat("unclear_label")], ["heading"]);
    expect(r.candidates.every((c) => c.status === "rejected")).toBe(true);
  });
  it("says when a fix is already in place", async () => {
    const done = { ...SAMPLE_TOURNAMENT, primaryAction: { ...SAMPLE_TOURNAMENT.primaryAction, feedback: "toast" as const } };
    const r = await search(done, "missing_feedback", [cat("missing_feedback")]);
    expect(r.candidates.find((c) => c.id === "p0-toast-feedback")!.reason).toMatch(/Not needed/);
  });
  it("never edits content or prices", async () => {
    for (const p of ["unclear_label", "small_target", "poor_contrast", "missing_feedback", "confusing_order", "too_much_motion"] as IssueCategory[]) {
      const r = await search(SAMPLE_TOURNAMENT, p, [cat(p)]);
      for (const c of r.candidates) for (const o of c.ops) expect(o.path.startsWith("content")).toBe(false);
    }
  });
});

describe("mounting into another Worker", () => {
  it("returns null for paths it does not own", async () => {
    const env = { AI: {} as Ai, ASSETS: {} as Fetcher, ROOMS: {} as never };
    for (const p of ["/", "/api/refine", "/api/leaderboard", "/assets/x.js", "/playtest/assets/x.js"]) expect(await handlePlaytest(new Request(`${ORIGIN}${p}`), env)).toBeNull();
  });
  it("serves the host and guest pages with a strict CSP", async () => {
    for (const p of ["/playtest/", "/playtest/join"]) {
      const r = await exports.default.fetch(new Request(`${ORIGIN}${p}`));
      expect(r.status).toBe(200);
      const csp = r.headers.get("content-security-policy")!;
      expect(csp).toContain("script-src 'self' 'sha256-");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toContain("'unsafe-eval'");
      expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
      const html = await r.text();
      expect(html).not.toMatch(/OPERATOR_CODE|operator-code-0123/);
    }
  });
});
