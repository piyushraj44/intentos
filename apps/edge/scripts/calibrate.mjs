import { readFileSync, writeFileSync } from "node:fs";
import { classifyVector, loadAnchors } from "../src/shared/classify.ts";

const path = new URL("../src/shared/anchors.v1.json", import.meta.url);
const file = JSON.parse(readFileSync(path, "utf8"));
const anchors = loadAnchors(file);

function score(t) {
  let correct = 0, wrong = 0, abstain = 0;
  for (const e of anchors.entries) {
    const c = classifyVector(e.vector, anchors, t, (x) => x === e);
    const ok = e.role === "positive" ? (e.category === "unrelated" ? c.status === "no_issue" : c.category === e.category) : c.status !== "matched";
    if (c.status === "abstain" && e.role === "positive") abstain++;
    else if (ok) correct++;
    else wrong++;
  }
  return { correct, wrong, abstain, objective: correct - 2 * wrong };
}

let best = null;
for (let b = 30; b <= 70; b += 2)
  for (let m = 0; m <= 10; m++)
    for (let g = -5; g <= 5; g++) {
      const t = { minBest: b / 100, minMargin: m / 100, contrastGap: g / 100 };
      const s = score(t);
      if (!best || s.objective > best.s.objective) best = { t, s };
    }
file.thresholds = best.t;
file.calibration = `Leave-one-out grid search over the ${anchors.entries.length} seed entries only (held-out eval set not used). Objective: correct minus 2 x wrong. Result on seeds: ${best.s.correct} correct, ${best.s.wrong} wrong, ${best.s.abstain} abstained.`;
writeFileSync(path, JSON.stringify(file, null, 1) + "\n");
console.log(JSON.stringify(best));
