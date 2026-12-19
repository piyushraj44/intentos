import { buildContext, PolicyRun, REGRESSION_POLICY, type IntentBroker } from "@intentos/broker";
import type { SiteSpec } from "@intentos/contracts";
import { interpret } from "../../studio/src/intent/pipeline";
import { resolveCorrection } from "../../studio/src/shared/corrections";
import type { IntentosFlags } from "./ablation";
import { build, BUILDER_RULES, genericRepairText, harnessFor, type BuildOutcome, type RepairInput } from "./builder";
import type { Fixture } from "./fixtures";
import { sha256 } from "./gates";
import { chatClientAdapter, type CallRecord, type Chat, type Message } from "./ollama";

export const CONTEXT_BUDGET_TOKENS = 2400;
export const SKILL_BUDGET_TOKENS = 1200;

export interface ToolCall {
  tool: string;
  wallMs: number;
  status: "clean" | "findings" | "failed" | "skipped";
  total: number | null;
  top: { rule: string; name: string; line: number }[];
  error: string | null;
}

export interface Planning {
  briefOrigin: string | null;
  briefNotes: string[];
  correction: string | null;
  tags: string[];
  skills: { mandatory: string[]; optional: string[]; estimatedTokens: number };
  context: { rawBytes: number; suppliedBytes: number; estimatedTokens: number; masked: boolean; handles: number }[];
  policy: { active: boolean; exercised: boolean; complete: boolean | null; missing: string[]; evidence: { stepId: string; kind: string; ref: string }[] };
}

export interface ArmOutcome {
  build: BuildOutcome;
  calls: CallRecord[];
  tools: ToolCall[];
  planning: Planning | null;
  phaseMs: Record<string, number>;
}

function factsBlock(fx: Fixture): string {
  return `Approved design facts:\n${fx.facts.map((f) => `- ${f}`).join("\n")}\n\nInteraction requirements:\n${fx.interactions.map((f) => `- ${f}`).join("\n")}`;
}

function snapshotJson(s: SiteSpec): string {
  const { schemaVersion: _v, id: _i, revision: _r, domain: _d, locked: _l, ...wire } = s;
  return JSON.stringify(wire);
}

export function baselineMessages(fx: Fixture): Message[] {
  const parts = [`Request:\n${fx.request}`, factsBlock(fx)];
  if (fx.initial) parts.push(`Existing project (JSON):\n${snapshotJson(fx.initial)}`);
  parts.push("Return the JSON for the site.");
  return [
    { role: "system", content: BUILDER_RULES },
    { role: "user", content: parts.join("\n\n") },
  ];
}

export function baselineRepair(r: RepairInput): Message[] {
  return [...r.firstMessages, { role: "assistant", content: r.previousOutput }, { role: "user", content: genericRepairText(r.failures) }];
}

export async function runBaseline(fx: Fixture, chat: Chat): Promise<ArmOutcome> {
  const calls: CallRecord[] = [];
  const t0 = performance.now();
  const b = await build({ fx, chat, harness: harnessFor(fx), first: baselineMessages(fx), repair: baselineRepair, onCall: (c) => calls.push(c) });
  return { build: b, calls, tools: [], planning: null, phaseMs: { build: Math.round(performance.now() - t0) } };
}

export function tagsFor(fx: Fixture, avoid: string[], constraints: string[]): string[] {
  const words = fx.request.toLowerCase().match(/[a-z]+/g) ?? [];
  const tags = new Set<string>([...words, fx.domain]);
  if (avoid.length) tags.add("exclusions");
  if (constraints.some((c) => /phone/i.test(c))) tags.add("mobile");
  if (fx.initial) tags.add("tokens");
  return [...tags].sort();
}

interface Section {
  id: string;
  text: string;
}
interface Obs {
  id: string;
  kind: "error" | "success" | "log";
  text: string;
  at: number;
}

export function assemble(stable: Section[], observations: Obs[], userDelta: string, masking: boolean) {
  if (masking) {
    const c = buildContext({ stable, observations, userDelta, budgetTokens: CONTEXT_BUDGET_TOKENS });
    return { text: c.text, inspector: { rawBytes: c.inspector.rawBytes, suppliedBytes: c.inspector.suppliedBytes, estimatedTokens: c.inspector.estimatedTokens.value, masked: true, handles: c.inspector.handles.length } };
  }
  const parts = [...stable.map((s) => `## ${s.id}\n${s.text}`), ...observations.map((o) => `### ${o.id} (${o.kind})\n${o.text}`), `## user change\n${userDelta}`];
  const text = parts.join("\n\n");
  const bytes = new TextEncoder().encode(text).byteLength;
  return { text, inspector: { rawBytes: bytes, suppliedBytes: bytes, estimatedTokens: Math.ceil(bytes / 4), masked: false, handles: 0 } };
}

export async function runIntentos(fx: Fixture, chat: Chat, broker: IntentBroker, flags: IntentosFlags): Promise<ArmOutcome> {
  const calls: CallRecord[] = [];
  const phaseMs: Record<string, number> = {};
  const tools: ToolCall[] = [];
  let t = performance.now();
  const lap = (k: string) => {
    const now = performance.now();
    phaseMs[k] = Math.round(now - t);
    t = now;
  };

  let briefDelta: string;
  let briefOrigin: string | null = null;
  let briefNotes: string[] = [];
  let correction: string | null = null;
  let avoid: string[] = [];
  let constraints: string[] = [];
  if (fx.initial) {
    const r = resolveCorrection(fx.request, fx.initial, []);
    correction = r.kind === "apply" ? `${r.label}: ${r.ops.map((o) => `${o.path} = ${JSON.stringify(o.value)}`).join(", ")}` : r.kind === "choose" ? `ambiguous: ${r.question}` : `no control matched: ${r.message}`;
    briefDelta = `Original request: ${fx.request}\nPlanned edit (from the correction controls, no model): ${correction}\nLocked paths: ${fx.initial.locked.join(", ")}`;
  } else {
    const client = chatClientAdapter(chat, (c) => calls.push(c), "brief");
    const r = await interpret(fx.request, { id: "bench", revision: 0, client, model: "qwen3.5:4b", digest: null, signal: AbortSignal.timeout(120_000) });
    briefOrigin = r.brief.origin;
    briefNotes = r.notes;
    avoid = r.brief.avoid.map((a) => a.text);
    constraints = r.brief.constraints.map((c) => c.text);
    briefDelta = `Original request: ${fx.request}\nCompiled brief: ${JSON.stringify({
      title: r.brief.title,
      audience: r.brief.audience,
      goal: r.brief.goal,
      mustHave: r.brief.mustHave.map((m) => m.text),
      avoid,
      style: constraints,
      acceptance: r.brief.acceptance,
    })}`;
  }
  lap("brief");

  const tags = tagsFor(fx, avoid, constraints);
  const sel = broker.selectSkills({ domain: fx.domain, tags, budgetTokens: SKILL_BUDGET_TOKENS });
  const chosen = [...sel.mandatory.map((m) => m.id), ...sel.optional.map((o) => o.id)];
  const bodies: Section[] = [];
  for (const id of chosen) {
    const body = await broker.skills.body(id);
    if (body) bodies.push({ id: `skill ${id}`, text: body.trim() });
  }
  lap("skills");

  const stable: Section[] = [{ id: "facts", text: factsBlock(fx) }, ...bodies];
  if (fx.initial) stable.push({ id: "existing project (JSON)", text: snapshotJson(fx.initial) });
  const baseObs: Obs[] = [
    { id: "skill-selection", kind: "log", text: [...sel.mandatory.map((m) => m.reason), ...sel.optional.map((o) => o.reason)].join("\n"), at: 1 },
    ...(briefNotes.length ? [{ id: "brief-notes", kind: "log" as const, text: briefNotes.join("\n"), at: 2 }] : []),
  ];
  const ctxLog: Planning["context"] = [];
  const first = assemble(stable, baseObs, briefDelta, flags.masking);
  ctxLog.push(first.inspector);
  lap("context");

  const policy = flags.policies ? new PolicyRun(REGRESSION_POLICY) : null;
  const repair = (r: RepairInput): Message[] => {
    const obs: Obs[] = [...baseObs, { id: "previous-output", kind: "log", text: r.previousOutput, at: 3 }, { id: "failed-checks", kind: "error", text: r.failures.join("\n"), at: 4 }];
    let delta: string;
    if (policy) {
      policy.record("reproduce", "repro", `attempt 1 failed ${r.failures.length} check(s)`);
      policy.record("failing-check", "failing-check", sha256(r.failures.join("\n")));
      const steps = REGRESSION_POLICY.steps.filter((s) => ["smallest-patch", "rerun"].includes(s.id)).map((s) => s.text);
      delta = `${briefDelta}\n\nRepair procedure:\n- The failed checks below were reproduced on the rendered site.\n${steps.map((s) => `- ${s}`).join("\n")}\n\n${genericRepairText(r.failures)}`;
    } else delta = `${briefDelta}\n\n${genericRepairText(r.failures)}`;
    const c = assemble(stable, obs, delta, flags.masking);
    ctxLog.push(c.inspector);
    return [
      { role: "system", content: BUILDER_RULES },
      { role: "user", content: c.text },
    ];
  };
  const b = await build({
    fx,
    chat,
    harness: harnessFor(fx),
    first: [
      { role: "system", content: BUILDER_RULES },
      { role: "user", content: first.text },
    ],
    repair,
    onCall: (c) => calls.push(c),
  });
  lap("build");

  if (policy && b.attempts.length > 1) {
    const last = b.attempts.at(-1)!;
    policy.record("smallest-patch", "patch", last.outputSha256);
    if (last.failures.length === 0) {
      policy.record("rerun", "rerun-pass", "all five gates rerun on attempt 2");
      policy.record("rerun", "adjacent-pass", "content, action and browser gates rerun on attempt 2");
      policy.record("before-after", "before-after", `${b.attempts[0]!.failures.length} failing -> 0 failing`);
    }
  }

  if (flags.detector && b.html) {
    const d0 = performance.now();
    try {
      const page = await broker.importArtifact(new TextEncoder().encode(b.html), { mediaType: "text/html", source: "bench artifact", license: "user-owned", attribution: null });
      const res = await broker.run(
        [{ id: "slop", operation: "design.detect_slop", outputMime: "application/json", constraints: {}, inputArtifactIds: [page.id], acceptableSubstitutions: [], locality: "local_only", licenseRequirement: "personal_use_ok", budgetInr: 0, dependsOn: [] }],
        { signal: AbortSignal.timeout(60_000), consented: [], onEvent: () => undefined },
      );
      const art = res.artifacts.find((a) => a.mediaType === "application/json");
      const bytes = art ? await broker.artifactBytes(art.id) : null;
      if (!bytes) {
        const rc = res.receipts[0];
        tools.push({ tool: "impeccable detect", wallMs: Math.round(performance.now() - d0), status: "failed", total: null, top: [], error: (rc?.limitations.join("; ") || rc?.outcome || "no report").slice(0, 200) });
      } else {
        const rep = JSON.parse(new TextDecoder().decode(bytes)) as { status: "clean" | "findings"; total: number; top: { rule: string; name: string; line: number }[] };
        tools.push({ tool: "impeccable detect", wallMs: Math.round(performance.now() - d0), status: rep.status, total: rep.total, top: rep.top.map((f) => ({ rule: f.rule, name: f.name, line: f.line })), error: null });
      }
    } catch (e) {
      tools.push({ tool: "impeccable detect", wallMs: Math.round(performance.now() - d0), status: "failed", total: null, top: [], error: (e as Error).message.slice(0, 200) });
    }
  }
  lap("detector");

  const pr = policy?.result();
  return {
    build: b,
    calls,
    tools,
    planning: {
      briefOrigin,
      briefNotes,
      correction,
      tags,
      skills: { mandatory: sel.mandatory.map((m) => m.id), optional: sel.optional.map((o) => o.id), estimatedTokens: sel.estimatedTokens },
      context: ctxLog,
      policy: { active: !!policy, exercised: !!policy && b.attempts.length > 1, complete: pr && b.attempts.length > 1 ? pr.complete : null, missing: pr?.missing ?? [], evidence: (pr?.evidence ?? []).map((e) => ({ stepId: e.stepId, kind: e.kind, ref: e.ref })) },
    },
    phaseMs,
  };
}
