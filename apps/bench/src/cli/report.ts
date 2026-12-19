import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderReport, type ReportInput } from "../report";

const here = path.dirname(fileURLToPath(import.meta.url));
const resultsDir = path.resolve(here, "../../results");
const i = process.argv.indexOf("--file");
const file = i >= 0 ? path.resolve(process.argv[i + 1]!) : (() => {
  const f = existsSync(resultsDir) ? readdirSync(resultsDir).filter((x) => /^bench-.*Z\.json$/.test(x)).sort().at(-1) : undefined;
  return f ? path.join(resultsDir, f) : null;
})();
if (!file) {
  console.error("No results file found. Run `npm run bench` first; nothing was written.");
  process.exit(1);
}
const doc = JSON.parse(readFileSync(file, "utf8")) as ReportInput["doc"];
const dir = path.dirname(file);
const shots: Record<string, string> = {};
for (const r of doc.records) {
  if (r.block !== "warm" || r.rep !== 1 || !r.screenshot) continue;
  const p = path.join(dir, r.screenshot);
  if (existsSync(p)) shots[r.screenshot] = `data:image/png;base64,${readFileSync(p).toString("base64")}`;
}
const html = renderReport({ fileName: path.basename(file), doc, shots });
const out = file.replace(/\.json$/, "-report.html");
writeFileSync(out, html);
console.log(`Wrote ${path.relative(process.cwd(), out)}`);
