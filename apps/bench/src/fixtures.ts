import type { Action, Domain, Goal, SiteSpec, SiteState } from "@intentos/contracts";

export type HueFamily = "purple" | "orange" | "blue" | "pink";

export interface ExpectedFixture {
  a: string;
  b: string;
  time: string;
  court: string;
}

export interface Preserve {
  allowedChanges: string[];
  mustDecrease: string[];
}

export interface ActionPlan {
  actions: Action[];
  goal: Goal;
  extra?: (state: SiteState, spec: SiteSpec) => string | null;
  browser: { primaryTarget: string; filterId?: string };
}

export interface Fixture {
  id: string;
  label: string;
  domain: Domain;
  request: string;
  facts: string[];
  interactions: string[];
  initial: SiteSpec | null;
  expect: {
    text: (string | string[])[];
    textCaseInsensitive?: string[];
    fixtures?: ExpectedFixture[];
    prices?: { name: string; price: number }[];
    bannedHues: HueFamily[];
    preserve?: Preserve;
  };
  plan: (spec: SiteSpec) => ActionPlan | { error: string };
}

const lc = (s: string) => s.toLowerCase();

function findFixture(spec: SiteSpec, a: string, b: string): string | null {
  if (spec.content.kind !== "tournament") return null;
  const hit = spec.content.fixtures.find((f) => (lc(f.a).includes(lc(a)) && lc(f.b).includes(lc(b))) || (lc(f.a).includes(lc(b)) && lc(f.b).includes(lc(a))));
  return hit?.id ?? null;
}

const CORRECTION_SNAPSHOT: SiteSpec = {
  schemaVersion: 1,
  id: "campus-night-smash",
  revision: 3,
  domain: "tournament",
  title: "Campus Night Smash",
  tagline: "Floodlit badminton on the north courts.",
  layout: "scoreboard",
  tokens: {
    palette: { bg: "#0d1117", surface: "#161b22", ink: "#f2f4f3", muted: "#9aa4ad", accent: "#f5c518", accentInk: "#0d1117" },
    typePair: "mono-scoreboard",
    typeScale: 1.5,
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
    event: { name: "Campus Night Smash", venue: "North Courts", dateText: "Friday 20 March", organiser: "Shuttle Society" },
    fixtures: [
      { id: "m1", round: "Quarter-final", category: "Men's singles", a: "Vikram Joshi", b: "Rohan Das", time: "7:00 PM", court: "Court 1" },
      { id: "m2", round: "Quarter-final", category: "Women's singles", a: "Ananya Kulkarni", b: "Sara Thomas", time: "7:30 PM", court: "Court 2" },
      { id: "m3", round: "Semi-final", category: "Mixed doubles", a: "Joshi / Kulkarni", b: "Das / Thomas", time: "8:15 PM", court: "Court 1" },
      { id: "m4", round: "Final", category: "Men's doubles", a: "Iqbal / Mehta", b: "Paul / Reddy", time: "9:00 PM", court: "Court 1" },
    ],
    sample: false,
  },
  locked: ["title", "tokens.palette"],
};

export const FIXTURES: Fixture[] = [
  {
    id: "tournament",
    label: "Badminton tournament",
    domain: "tournament",
    request:
      "Make a site for the Riverside Open badminton tournament at Lakeview Sports Hall on Saturday 14 March. Fixtures: Asha Rao vs Meera Iyer at 10:00 on Court 1, Dev Shah vs Kabir Nair at 10:30 on Court 2, Riya Sen vs Tara Bose at 11:00 on Court 1. Night look, no purple, must be easy on a phone, and visitors should be able to save a match.",
    facts: [
      "Site kind: tournament. Allowed layouts: poster, newspaper, scoreboard.",
      "Exclusion: no purple or violet in any palette colour.",
      "Dark background palette with ink that is readable on it.",
      "Must work on a 360 px wide phone screen with touch targets of at least 44 px.",
    ],
    interactions: ["Each fixture has a save control (the primary action) so a visitor can save a match."],
    initial: null,
    expect: {
      text: ["Riverside Open", "Lakeview Sports Hall", ["14 March", "March 14"]],
      fixtures: [
        { a: "Asha Rao", b: "Meera Iyer", time: "10:00", court: "Court 1" },
        { a: "Dev Shah", b: "Kabir Nair", time: "10:30", court: "Court 2" },
        { a: "Riya Sen", b: "Tara Bose", time: "11:00", court: "Court 1" },
      ],
      bannedHues: ["purple"],
    },
    plan: (spec) => {
      const id = findFixture(spec, "Dev Shah", "Kabir Nair");
      if (!id) return { error: "no fixture for Dev Shah vs Kabir Nair to save" };
      return { actions: [{ type: "save", targetId: id }], goal: { id: "save-dev-kabir", text: "Save Dev Shah vs Kabir Nair.", kind: "saved", targetId: id }, browser: { primaryTarget: id } };
    },
  },
  {
    id: "tea-shop",
    label: "Tea shop",
    domain: "shop",
    request:
      "Website for Mira Tea, a small tea shop. Menu: Masala chai ₹40, Kashmiri kahwa ₹90, Iced peach tea ₹120, Matcha latte ₹180. Add a filter for drinks under ₹100 and let people shortlist teas. Warm and calm, no pink.",
    facts: [
      "Site kind: shop. Allowed layouts: shelf, menu, lookbook. Currency INR.",
      "Exclusion: no pink or magenta in any palette colour.",
      "Light, warm palette with dark ink.",
      "Must work on a 360 px wide phone screen.",
    ],
    interactions: ["A price filter with kind maxPrice and value 100 labelled for drinks under ₹100.", "Each item has a shortlist control (the primary action)."],
    initial: null,
    expect: {
      text: ["Mira Tea"],
      prices: [
        { name: "Masala chai", price: 40 },
        { name: "Kashmiri kahwa", price: 90 },
        { name: "Iced peach tea", price: 120 },
        { name: "Matcha latte", price: 180 },
      ],
      bannedHues: ["pink"],
    },
    plan: (spec) => {
      if (spec.content.kind !== "shop") return { error: "not a shop" };
      const kahwa = spec.content.items.find((i) => lc(i.name).includes("kashmiri kahwa"));
      const filter = spec.content.filters.find((f) => f.kind === "maxPrice" && f.value === 100);
      if (!kahwa) return { error: "no Kashmiri kahwa item to shortlist" };
      if (!filter) return { error: "no maxPrice filter with value 100" };
      return {
        actions: [
          { type: "filter_set", targetId: filter.id },
          { type: "shortlist_add", targetId: kahwa.id },
        ],
        goal: { id: "shortlist-kahwa", text: "Shortlist Kashmiri kahwa.", kind: "shortlisted", targetId: kahwa.id },
        extra: (state, s) => {
          if (state.activeFilter !== filter.id) return "filter did not become active";
          if (s.content.kind !== "shop") return "not a shop";
          const visible = s.content.items.filter((i) => i.price !== null && i.price <= 100).map((i) => lc(i.name));
          const want = ["masala chai", "kashmiri kahwa"];
          return want.every((w) => visible.some((v) => v.includes(w))) && !visible.some((v) => v.includes("iced peach") || v.includes("matcha")) ? null : `under-₹100 filter shows the wrong items: ${visible.join(", ")}`;
        },
        browser: { primaryTarget: kahwa.id, filterId: filter.id },
      };
    },
  },
  {
    id: "research-poster",
    label: "Research poster site",
    domain: "content",
    request:
      "A page for our poster \"Low-cost soil moisture sensing with capacitive probes\" by Nisha Verma and Arjun Pillai, Department of Agricultural Engineering, at the Spring Research Symposium, poster number 27. Sections: Abstract, Method, Results, Contact. Formal and high contrast, no orange. Visitors can RSVP for the 3 PM poster walk-through.",
    facts: [
      "Site kind: content. Allowed layouts: editorial, stack, split.",
      "Exclusion: no orange in any palette colour.",
      "Formal tone; contrast token set to high.",
      "Must work on a 360 px wide phone screen.",
    ],
    interactions: ["One RSVP control (the primary action) for the 3 PM poster walk-through, placed in a section of kind cta."],
    initial: null,
    expect: {
      text: ["Low-cost soil moisture sensing with capacitive probes", "Nisha Verma", "Arjun Pillai", "Spring Research Symposium", "27", ["3 PM", "3:00 PM", "15:00"]],
      textCaseInsensitive: ["abstract", "method", "results", "contact"],
      bannedHues: ["orange"],
    },
    plan: (spec) =>
      spec.content.kind === "content" && spec.content.sections.some((s) => s.kind === "cta")
        ? { actions: [{ type: "rsvp", targetId: null }], goal: { id: "rsvp", text: "RSVP for the walk-through.", kind: "rsvp" }, browser: { primaryTarget: "" } }
        : { error: "no cta section for the RSVP control" },
  },
  {
    id: "club-event",
    label: "Club event",
    domain: "content",
    request:
      "Make a site for the Riverbend Pottery Club open studio on Saturday 21 March, 2 to 5 PM, at 12 Mill Lane. Include a schedule, what to bring, and directions. People should RSVP. Playful, no blue.",
    facts: [
      "Site kind: content. Allowed layouts: editorial, stack, split.",
      "Exclusion: no blue in any palette colour.",
      "Playful but readable.",
      "Must work on a 360 px wide phone screen.",
    ],
    interactions: ["One RSVP control (the primary action), placed in a section of kind cta."],
    initial: null,
    expect: {
      text: ["Riverbend Pottery Club", ["21 March", "March 21"], "12 Mill Lane"],
      textCaseInsensitive: ["schedule", "what to bring", "directions"],
      bannedHues: ["blue"],
    },
    plan: (spec) =>
      spec.content.kind === "content" && spec.content.sections.some((s) => s.kind === "cta")
        ? { actions: [{ type: "rsvp", targetId: null }], goal: { id: "rsvp", text: "RSVP to the open studio.", kind: "rsvp" }, browser: { primaryTarget: "" } }
        : { error: "no cta section for the RSVP control" },
  },
  {
    id: "correction-locks",
    label: "Correction with locks",
    domain: "tournament",
    request: "make the headings smaller but keep my title and colours",
    facts: ["Existing project, site kind tournament.", "Locked paths: title, tokens.palette. Locked values must not change.", "Everything the user did not ask to change stays as it is."],
    interactions: ["Each fixture keeps its save control (the primary action)."],
    initial: CORRECTION_SNAPSHOT,
    expect: {
      text: ["Campus Night Smash", "Vikram Joshi", "Ananya Kulkarni", "Iqbal / Mehta"],
      fixtures: CORRECTION_SNAPSHOT.content.kind === "tournament" ? CORRECTION_SNAPSHOT.content.fixtures.map((f) => ({ a: f.a, b: f.b, time: f.time!, court: f.court! })) : [],
      bannedHues: [],
      preserve: { allowedChanges: ["tokens.typeScale"], mustDecrease: ["tokens.typeScale"] },
    },
    plan: (spec) => {
      const id = findFixture(spec, "Iqbal / Mehta", "Paul / Reddy");
      if (!id) return { error: "the final fixture is missing" };
      return { actions: [{ type: "save", targetId: id }], goal: { id: "save-final", text: "Save the final.", kind: "saved", targetId: id }, browser: { primaryTarget: id } };
    },
  },
];

export function fixtureById(id: string): Fixture {
  const f = FIXTURES.find((x) => x.id === id);
  if (!f) throw new Error(`unknown fixture ${id}`);
  return f;
}
