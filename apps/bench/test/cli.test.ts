import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");

describe("bench CLI without a model", () => {
  it("exits with code 2 and writes nothing when Ollama is unreachable", () => {
    const out = path.join(mkdtempSync(path.join(tmpdir(), "bench-cli-")), "results");
    const r = spawnSync(process.execPath, ["--import", "tsx", "src/cli/bench.ts"], { cwd: root, env: { ...process.env, BENCH_OLLAMA_BASE: "http://127.0.0.1:9", BENCH_RESULTS_DIR: out }, encoding: "utf8", timeout: 60_000 });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/BLOCKED/);
    expect(existsSync(out)).toBe(false);
  }, 60_000);
});
