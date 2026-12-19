import { browserGate } from "./browser";
import type { Fixture } from "./fixtures";
import { allPass, failures, sha256, staticGates, type GateResult } from "./gates";
import type { CallRecord, Chat, Message } from "./ollama";
import { assembleSpec, wireJsonSchema, type Assembled, type HarnessFields } from "./schema";
import type { SiteSpec } from "@intentos/contracts";

export const REPAIR_ALLOWANCE = 1;
export const BUILD_NUM_PREDICT = 1800;

export const BUILDER_RULES = [
  "You write the JSON description of one website for a fixed renderer. Output only the JSON object that matches the schema.",
  "Copy every name, title, date, time, place, price and section name exactly as the user wrote it. Do not invent facts: use null for unknown optional fields.",
  "Ids are lowercase slugs (a-z, 0-9, hyphens). Colours are #rrggbb. Honour every exclusion in all six palette colours.",
  "Keep ink readable on bg and surface, and accentInk readable on accent. Set sample to false when the user supplied the content.",
  "When an existing project is given, return the whole project with only the requested change applied.",
].join("\n");

export function harnessFor(fx: Fixture): HarnessFields {
  return fx.initial ? { id: fx.initial.id, revision: fx.initial.revision + 1, domain: fx.domain, locked: [...fx.initial.locked] } : { id: fx.id, revision: 0, domain: fx.domain, locked: [] };
}

export interface AttemptOutcome {
  n: number;
  call: CallRecord;
  gates: GateResult[];
  failures: string[];
  specSha256: string | null;
  htmlSha256: string | null;
  outputSha256: string;
  output: string;
  browserMs: number | null;
}

export interface BuildOutcome {
  attempts: AttemptOutcome[];
  passed: boolean;
  spec: SiteSpec | null;
  html: string | null;
  screenshot: Buffer | null;
  chromeVersion: string | null;
}

export interface RepairInput {
  previousOutput: string;
  failures: string[];
  firstMessages: Message[];
}

export async function build(opts: {
  fx: Fixture;
  chat: Chat;
  harness: HarnessFields;
  first: Message[];
  repair: (r: RepairInput) => Message[];
  onCall: (c: CallRecord) => void;
}): Promise<BuildOutcome> {
  const format = wireJsonSchema(opts.fx.domain);
  const attempts: AttemptOutcome[] = [];
  let messages = opts.first;
  let last: { spec: SiteSpec | null; html: string | null; screenshot: Buffer | null; chrome: string | null } = { spec: null, html: null, screenshot: null, chrome: null };
  for (let n = 1; n <= 1 + REPAIR_ALLOWANCE; n++) {
    const out = await opts.chat({ purpose: n === 1 ? "build" : "build-repair", attempt: n, messages, format, numPredict: BUILD_NUM_PREDICT });
    opts.onCall(out.record);
    const a = out.record.ok ? assembleSpec(out.content, opts.harness) : ({ ok: false, issues: [`model call failed: ${out.record.error}`], raw: null } satisfies Assembled);
    const truncated = out.record.done_reason === "length";
    const st = staticGates(a, opts.fx);
    if (truncated && !a.ok) st.gates[0]!.detail.unshift("output stopped at the token cap before the JSON was complete");
    const gates = [...st.gates];
    let browserMs: number | null = null;
    if (st.html) {
      const plan = a.ok ? opts.fx.plan(a.spec) : { error: "no spec" };
      const b = await browserGate(st.html, "error" in plan ? null : plan.browser);
      browserMs = b.wallMs;
      gates.push(b.gate);
      last = { spec: a.ok ? a.spec : null, html: st.html, screenshot: b.screenshot, chrome: b.chromeVersion };
    } else {
      gates.push({ id: "browser", pass: false, detail: ["not run: nothing rendered"] });
      last = { spec: a.ok ? a.spec : null, html: null, screenshot: null, chrome: last.chrome };
    }
    const fails = failures(gates);
    attempts.push({ n, call: out.record, gates, failures: fails, specSha256: a.ok ? sha256(JSON.stringify(a.spec)) : null, htmlSha256: st.htmlSha256, outputSha256: sha256(out.content), output: out.content, browserMs });
    if (allPass(gates)) return { attempts, passed: true, spec: last.spec, html: last.html, screenshot: last.screenshot, chromeVersion: last.chrome };
    if (n <= REPAIR_ALLOWANCE) messages = opts.repair({ previousOutput: out.content, failures: fails, firstMessages: opts.first });
  }
  return { attempts, passed: false, spec: last.spec, html: last.html, screenshot: last.screenshot, chromeVersion: last.chrome };
}

export function genericRepairText(fails: string[]): string {
  return `The site failed these checks:\n${fails.map((f) => `- ${f}`).join("\n")}\nReturn the complete corrected JSON.`;
}
