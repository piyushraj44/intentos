import { readFileSync, writeFileSync } from "node:fs";

const [, , label, baseUrl = "http://localhost:8787"] = process.argv;
const engine = process.env.ENGINE ?? "local";
if (!label || (engine !== "local" && engine !== "cloud")) {
  console.error("usage: [ENGINE=local|cloud] node finetune/compare.mjs <label> [worker-url]");
  process.exit(2);
}

const HERE = new URL(".", import.meta.url).pathname;
const seeds = readFileSync(`${HERE}data/test_seeds.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

const words = (s) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
function overlap(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const w of A) if (B.has(w)) n++;
  return n / Math.min(A.size, B.size);
}
function quoteRecall(gold, pred) {
  if (!gold.length) return null;
  const hit = gold.filter((g) => pred.some((p) => overlap(g.quote, p.quote) >= 0.5)).length;
  return hit / gold.length;
}

const rows = [];
for (const s of seeds) {
  const t0 = Date.now();
  const res = await fetch(`${baseUrl}/api/refine`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: `eval-${label}`, transcript: s.transcript, answers: s.answers ?? [], engine }),
  });
  const ms = Date.now() - t0;
  const diag = JSON.parse(res.headers.get("x-intentos-diagnostics") ?? "{}");
  if (!res.ok) {
    rows.push({ family: s.family, ok: false, ms, error: `${res.status}` });
    console.error(`${s.family}: HTTP ${res.status}`);
    continue;
  }
  const r = await res.json();
  const g = s.output;
  const row = {
    family: s.family,
    ok: true,
    ms,
    source: (diag.sources ?? []).join(","),
    fellBack: r.engine.fellBack,
    cleanFirstTry: diag.attempts === 1 && !diag.fallback,
    fallback: Boolean(diag.fallback),
    droppedQuotes: diag.droppedQuotes ?? 0,
    lexiconHits: r.xqc.hits.length,
    lexiconPatched: /\n\nWorking style:\n/.test(r.prompt),
    questionAgrees: (g.question === null) === (r.question === null),
    saidRecall: quoteRecall(g.said, r.said),
    rawTokens: r.tokens.raw,
    promptTokens: r.tokens.refined,
    goldPromptWords: g.prompt.split(/\s+/).length,
    promptWords: r.prompt.split(/\s+/).length,
  };
  rows.push(row);
  console.error(`${s.family}: ${ms} ms, clean=${row.cleanFirstTry}, dropped=${row.droppedQuotes}, q=${row.questionAgrees}, recall=${row.saidRecall?.toFixed(2)}`);
}

const ok = rows.filter((r) => r.ok);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);
const recalls = ok.map((r) => r.saidRecall).filter((x) => x !== null);
const withLex = ok.filter((r) => r.lexiconHits > 0);
const summary = {
  label,
  engine,
  cases: rows.length,
  httpOk: ok.length,
  cleanFirstTryPct: pct(ok.filter((r) => r.cleanFirstTry).length, ok.length),
  fallbackPct: pct(ok.filter((r) => r.fallback).length, ok.length),
  engineFellBackPct: pct(ok.filter((r) => r.fellBack).length, ok.length),
  droppedQuotesTotal: ok.reduce((a, r) => a + r.droppedQuotes, 0),
  lexiconMissedPct: pct(withLex.filter((r) => r.lexiconPatched).length, withLex.length),
  questionAgreesPct: pct(ok.filter((r) => r.questionAgrees).length, ok.length),
  saidRecallMean: mean(recalls) === null ? null : Math.round(mean(recalls) * 1000) / 1000,
  tokenSavedPct: pct(ok.reduce((a, r) => a + r.rawTokens - r.promptTokens, 0), ok.reduce((a, r) => a + r.rawTokens, 0)),
  latencyMeanMs: Math.round(mean(ok.map((r) => r.ms)) ?? 0),
  sources: [...new Set(ok.map((r) => r.source))],
};
writeFileSync(`${HERE}results/${label}.json`, JSON.stringify({ summary, rows }, null, 2));
console.log(JSON.stringify(summary, null, 2));
