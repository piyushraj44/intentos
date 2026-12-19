import {
  LAYOUTS,
  applyPatch,
  canonicalJson,
  diffPaths,
  goalMet,
  replay,
  targetIds,
  type Action,
  type Goal,
  type Patch,
  type PatchOp,
  type SiteSpec,
} from "@intentos/contracts";
import type { Candidate, EvidenceCategory, SimulatedEvidence } from "./api.ts";
import { CATEGORY_LABEL, type IssueCategory } from "./taxonomy.ts";

type Kind = "action" | "row" | "card" | "filter" | "section" | "heading" | "nav" | "page";

interface Edit {
  key: string;
  addresses: { category: IssueCategory; strength: "full" | "partial" }[];
  affects: Kind[];
  build: (spec: SiteSpec) => { ops: PatchOp[]; title: string; cost: number } | { already: string };
}

const CONTROL: Kind[] = ["action", "row", "card"];
const ANY: Kind[] = ["action", "row", "card", "filter", "section", "heading", "nav", "page"];

export const EDITS: Edit[] = [
  {
    key: "show-label",
    addresses: [
      { category: "unclear_label", strength: "full" },
      { category: "small_target", strength: "partial" },
    ],
    affects: CONTROL,
    build: (s) =>
      s.primaryAction.showLabel
        ? { already: `The save control already shows the word "${s.primaryAction.label}".` }
        : { ops: [{ path: "primaryAction.showLabel", value: true }], title: `Show the word "${s.primaryAction.label}" next to the icon`, cost: 1 },
  },
  {
    key: "bigger-target",
    addresses: [
      { category: "small_target", strength: "full" },
      { category: "unclear_label", strength: "partial" },
    ],
    affects: CONTROL,
    build: (s) =>
      s.primaryAction.minTargetPx >= 44
        ? { already: `The save control is already ${s.primaryAction.minTargetPx} px.` }
        : { ops: [{ path: "primaryAction.minTargetPx", value: 44 }], title: `Make the save control 44 px instead of ${s.primaryAction.minTargetPx} px`, cost: 1 + (44 - s.primaryAction.minTargetPx) / 32 },
  },
  {
    key: "row-end",
    addresses: [
      { category: "unclear_label", strength: "partial" },
      { category: "confusing_order", strength: "partial" },
    ],
    affects: CONTROL,
    build: (s) =>
      s.primaryAction.placement === "row-end"
        ? { already: "The save control is already at the end of each row." }
        : { ops: [{ path: "primaryAction.placement", value: "row-end" }], title: "Move the save control to the end of each match row", cost: 2 },
  },
  {
    key: "bookmark-icon",
    addresses: [{ category: "unclear_label", strength: "partial" }],
    affects: CONTROL,
    build: (s) =>
      s.primaryAction.icon === "bookmark"
        ? { already: "The save control already uses a bookmark icon." }
        : { ops: [{ path: "primaryAction.icon", value: "bookmark" }], title: `Use a bookmark icon instead of a ${s.primaryAction.icon}`, cost: 1 },
  },
  {
    key: "inline-feedback",
    addresses: [{ category: "missing_feedback", strength: "full" }],
    affects: CONTROL,
    build: (s) =>
      s.primaryAction.feedback !== "none"
        ? { already: `The page already confirms saves (${s.primaryAction.feedback}).` }
        : { ops: [{ path: "primaryAction.feedback", value: "inline" }], title: 'Show "Saved" right next to the control after a tap', cost: 1 },
  },
  {
    key: "toast-feedback",
    addresses: [{ category: "missing_feedback", strength: "full" }],
    affects: CONTROL,
    build: (s) =>
      s.primaryAction.feedback === "toast"
        ? { already: "The page already shows a pop-up confirmation." }
        : { ops: [{ path: "primaryAction.feedback", value: "toast" }], title: "Show a short pop-up message after a save", cost: 1.5 },
  },
  {
    key: "high-contrast",
    addresses: [{ category: "poor_contrast", strength: "full" }],
    affects: ANY,
    build: (s) =>
      s.tokens.contrast === "high"
        ? { already: "High contrast is already on." }
        : { ops: [{ path: "tokens.contrast", value: "high" }], title: "Switch the page to high contrast", cost: 1.5 },
  },
  {
    key: "no-motion",
    addresses: [{ category: "too_much_motion", strength: "full" }],
    affects: ANY,
    build: (s) =>
      s.tokens.motion === "none"
        ? { already: "Motion is already off." }
        : { ops: [{ path: "tokens.motion", value: "none" }], title: "Turn off page animation", cost: s.tokens.motion === "lively" ? 1.5 : 1 },
  },
  {
    key: "alt-layout",
    addresses: [{ category: "confusing_order", strength: "partial" }],
    affects: ANY,
    build: (s) => {
      const options = LAYOUTS[s.domain] as readonly string[];
      const next = options.find((l) => l !== s.layout);
      return next ? { ops: [{ path: "layout", value: next }], title: `Switch the page layout from ${s.layout} to ${next}`, cost: 4 } : { already: "No other layout is available." };
    },
  },
];

export function canonicalPath(goal: Goal): Action[] {
  switch (goal.kind) {
    case "saved":
      return [{ type: "save", targetId: goal.targetId }];
    case "shortlisted":
      return [{ type: "shortlist_add", targetId: goal.targetId }];
    case "filtered":
      return [{ type: "filter_set", targetId: goal.filterId }];
    case "rsvp":
      return [{ type: "rsvp", targetId: null }];
  }
}

export function simulate(oldSpec: SiteSpec, newSpec: SiteSpec, goal: Goal, recorded: { actions: Action[]; success: boolean }[], opPaths: string[]): SimulatedEvidence {
  const paths = recorded.length ? recorded : [{ actions: canonicalPath(goal), success: true }];
  const notes: string[] = [];
  let successOk = true;
  let unrelatedOk = true;
  for (const p of paths) {
    const a = replay(oldSpec, p.actions);
    const b = replay(newSpec, p.actions);
    if (canonicalJson(a.state) !== canonicalJson(b.state) || a.rejected !== b.rejected) unrelatedOk = false;
    if (p.success && !goalMet(goal, b.state)) successOk = false;
  }
  const changedPaths = diffPaths(oldSpec, newSpec);
  const stray = changedPaths.filter((p) => !opPaths.includes(p));
  if (stray.length) {
    unrelatedOk = false;
    notes.push(`Unexpected change to ${stray.join(", ")}.`);
  }
  const contentUnchanged =
    canonicalJson(oldSpec.content) === canonicalJson(newSpec.content) &&
    oldSpec.title === newSpec.title &&
    oldSpec.tagline === newSpec.tagline &&
    canonicalJson(targetIds(oldSpec)) === canonicalJson(targetIds(newSpec));
  if (!recorded.length) notes.push("No recorded success yet, so the expected action for the goal was replayed instead of a real session.");
  return {
    label: "mechanical compatibility only",
    pathsReplayed: paths.length,
    pathSource: recorded.length ? "recorded" : "canonical",
    successPathStillWorks: successOk,
    unrelatedStateUnchanged: unrelatedOk,
    contentUnchanged,
    changedPaths,
    notes,
  };
}

export interface SearchInput {
  spec: SiteSpec;
  digest: string;
  goal: Goal;
  categories: EvidenceCategory[];
  primary: IssueCategory | null;
  pointedKinds: Kind[];
  recorded: { actions: Action[]; success: boolean }[];
}

const strengthOf = (addr: Candidate["addresses"], c: IssueCategory) => addr.find((a) => a.category === c)?.strength ?? null;

async function evaluate(input: SearchInput, edits: Edit[], built: { ops: PatchOp[]; title: string; cost: number }[]): Promise<Candidate> {
  const { spec, digest, goal } = input;
  const key = edits.map((e) => e.key).join("-");
  const ops = built.flatMap((b) => b.ops);
  const addresses: Candidate["addresses"] = [];
  for (const e of edits)
    for (const a of e.addresses) {
      const cur = addresses.find((x) => x.category === a.category);
      if (!cur) addresses.push({ ...a });
      else if (a.strength === "full") cur.strength = "full";
    }
  const patch: Patch = {
    id: `p${spec.revision}-${key}`.slice(0, 64),
    baseRevision: spec.revision,
    baseDigest: digest,
    ops,
    rationale: built.map((b) => b.title).join("; ").slice(0, 400),
  };
  const base: Candidate = { id: patch.id, title: built.map((b) => b.title).join(" and "), ops, addresses, cost: built.reduce((s, b) => s + b.cost, 0), status: "rejected", reason: "", patch, simulated: null };
  const locked = ops.find((op) => spec.locked.some((l) => op.path === l || op.path.startsWith(`${l}.`)));
  if (locked) return { ...base, patch: null, reason: `You locked ${locked.path}, so it is never changed.` };
  const applied = await applyPatch(spec, patch);
  if (!applied.ok) return { ...base, patch: null, reason: `Cannot apply: ${applied.reason}.` };
  const sim = simulate(spec, applied.spec, goal, input.recorded, ops.map((o) => o.path));
  base.simulated = sim;
  if (!sim.contentUnchanged) return { ...base, reason: "Would change your content, so it is not allowed." };
  if (!sim.successPathStillWorks) return { ...base, reason: "The recorded way of reaching the goal would stop working." };
  if (!sim.unrelatedStateUnchanged) return { ...base, reason: "Replay showed a change to something unrelated." };
  const affects = new Set(edits.flatMap((e) => e.affects));
  if (input.pointedKinds.length && !input.pointedKinds.some((k) => affects.has(k)))
    return { ...base, reason: `Testers pointed at ${[...new Set(input.pointedKinds)].join(", ")}, which this edit does not change.` };
  return base;
}

export async function searchPatches(input: SearchInput): Promise<{ candidates: Candidate[]; combosConsidered: number }> {
  const { spec, primary } = input;
  if (!primary) return { candidates: [], combosConsidered: 0 };
  const diagnosed = new Set(input.categories.map((c) => c.category));
  const relevant = EDITS.filter((e) => e.addresses.some((a) => diagnosed.has(a.category)));
  const singles: { edit: Edit; built: { ops: PatchOp[]; title: string; cost: number }; cand: Candidate }[] = [];
  const out: Candidate[] = [];
  for (const edit of relevant) {
    const b = edit.build(spec);
    if ("already" in b) {
      out.push({ id: `p${spec.revision}-${edit.key}`, title: edit.key, ops: [], addresses: edit.addresses, cost: 0, status: "rejected", reason: `Not needed: ${b.already}`, patch: null, simulated: null });
      continue;
    }
    singles.push({ edit, built: b, cand: await evaluate(input, [edit], [b]) });
  }
  const viable = singles.filter((s) => !s.cand.reason);
  const full = viable.filter((s) => strengthOf(s.cand.addresses, primary) === "full");
  const otherCovered = (c: Candidate) => c.addresses.filter((a) => a.category !== primary && diagnosed.has(a.category)).length;
  full.sort((a, b) => a.cand.cost - b.cand.cost || otherCovered(b.cand) - otherCovered(a.cand) || a.cand.id.localeCompare(b.cand.id));
  let chosen: Candidate | null = full[0]?.cand ?? null;
  let combosConsidered = 0;
  const combos: Candidate[] = [];
  if (!chosen) {
    const partial = viable.filter((s) => strengthOf(s.cand.addresses, primary));
    for (let i = 0; i < partial.length; i++)
      for (let j = i + 1; j < partial.length; j++) {
        const x = partial[i]!, y = partial[j]!;
        if (x.built.ops.some((o) => y.built.ops.some((p) => p.path === o.path))) continue;
        combosConsidered++;
        const c = await evaluate(input, [x.edit, y.edit], [x.built, y.built]);
        if (!c.reason) combos.push(c);
      }
    combos.sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
    chosen = combos[0] ?? null;
  }
  const primaryLabel = CATEGORY_LABEL[primary].toLowerCase();
  for (const s of singles) {
    const c = s.cand;
    if (chosen && c.id === chosen.id) continue;
    if (!c.reason) {
      const st = strengthOf(c.addresses, primary);
      if (!st) c.reason = `Targets ${c.addresses.map((a) => CATEGORY_LABEL[a.category].toLowerCase()).join(" or ")}, but the main evidence is "${primaryLabel}".`;
      else if (st === "partial") c.reason = `Only partly addresses "${primaryLabel}".`;
      else c.reason = `Also addresses "${primaryLabel}", but it is a bigger change (${c.cost.toFixed(1)} vs ${chosen!.cost.toFixed(1)}).`;
    }
    out.push(c);
  }
  for (const c of combos) if (!chosen || c.id !== chosen.id) out.push({ ...c, reason: "A smaller combination covers the same evidence." });
  if (chosen) out.unshift({ ...chosen, status: "chosen", reason: `Smallest change that fully addresses "${primaryLabel}" and passes replay.` });
  return { candidates: out, combosConsidered };
}

export function componentKind(componentId: string): Kind {
  const k = componentId.split(":")[0] as Kind;
  return ANY.includes(k) ? k : "page";
}
