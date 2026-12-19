import { writeFileSync } from "node:fs";
import { createServer } from "vite";

const server = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
try {
  const r = await server.ssrLoadModule("@intentos/renderer");
  const c = await server.ssrLoadModule("@intentos/contracts");
  const specs = [c.SAMPLE_TOURNAMENT, { ...c.SAMPLE_TOURNAMENT, revision: 3, primaryAction: { ...c.SAMPLE_TOURNAMENT.primaryAction, showLabel: true } }];
  const hashes = new Set();
  for (const [i, spec] of specs.entries()) {
    const html = r.renderSiteHTML(spec, { mode: "playtest", nonce: `nonce${i}abcdef`, goal: c.SAMPLE_GOAL, assets: { courtSvg: null } });
    for (const m of html.matchAll(/<script(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)) hashes.add(r.cspHash(m[1]));
  }
  const declared = r.runtimeScriptHash();
  if (hashes.size !== 1 || !hashes.has(declared)) throw new Error(`renderer inline scripts are not stable: ${[...hashes].join(" ")} vs ${declared}`);
  writeFileSync(new URL("../src/worker/csp.generated.ts", import.meta.url), `export const RUNTIME_SCRIPT_HASH = ${JSON.stringify(declared)};\n`);
  console.log("runtime script hash", declared);
} finally {
  await server.close();
}
