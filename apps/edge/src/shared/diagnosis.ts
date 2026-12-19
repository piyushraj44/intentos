import type { AttemptView, EvidenceCategory, NoteView } from "./api.ts";
import { CATEGORIES, CATEGORY_HYPOTHESIS, type IssueCategory } from "./taxonomy.ts";

export interface Diagnosis {
  categories: EvidenceCategory[];
  primary: IssueCategory | null;
  hypothesis: string;
  needsConfirmation: number[];
}

export function diagnose(notes: NoteView[], attempts: AttemptView[]): Diagnosis {
  const byCat = new Map<IssueCategory, EvidenceCategory>();
  const needsConfirmation: number[] = [];
  for (const n of notes) {
    const c = n.classification;
    if (!c) continue;
    if (c.status === "abstain") {
      needsConfirmation.push(n.id);
      continue;
    }
    if (!c.category || c.category === "unrelated") continue;
    const cat = c.category;
    const e = byCat.get(cat) ?? { category: cat, sessions: 0, notes: 0, duplicates: 0, sources: [], noteIds: [] };
    e.notes += 1 + n.duplicates;
    e.duplicates += n.duplicates;
    e.noteIds.push(n.id);
    if (!e.sources.includes(c.source)) e.sources.push(c.source);
    byCat.set(cat, e);
  }
  for (const e of byCat.values()) e.sessions = new Set(notes.filter((n) => e.noteIds.includes(n.id)).map((n) => n.session)).size;
  const reported = [...byCat.values()];
  const missSessions = new Set(attempts.filter((a) => a.misses > 0).map((a) => a.session)).size;
  const observed: EvidenceCategory[] = missSessions
    ? [{ category: "small_target", sessions: missSessions, notes: 0, duplicates: 0, sources: ["observed"], noteIds: [] }]
    : [];
  const order = (c: IssueCategory) => CATEGORIES.indexOf(c);
  reported.sort((a, b) => b.sessions - a.sessions || (b.category === "small_target" && missSessions ? 1 : 0) - (a.category === "small_target" && missSessions ? 1 : 0) || order(a.category) - order(b.category));
  let primary: IssueCategory | null = reported[0]?.category ?? null;
  let hypothesis: string;
  if (primary) {
    const top = reported[0]!;
    hypothesis = `${CATEGORY_HYPOTHESIS[primary]} ${top.sessions} of the testers who left a note said so.`;
  } else if (observed.length) {
    primary = "small_target";
    hypothesis = `Nobody has described a problem yet. ${missSessions} tester${missSessions === 1 ? "" : "s"} tapped beside the save control, which suggests it may be too small. This is based on observed taps only.`;
  } else if (attempts.some((a) => a.outcome === "gave_up" || a.outcome === "abandoned")) {
    hypothesis = "Some people did not finish, but nobody said why. Ask a tester to point at what confused them.";
  } else if (needsConfirmation.length) {
    hypothesis = "The notes are not clear enough to name a problem. Confirm them below.";
  } else {
    hypothesis = "No problem found so far. A clean run is a valid result.";
  }
  return { categories: [...reported, ...observed], primary, hypothesis, needsConfirmation };
}
