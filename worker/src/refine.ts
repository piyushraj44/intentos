import type { EngineId, IntentReport, RefineRequest } from "../../shared/contract";
import { ensureLexiconInPrompt, fallbackDraft, guardDraft, type Draft } from "./guards";
import { callIntentModel, type ChatRun } from "./intent";
import { ENGINE_LABELS } from "./intent-backend";
import { buildKit } from "./kit";
import { detectLanguage } from "./language";
import { detectLexicon } from "./lexicon";
import { tokenReport } from "./tokens";

export interface RefineDiagnostics {
  attempts: number;
  sources: string[];
  neurons: number | null;
  droppedQuotes: number;
  fallback: boolean;
  failures: string[];
}

export interface RefineResult {
  report: IntentReport;
  diagnostics: RefineDiagnostics;
}

const MAX_ATTEMPTS = 2;

export async function refine(run: ChatRun, req: RefineRequest, runId: string = crypto.randomUUID()): Promise<RefineResult> {
  const transcript = req.transcript;
  const answers = req.answers ?? [];
  const language = detectLanguage(transcript);
  const lexicon = detectLexicon(transcript);

  let engineIn = 0;
  let engineOut = 0;
  let draft: Draft | null = null;
  let droppedQuotes = 0;
  let attempts = 0;
  const failures: string[] = [];
  const sources: string[] = [];
  let neurons: number | null = null;
  let answeredBy: EngineId = "cloud";

  while (!draft && attempts < MAX_ATTEMPTS) {
    attempts++;
    try {
      const call = await callIntentModel(run, transcript, lexicon, answers);
      engineIn += call.promptTokens;
      engineOut += call.completionTokens;
      sources.push(call.source);
      answeredBy = call.engine;
      if (call.neurons !== null) neurons = (neurons ?? 0) + call.neurons;
      const guarded = guardDraft(call.parsed, transcript, answers.length > 0);
      if (guarded.ok) {
        draft = guarded.value.draft;
        droppedQuotes = guarded.value.droppedQuotes;
      } else {
        failures.push(guarded.reason);
      }
    } catch (e) {
      failures.push(`model error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const fallback = !draft;
  const final = draft ?? fallbackDraft(transcript, lexicon, language === "en");
  final.prompt = ensureLexiconInPrompt(final.prompt, lexicon);

  const report: IntentReport = {
    runId,
    language,
    transcript,
    goal: final.goal,
    said: final.said,
    inferred: final.inferred,
    suggested: final.suggested,
    unknowns: final.unknowns,
    question: final.question,
    prompt: final.prompt,
    xqc: lexicon,
    tokens: tokenReport(transcript, final.prompt, engineIn, engineOut),
    kit: buildKit({ draft: final, hits: lexicon.hits, answers }),
    engine: { id: answeredBy, label: ENGINE_LABELS[answeredBy], fellBack: (req.engine === "local" || req.engine === "gemini") && answeredBy !== req.engine },
  };
  return { report, diagnostics: { attempts, sources, neurons, droppedQuotes, fallback, failures } };
}
