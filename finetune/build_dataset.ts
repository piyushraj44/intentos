import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { detectLexicon } from "../worker/src/lexicon";
import { SYSTEM_PROMPT, userMessage } from "../worker/src/intent";
import { guardDraft } from "../worker/src/guards";
import type { ClarifyAnswer } from "../shared/contract";

interface Seed {
  family: string;
  transcript: string;
  answers?: ClarifyAnswer[];
  output: {
    goal: string;
    said: { text: string; quote: string }[];
    inferred: { text: string; quote: string }[];
    suggested: string[];
    unknowns: string[];
    question: { text: string; options: string[] } | null;
    prompt: string;
  };
}

const HERE = new URL(".", import.meta.url).pathname;
const SEEDS = join(HERE, "seeds");
const OUT = join(HERE, "data");
const VALID_SHARE = 0.1;

function readSeeds(file: string): Seed[] {
  return readFileSync(join(SEEDS, file), "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l, i) => {
      try {
        return JSON.parse(l) as Seed;
      } catch {
        throw new Error(`${file}:${i + 1} is not valid JSON`);
      }
    });
}

function problems(s: Seed): string[] {
  const p: string[] = [];
  const o = s.output;
  if (!s.family || !s.transcript || !o) return ["missing family, transcript or output"];
  const hasAnswers = (s.answers ?? []).length > 0;
  const guarded = guardDraft(o, s.transcript, hasAnswers);
  if (!guarded.ok) return [`guard rejected: ${guarded.reason}`];
  const kept = guarded.value.draft;
  if (kept.said.length !== o.said.length || kept.inferred.length !== o.inferred.length)
    p.push("a quote is not an exact substring of the transcript");
  if (o.question && o.question.options.length !== 3) p.push("question needs exactly 3 options");
  if (o.question && o.question.options.some((x) => x.split(/\s+/).length > 6)) p.push("option longer than 6 words");
  if (hasAnswers && o.question) p.push("question must be null when answers are given");
  const lex = detectLexicon(s.transcript);
  if (lex.hits.length > 0 && o.prompt.length < 40) p.push("prompt too short to state working-style instructions");
  return p;
}

function chat(s: Seed) {
  const lex = detectLexicon(s.transcript);
  return {
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userMessage(s.transcript, lex, s.answers ?? []) },
      { role: "assistant", content: JSON.stringify(s.output) },
    ],
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

const files = readdirSync(SEEDS).filter((f) => f.endsWith(".jsonl"));
const train: Seed[] = [];
const test: Seed[] = [];
let bad = 0;
for (const f of files) {
  for (const [i, s] of readSeeds(f).entries()) {
    const p = problems(s);
    if (p.length) {
      bad++;
      console.error(`REJECT ${f}:${i + 1} [${s.family}] ${p.join("; ")}`);
      continue;
    }
    (f.startsWith("test") ? test : train).push(s);
  }
}

const testFamilies = new Set(test.map((s) => s.family));
const leaked = train.filter((s) => testFamilies.has(s.family));
if (leaked.length) throw new Error(`families shared by train and test: ${[...new Set(leaked.map((s) => s.family))].join(", ")}`);

const families = [...new Set(train.map((s) => s.family))].sort();
const validFamilies = new Set(families.filter((f) => (hash(f) % 1000) / 1000 < VALID_SHARE));
const trainRows = train.filter((s) => !validFamilies.has(s.family));
const validRows = train.filter((s) => validFamilies.has(s.family));

mkdirSync(OUT, { recursive: true });
const write = (name: string, rows: Seed[]) => writeFileSync(join(OUT, name), rows.map((s) => JSON.stringify(chat(s))).join("\n") + "\n");
write("train.jsonl", trainRows);
write("valid.jsonl", validRows);
write("test.jsonl", test);
writeFileSync(join(OUT, "test_seeds.jsonl"), test.map((s) => JSON.stringify(s)).join("\n") + "\n");

console.log(JSON.stringify({ train: trainRows.length, valid: validRows.length, test: test.length, rejected: bad, trainFamilies: families.length - validFamilies.size, validFamilies: validFamilies.size, testFamilies: testFamilies.size }));
if (bad) process.exitCode = 1;
