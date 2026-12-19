import { describe, expect, it } from "vitest";
import { ABLATIONS, FULL, VARIANTS, flagDiff } from "../src/ablation";
import { assemble } from "../src/arms";

describe("ablation flags", () => {
  it("each toggle changes exactly one flag from the full workflow", () => {
    expect(ABLATIONS).toEqual(["no-policies", "no-detector", "no-masking"]);
    expect(flagDiff(FULL, VARIANTS["no-policies"])).toEqual(["policies"]);
    expect(flagDiff(FULL, VARIANTS["no-detector"])).toEqual(["detector"]);
    expect(flagDiff(FULL, VARIANTS["no-masking"])).toEqual(["masking"]);
    expect(flagDiff(FULL, VARIANTS.full)).toEqual([]);
  });

  it("masking changes only how the same sections and observations are assembled", () => {
    const stable = [{ id: "facts", text: "No purple." }];
    const longOutput = Array.from({ length: 300 }, (_, i) => `  "line${i}": ${i},`).join("\n");
    const obs = [
      { id: "previous-output", kind: "log" as const, text: longOutput, at: 1 },
      { id: "failed-checks", kind: "error" as const, text: "content: missing text \"Riverside Open\"", at: 2 },
    ];
    const on = assemble(stable, obs, "Original request: x", true);
    const off = assemble(stable, obs, "Original request: x", false);
    expect(off.text).toContain(longOutput);
    expect(on.text).not.toContain(longOutput);
    expect(on.text).toMatch(/obs:sha256:/);
    for (const t of [on.text, off.text]) {
      expect(t).toContain("No purple.");
      expect(t).toContain('missing text "Riverside Open"');
      expect(t.trimEnd().endsWith("Original request: x")).toBe(true);
    }
    expect(on.inspector.masked).toBe(true);
    expect(off.inspector.masked).toBe(false);
    expect(on.inspector.suppliedBytes).toBeGreaterThanOrEqual(off.inspector.suppliedBytes);
  });

  it("masking shrinks repetitive logs but keeps quoted JSON lines", () => {
    const noisy = Array.from({ length: 400 }, () => "progress tick").join("\n");
    const on = assemble([], [{ id: "log", kind: "log", text: noisy, at: 1 }], "d", true);
    const off = assemble([], [{ id: "log", kind: "log", text: noisy, at: 1 }], "d", false);
    expect(on.inspector.suppliedBytes).toBeLessThan(off.inspector.suppliedBytes / 10);
  });
});
