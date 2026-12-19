import { describe, expect, it } from "vitest";
import type { SiteSpec } from "@intentos/contracts";
import { fixtureById } from "../src/fixtures";
import { actionGate, allPass, changedPaths, contentGate, failures, inHue, staticGates } from "../src/gates";
import { assembleSpec } from "../src/schema";

const tournament: SiteSpec = {
  schemaVersion: 1,
  id: "tournament",
  revision: 0,
  domain: "tournament",
  title: "Riverside Open",
  tagline: null,
  layout: "scoreboard",
  tokens: {
    palette: { bg: "#0d1117", surface: "#161b22", ink: "#f2f4f3", muted: "#9aa4ad", accent: "#f5c518", accentInk: "#0d1117" },
    typePair: "mono-scoreboard",
    typeScale: 1.3,
    baseSizePx: 16,
    density: 0.5,
    radiusPx: 6,
    motion: "subtle",
    imagery: "court",
    contrast: "standard",
  },
  primaryAction: { id: "save-match", label: "Save match", showLabel: true, icon: "star", placement: "row-end", minTargetPx: 44, feedback: "inline" },
  content: {
    kind: "tournament",
    event: { name: "Riverside Open", venue: "Lakeview Sports Hall", dateText: "Saturday 14 March", organiser: null },
    fixtures: [
      { id: "m1", round: "Round 1", category: "Singles", a: "Asha Rao", b: "Meera Iyer", time: "10:00", court: "Court 1" },
      { id: "m2", round: "Round 1", category: "Singles", a: "Dev Shah", b: "Kabir Nair", time: "10:30", court: "Court 2" },
      { id: "m3", round: "Round 1", category: "Singles", a: "Riya Sen", b: "Tara Bose", time: "11:00", court: "Court 1" },
    ],
    sample: false,
  },
  locked: [],
};

const clone = <T>(x: T): T => structuredClone(x);
const wire = (s: SiteSpec) => {
  const { schemaVersion: _a, id: _b, revision: _c, domain: _d, locked: _e, ...rest } = s;
  return JSON.stringify(rest);
};

describe("hue exclusion on tokens", () => {
  it("classifies literal colours", () => {
    expect(inHue("#7c3aed", "purple")).toBe(true);
    expect(inHue("#8b5cf6", "purple")).toBe(true);
    expect(inHue("#f5c518", "purple")).toBe(false);
    expect(inHue("#2563eb", "blue")).toBe(true);
    expect(inHue("#ea580c", "orange")).toBe(true);
    expect(inHue("#db2777", "pink")).toBe(true);
    expect(inHue("#808080", "purple")).toBe(false);
    expect(inHue("#0a0010", "purple")).toBe(false);
  });
});

describe("content gate", () => {
  const fx = fixtureById("tournament");
  it("passes a spec that keeps every fact", () => {
    expect(contentGate(tournament, fx)).toEqual({ id: "content", pass: true, detail: [] });
  });
  it("fails on a purple accent", () => {
    const s = clone(tournament);
    s.tokens.palette.accent = "#7c3aed";
    expect(contentGate(s, fx).detail).toEqual(["tokens.palette.accent #7c3aed is purple, which the user excluded"]);
  });
  it("fails on a changed time, a lost venue and a dropped fixture", () => {
    const s = clone(tournament);
    if (s.content.kind !== "tournament") throw new Error();
    s.content.fixtures[1]!.time = "11:30";
    s.content.event.venue = null;
    s.content.fixtures.pop();
    expect(contentGate(s, fx).detail).toEqual(['missing text "Lakeview Sports Hall"', 'fixture Dev Shah vs Kabir Nair has time "11:30", expected "10:30"', "missing fixture Riya Sen vs Tara Bose"]);
  });
  it("accepts a listed alternative date format", () => {
    const s = clone(tournament);
    if (s.content.kind !== "tournament") throw new Error();
    s.content.event.dateText = "March 14";
    expect(contentGate(s, fx).pass).toBe(true);
  });
  it("checks prices on the tea shop", () => {
    const tea = fixtureById("tea-shop");
    const shop: SiteSpec = {
      ...clone(tournament),
      id: "tea-shop",
      domain: "shop",
      title: "Mira Tea",
      layout: "menu",
      primaryAction: { ...tournament.primaryAction, id: "shortlist" },
      content: {
        kind: "shop",
        shop: { name: "Mira Tea", currency: "INR", blurb: "" },
        items: [
          { id: "masala-chai", name: "Masala chai", price: 40, tags: [], blurb: "" },
          { id: "kahwa", name: "Kashmiri kahwa", price: 95, tags: [], blurb: "" },
          { id: "peach", name: "Iced peach tea", price: 120, tags: [], blurb: "" },
        ],
        filters: [{ id: "under-100", label: "Under ₹100", kind: "maxPrice", value: 100 }],
        sample: false,
      },
    };
    expect(contentGate(shop, tea).detail).toEqual(["Kashmiri kahwa priced 95, expected 90", "missing item Matcha latte"]);
    expect(actionGate(shop, tea).pass).toBe(true);
    shop.content.kind === "shop" && (shop.content.filters[0] = { id: "under-100", label: "Under ₹100", kind: "maxPrice", value: 150 });
    expect(actionGate(shop, tea).detail).toEqual(["no maxPrice filter with value 100"]);
  });
});

describe("correction with locks", () => {
  const fx = fixtureById("correction-locks");
  const initial = fx.initial!;
  it("passes when only typeScale goes down", () => {
    const s = clone(initial);
    s.revision = initial.revision + 1;
    s.tokens.typeScale = 1.4;
    expect(contentGate(s, fx)).toEqual({ id: "content", pass: true, detail: [] });
  });
  it("fails when a locked colour or the title changes, or headings do not shrink", () => {
    const s = clone(initial);
    s.tokens.palette.accent = "#ffffff";
    s.title = "Night Smash";
    expect(contentGate(s, fx).detail).toEqual([
      "unrequested change at title",
      "unrequested change at tokens.palette.accent",
      "locked path title changed",
      "locked path tokens.palette changed",
      "tokens.typeScale should be smaller than 1.5, got 1.5",
    ]);
  });
  it("lists nested changed paths", () => {
    const s = clone(initial);
    s.tokens.density = 0.6;
    expect(changedPaths(initial, s)).toEqual(["tokens.density"]);
  });
});

describe("action gate through the shared reducer", () => {
  it("saves the named match", () => {
    const r = actionGate(tournament, fixtureById("tournament"));
    expect(r.pass).toBe(true);
    expect(r.state?.saved).toEqual(["m2"]);
  });
  it("fails when the named match is missing", () => {
    const s = clone(tournament);
    if (s.content.kind !== "tournament") throw new Error();
    s.content.fixtures = s.content.fixtures.filter((f) => f.id !== "m2");
    expect(actionGate(s, fixtureById("tournament")).detail).toEqual(["no fixture for Dev Shah vs Kabir Nair to save"]);
  });
  it("requires a cta section for RSVP pages", () => {
    const s: SiteSpec = { ...clone(tournament), domain: "content", layout: "stack", content: { kind: "content", sample: false, sections: [{ id: "a", kind: "text", heading: "Abstract", body: null, items: [] }] } };
    expect(actionGate(s, fixtureById("research-poster")).detail).toEqual(["no cta section for the RSVP control"]);
  });
});

describe("static gates on model output", () => {
  const fx = fixtureById("tournament");
  const h = { id: "tournament", revision: 0, domain: "tournament" as const, locked: [] };
  it("stops at validation for broken JSON", () => {
    const g = staticGates(assembleSpec('{"title": "Riv', h), fx);
    expect(g.gates.map((x) => x.id)).toEqual(["validates"]);
    expect(g.html).toBeNull();
    expect(failures(g.gates)[0]).toMatch(/^validates: output is not valid JSON/);
  });
  it("reports schema issues by path", () => {
    const bad = JSON.parse(wire(tournament));
    bad.layout = "shelf";
    const g = staticGates(assembleSpec(JSON.stringify(bad), h), fx);
    expect(g.gates[0]!.pass).toBe(false);
    expect(g.gates[0]!.detail.join(" ")).toMatch(/layout/);
  });
  it("renders a valid spec and hashes the artifact", () => {
    const g = staticGates(assembleSpec(wire(tournament), h), fx);
    expect(g.gates.map((x) => [x.id, x.pass])).toEqual([
      ["validates", true],
      ["renders", true],
      ["content", true],
      ["action", true],
    ]);
    expect(g.htmlSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(allPass(g.gates)).toBe(false);
    expect(allPass([...g.gates, { id: "browser", pass: true, detail: [] }])).toBe(true);
  });
  it("harness fields override anything the model sends", () => {
    const w = JSON.parse(wire(tournament));
    w.id = "Evil Id";
    w.locked = ["x"];
    const a = assembleSpec(JSON.stringify(w), h);
    expect(a.ok && [a.spec.id, a.spec.locked]).toEqual(["tournament", []]);
  });
});
