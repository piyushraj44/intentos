import type { Brief, CapabilityRequest } from "@intentos/contracts";
import type { Plan } from "./project";

const base = (brief: Brief): { title: string; items: string[] } => ({
  title: "Requirements",
  items: [brief.goal, ...brief.mustHave.map((m) => m.text), ...brief.avoid.map((a) => a.text), ...brief.constraints.map((c) => c.text)].filter(Boolean).slice(0, 12),
});

export function planFor(brief: Brief, kind: string): Plan {
  const req = base(brief);
  const sections: Plan["sections"] = [req];
  const missing: string[] = [];
  if (kind === "video") {
    sections.push({ title: "Scenes (durations are yours to set)", items: ["Opening: who or what this is", "Main: the moment people came for", "Ending: where to find more"] });
    sections.push({ title: "Assets", items: ["Your own clip (not supplied yet)", "Caption text written from your brief", "A short original sound effect (WAV, generated on this device)"] });
    sections.push({ title: "Checks", items: ["Final duration matches what you asked for", "Captions readable on a 360 px wide phone", "No music or footage you do not have rights to"] });
    missing.push("Your video clip. Add it and IntentOS can trim it and make a thumbnail with FFmpeg on this device.");
  } else if (kind === "game") {
    sections.push({ title: "Mechanics", items: ["Court with regulation-inspired lines", "Shuttle flight with drag", "Hit timing from pointer or keyboard", "Score and rally reset"] });
    sections.push({ title: "Assets", items: ["Court lines (SVG, generated on this device)", "Hit sound (WAV, generated on this device)"] });
    sections.push({ title: "Checks", items: ["A timed hit returns the shuttle", "A miss scores for the other side", "Reset works during a rally"] });
  } else if (kind === "slides") {
    sections.push({ title: "Outline", items: ["Title", "The problem", "The idea", "Demo", "What you are asking for"] });
    sections.push({ title: "Checks", items: ["Arrow keys move between slides", "Prints one slide per page", "Text readable from the back of the room"] });
  } else {
    sections.push({ title: "Next steps", items: ["List the screens or parts you need", "Collect your own media and copy", "Decide how you will test it with one real person"] });
  }
  return { kind, label: "Plan and files only", sections, missingInputs: missing };
}

export function planAssetRequests(kind: string, idPrefix: string): CapabilityRequest[] {
  const mk = (n: string, operation: CapabilityRequest["operation"], outputMime: string, constraints: CapabilityRequest["constraints"] = {}): CapabilityRequest => ({
    id: `${idPrefix}-${n}`,
    operation,
    outputMime,
    constraints,
    inputArtifactIds: [],
    acceptableSubstitutions: [],
    locality: "local_only",
    licenseRequirement: "redistributable",
    budgetInr: 0,
    dependsOn: [],
  });
  if (kind === "game") return [mk("court", "image.court_svg", "image/svg+xml"), mk("hit", "audio.sfx_wav", "audio/wav", { sound: "shuttle_hit" })];
  if (kind === "video") return [mk("sting", "audio.sfx_wav", "audio/wav", { sound: "whistle" })];
  if (kind === "slides") return [mk("slides", "slides.html", "text/html")];
  return [];
}

export function slideOutline(brief: Brief, plan: Plan): { title: string; subtitle?: string; slides: { heading: string; points: string[] }[] } {
  const outline = plan.sections.find((s) => s.title === "Outline")?.items ?? ["Title"];
  return {
    title: brief.title.slice(0, 120),
    subtitle: brief.goal.slice(0, 200) || undefined,
    slides: outline.map((h) => ({ heading: h.slice(0, 120), points: h === "The problem" || h === "The idea" ? brief.mustHave.slice(0, 3).map((m) => m.text.slice(0, 240)) : [] })),
  };
}
