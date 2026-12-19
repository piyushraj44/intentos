import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { classifyVector, encodeF32, decodeF32, l2normalise, loadAnchors, EMBED_MODEL } from "../src/shared/classify.ts";
import { keywordClassify } from "../src/shared/keyword.ts";

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const anchorFile = read("../src/shared/anchors.v1.json");
const anchors = loadAnchors(anchorFile);
const evalSet = read("../fixtures/eval-set.v1.json");
const demo = read("../fixtures/demo-notes.v1.json");
const cassettePath = new URL("../fixtures/recorded-embeddings.v1.json", import.meta.url);
const texts = [...evalSet.items.map((i) => i.text), ...demo.notes];

let cassette = existsSync(cassettePath) ? JSON.parse(readFileSync(cassettePath, "utf8")) : null;
const missing = texts.filter((t) => !cassette?.vectors?.[t]);
let usage = cassette?.usage ?? null;
if (missing.length) {
  const { openLiveAI } = await import("./live-ai.mjs");
  const ai = await openLiveAI();
  try {
    const vecs = await ai.embed(missing, "eval-and-demo-recording");
    cassette = cassette ?? { model: EMBED_MODEL, note: "Real Workers AI bge-m3 outputs recorded for deterministic fixture mode. Keys are the exact input text.", recordedAt: new Date().toISOString(), vectors: {} };
    missing.forEach((t, i) => (cassette.vectors[t] = encodeF32(vecs[i])));
    cassette.usage = usage = { calls: (usage?.calls ?? 0) + ai.totals.calls, inputTokens: (usage?.inputTokens ?? 0) + ai.totals.inputTokens, neurons: (usage?.neurons ?? 0) + ai.totals.neurons };
    writeFileSync(cassettePath, JSON.stringify(cassette, null, 1) + "\n");
  } finally {
    await ai.dispose();
  }
}

const correctFor = (item, status, category) => {
  if (status === "abstain") return "abstain";
  const got = status === "no_issue" ? "no_issue" : category;
  return got === item.expect || (item.acceptable ?? []).includes(got) ? "correct" : "wrong";
};
const rows = evalSet.items.map((item) => {
  const v = l2normalise(decodeF32(cassette.vectors[item.text]));
  const ai = classifyVector(v, anchors, anchors.thresholds);
  const kw = keywordClassify(item.text);
  return {
    ...item,
    ai: { status: ai.status, category: ai.category, reason: ai.reason, best: ai.best.category, bestScore: +ai.best.score.toFixed(3), runnerUp: ai.runnerUp.category, runnerScore: +ai.runnerUp.score.toFixed(3), contrast: ai.contrast ? +ai.contrast.score.toFixed(3) : null, outcome: correctFor(item, ai.status, ai.category) },
    kw: { status: kw.status, category: kw.category, outcome: correctFor(item, kw.status, kw.category) },
  };
});

const groups = [["en", "English"], ["bn", "Bengali"], ["hi-latn", "Hinglish (Latin script)"]];
const kinds = ["paraphrase", "multilingual", "negation", "ambiguous", "unrelated"];
const tally = (list, sys) => ({ n: list.length, correct: list.filter((r) => r[sys].outcome === "correct").length, wrong: list.filter((r) => r[sys].outcome === "wrong").length, abstain: list.filter((r) => r[sys].outcome === "abstain").length });
const line = (label, list) => {
  const a = tally(list, "ai"), k = tally(list, "kw");
  const asCat = (c) => (c === "unrelated" ? "no_issue" : c);
  const okCat = (r, c) => asCat(c) === r.expect || (r.acceptable ?? []).includes(asCat(c));
  const pair = list.filter((r) => r.ai.outcome === "abstain" && (okCat(r, r.ai.best) || okCat(r, r.ai.runnerUp))).length;
  const top1 = list.filter((r) => okCat(r, r.ai.best)).length;
  return `| ${label} | ${a.n} | ${a.correct} | ${a.wrong} | ${a.abstain} | ${pair} of ${a.abstain} | ${top1} of ${a.n} | ${k.correct} | ${k.wrong} | ${k.abstain} |`;
};
const head = "| Slice | n | bge-m3 correct | bge-m3 wrong | bge-m3 abstained | of those, answer in the two choices shown | bge-m3 top match if it never abstained | keyword correct | keyword wrong | keyword abstained |\n|---|---|---|---|---|---|---|---|---|---|";
const fmt = (r, sys) => (r[sys].status === "abstain" ? `abstain${r[sys].reason ? ` (${r[sys].reason})` : ""}` : r[sys].status === "no_issue" ? "no issue" : r[sys].category);
const counter = rows.filter((r) => r.ai.outcome === "wrong" || (r.ai.outcome === "abstain" && r.kw.outcome === "correct"));
const t = anchors.thresholds;
const md = `# Feedback classifier evaluation

Run: ${new Date().toISOString().slice(0, 10)}, \`node scripts/eval.mjs\`. Model ${EMBED_MODEL} through the Workers AI binding. Anchors: ${anchorFile.taxonomyVersion}, generated ${anchorFile.generatedAt}, ${anchors.entries.length} seed entries.
Thresholds (frozen before this run, from seeds only): best similarity at least ${t.minBest}, margin to runner-up at least ${t.minMargin}, nearest contrasting example at least ${t.contrastGap} below the best match. ${anchorFile.calibration}

Held-out set: \`fixtures/eval-set.v1.json\`, ${rows.length} comments written by the edge agent before any run, not taken from seeds and not participant feedback. "no_issue" items count as correct when the system says the note is not about a usability problem. Abstaining is reported separately; it is neither correct nor wrong. Some items list a second acceptable category.

When bge-m3 abstains, the host is asked a plain question offering its best and runner-up category. The column "answer in the two choices shown" counts abstentions where one of those two choices is right. The column "top match if it never abstained" shows what forcing an answer would score; it is not what the product does.

Embedding usage for this set (real binding telemetry): ${usage ? `${usage.calls} calls, ${usage.inputTokens} input tokens, ${usage.neurons.toFixed(4)} neurons` : "not recorded"}. Re-running this script replays the recorded vectors and makes no remote calls.

## By language

${head}
${groups.map(([g, label]) => line(label, rows.filter((r) => r.lang === g))).join("\n")}
${line("All", rows)}

## By kind

${head}
${kinds.map((k) => line(k, rows.filter((r) => r.kind === k))).join("\n")}

## Counterexamples

Every item where bge-m3 was wrong, or abstained where the keyword baseline was right.

| Text | Lang | Expected | bge-m3 | best / runner-up (cosine) | keyword |
|---|---|---|---|---|---|
${counter.map((r) => `| ${r.text.replace(/\|/g, "/")} | ${r.lang} | ${r.expect} | ${fmt(r, "ai")} | ${r.ai.best} ${r.ai.bestScore} / ${r.ai.runnerUp} ${r.ai.runnerScore} | ${fmt(r, "kw")} |`).join("\n")}

## All items

| Text | Lang | Kind | Expected | bge-m3 | keyword |
|---|---|---|---|---|---|
${rows.map((r) => `| ${r.text.replace(/\|/g, "/")} | ${r.lang} | ${r.kind} | ${r.expect} | ${fmt(r, "ai")} (${r.ai.outcome}) | ${fmt(r, "kw")} (${r.kw.outcome}) |`).join("\n")}

## Limits

- ${rows.length} items written by one author. This is a smoke-level comparison, not a benchmark. No statistical claim is made.
- Bengali and Hinglish items were written by the agent, not by native speakers recruited for the test.
- Cosine similarity is not probability. Thresholds were fitted on seeds with leave-one-out, so they may still be loose or strict for real notes.
- The fitted minimum similarity (${t.minBest}) sits at the lower edge of the search grid, so the out-of-domain rule almost never fires; nearly all abstentions come from the margin rule. bge-m3 cosines for short notes cluster between about 0.5 and 0.85, so unrelated notes are not separated by similarity alone.
- Negations are the clearest failure: "save button aaram se mil gaya" (found it easily) matched "could not tell what a control does".
- No live participant feedback is included here.
`;
writeFileSync(new URL("../docs/EVAL.md", import.meta.url), md);
writeFileSync(new URL("../fixtures/eval-results.v1.json", import.meta.url), JSON.stringify(rows, null, 1) + "\n");
console.log(md.split("## Counterexamples")[0]);
