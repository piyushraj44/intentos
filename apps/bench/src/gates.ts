import { createHash } from "node:crypto";
import { INITIAL_STATE, canonicalJson, goalMet, reduce, type SiteSpec, type SiteState } from "@intentos/contracts";
import { renderSiteHTML } from "@intentos/renderer";
import type { Fixture, HueFamily } from "./fixtures";
import type { Assembled } from "./schema";

export const GATE_IDS = ["validates", "renders", "content", "action", "browser"] as const;
export type GateId = (typeof GATE_IDS)[number];

export interface GateResult {
  id: GateId;
  pass: boolean;
  detail: string[];
}

const HUES: Record<HueFamily, [number, number]> = {
  orange: [15, 45],
  blue: [195, 255],
  purple: [255, 300],
  pink: [300, 345],
};

export function hsl(hex: string): { h: number; s: number; l: number } {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return { h, s, l };
}

export function inHue(hex: string, family: HueFamily): boolean {
  const { h, s, l } = hsl(hex);
  if (s < 0.15 || l < 0.08 || l > 0.95) return false;
  const [from, to] = HUES[family];
  return h >= from && h < to;
}

function textOf(spec: SiteSpec): string {
  const parts: string[] = [spec.title, spec.tagline ?? ""];
  const c = spec.content;
  if (c.kind === "tournament") {
    parts.push(c.event.name, c.event.venue ?? "", c.event.dateText ?? "", c.event.organiser ?? "");
    for (const f of c.fixtures) parts.push(f.round, f.category, f.a, f.b, f.time ?? "", f.court ?? "");
  } else if (c.kind === "shop") {
    parts.push(c.shop.name, c.shop.blurb);
    for (const i of c.items) parts.push(i.name, i.blurb, ...i.tags);
    for (const f of c.filters) parts.push(f.label);
  } else {
    for (const s of c.sections) parts.push(s.heading, s.body ?? "", ...s.items);
  }
  return parts.join("\n");
}

function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

export function changedPaths(a: unknown, b: unknown, prefix = ""): string[] {
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return keys.flatMap((k) => changedPaths((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k));
  }
  return canonicalJson(a) === canonicalJson(b) ? [] : [prefix || "(root)"];
}

const IGNORED_FOR_PRESERVE = new Set(["revision"]);

export function contentGate(spec: SiteSpec, fx: Fixture): GateResult {
  const problems: string[] = [];
  const text = textOf(spec);
  for (const t of fx.expect.text) {
    const alts = Array.isArray(t) ? t : [t];
    if (!alts.some((x) => text.includes(x))) problems.push(`missing text "${alts.join('" or "')}"`);
  }
  const lower = text.toLowerCase();
  for (const t of fx.expect.textCaseInsensitive ?? []) if (!lower.includes(t.toLowerCase())) problems.push(`missing text "${t}" (any case)`);
  if (fx.expect.fixtures) {
    const list = spec.content.kind === "tournament" ? spec.content.fixtures : [];
    for (const e of fx.expect.fixtures) {
      const f = list.find((x) => (x.a.includes(e.a) && x.b.includes(e.b)) || (x.a.includes(e.b) && x.b.includes(e.a)));
      if (!f) problems.push(`missing fixture ${e.a} vs ${e.b}`);
      else {
        if (!(f.time ?? "").includes(e.time)) problems.push(`fixture ${e.a} vs ${e.b} has time "${f.time ?? ""}", expected "${e.time}"`);
        if (!(f.court ?? "").toLowerCase().includes(e.court.toLowerCase())) problems.push(`fixture ${e.a} vs ${e.b} has court "${f.court ?? ""}", expected "${e.court}"`);
      }
    }
  }
  if (fx.expect.prices) {
    const items = spec.content.kind === "shop" ? spec.content.items : [];
    for (const p of fx.expect.prices) {
      const it = items.find((i) => i.name.toLowerCase().includes(p.name.toLowerCase()));
      if (!it) problems.push(`missing item ${p.name}`);
      else if (it.price !== p.price) problems.push(`${p.name} priced ${it.price ?? "null"}, expected ${p.price}`);
    }
  }
  for (const fam of fx.expect.bannedHues)
    for (const [k, v] of Object.entries(spec.tokens.palette)) if (inHue(v, fam)) problems.push(`tokens.palette.${k} ${v} is ${fam}, which the user excluded`);
  if (fx.expect.preserve && fx.initial) {
    const p = fx.expect.preserve;
    const changed = changedPaths(fx.initial, spec).filter((x) => !IGNORED_FOR_PRESERVE.has(x));
    for (const c of changed) if (!p.allowedChanges.some((a) => c === a || c.startsWith(`${a}.`))) problems.push(`unrequested change at ${c}`);
    for (const l of fx.initial.locked) if (canonicalJson(getPath(fx.initial, l)) !== canonicalJson(getPath(spec, l))) problems.push(`locked path ${l} changed`);
    for (const d of p.mustDecrease) {
      const before = getPath(fx.initial, d);
      const after = getPath(spec, d);
      if (!(typeof before === "number" && typeof after === "number" && after < before)) problems.push(`${d} should be smaller than ${String(before)}, got ${String(after)}`);
    }
  }
  return { id: "content", pass: problems.length === 0, detail: problems };
}

export function actionGate(spec: SiteSpec, fx: Fixture): GateResult & { state: SiteState | null } {
  const plan = fx.plan(spec);
  if ("error" in plan) return { id: "action", pass: false, detail: [plan.error], state: null };
  let state = INITIAL_STATE;
  const problems: string[] = [];
  for (const a of plan.actions) {
    const r = reduce(spec, state, a);
    if (!r.ok) problems.push(`reducer rejected ${a.type}: ${r.reason}`);
    else state = r.state;
  }
  if (!goalMet(plan.goal, state)) problems.push(`goal not met: ${plan.goal.text}`);
  const extra = plan.extra?.(state, spec);
  if (extra) problems.push(extra);
  return { id: "action", pass: problems.length === 0, detail: problems, state };
}

export function render(spec: SiteSpec): { html: string; error: string | null } {
  try {
    const html = renderSiteHTML(spec, { mode: "export", nonce: null, goal: null, assets: { courtSvg: null } });
    if (html.includes('data-render="error"')) return { html, error: "renderer returned its error page" };
    if (!html.includes(`data-layout="${spec.layout}"`)) return { html, error: "rendered page is missing its layout marker" };
    return { html, error: null };
  } catch (e) {
    return { html: "", error: `renderer threw: ${(e as Error).message.slice(0, 200)}` };
  }
}

export interface StaticGates {
  gates: GateResult[];
  html: string | null;
  htmlSha256: string | null;
}

export function staticGates(a: Assembled, fx: Fixture): StaticGates {
  if (!a.ok) return { gates: [{ id: "validates", pass: false, detail: a.issues }], html: null, htmlSha256: null };
  const gates: GateResult[] = [{ id: "validates", pass: true, detail: [] }];
  const r = render(a.spec);
  gates.push({ id: "renders", pass: r.error === null, detail: r.error ? [r.error] : [] });
  gates.push(contentGate(a.spec, fx));
  const act = actionGate(a.spec, fx);
  gates.push({ id: act.id, pass: act.pass, detail: act.detail });
  return { gates, html: r.error ? null : r.html, htmlSha256: r.error ? null : sha256(r.html) };
}

export function sha256(text: string | Uint8Array): string {
  return createHash("sha256").update(text).digest("hex");
}

export function failures(gates: GateResult[]): string[] {
  return gates.filter((g) => !g.pass).flatMap((g) => (g.detail.length ? g.detail.map((d) => `${g.id}: ${d}`) : [`${g.id}: failed`]));
}

export function allPass(gates: GateResult[]): boolean {
  return GATE_IDS.every((id) => gates.some((g) => g.id === id && g.pass));
}
