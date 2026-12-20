import type { Ref } from "react";
import type { ClarifyAnswer, EngineId, IntentReport } from "../../../shared/contract";
import { PromptCard } from "./PromptCard";
import { ReadAloud } from "./ReadAloud";
import { Question } from "./Question";
import { ReportGroups } from "./ReportGroups";
import { TokenMeter } from "./TokenMeter";
import { XqcCounter } from "./XqcCounter";
import { Kit } from "./Kit";
import { LANGUAGE_NAMES } from "./labels";

interface Props {
  ref?: Ref<HTMLElement>;
  report: IntentReport;
  requested: EngineId;
  answering: boolean;
  onAnswer: (a: ClarifyAnswer) => void;
}

function readBack(report: IntentReport): string {
  const parts = [report.goal ? `Goal: ${report.goal}` : "Your prompt is ready."];
  if (report.question) parts.push(`One question first: ${report.question.text}`);
  else parts.push("The prompt is ready. Use Copy prompt to paste it into your coding agent.");
  return parts.join(" ");
}

const ENGINE_NAMES: Record<EngineId, string> = { cloud: "Cloud", local: "Local", gemini: "Gemini" };

export function Result({ ref, report, requested, answering, onAnswer }: Props) {
  return (
    <section ref={ref} tabIndex={-1} className="result" aria-labelledby="result-h" aria-busy={answering}>
      <div className="result-head">
        <h2 id="result-h" className="section-title">Result</h2>
        <span className="badge">Input: {LANGUAGE_NAMES[report.language] ?? report.language}</span>
        <span className="badge">Prompt: English</span>
        <ReadAloud text={readBack(report)} label="Read result aloud" />
      </div>
      {report.goal && (
        <p className="goal">
          <span className="goal-label">Goal</span> {report.goal}
        </p>
      )}

      {report.question && (
        <Question key={report.question.id + report.runId} question={report.question} busy={answering} onAnswer={onAnswer} />
      )}

      <p className="engine-used muted small">
        {report.engine.fellBack ? `${ENGINE_NAMES[requested]} was unreachable, so Cloud answered. ${report.engine.label}.` : `Answered by ${report.engine.label}.`}
      </p>

      <PromptCard prompt={report.prompt} />
      <XqcCounter key={report.runId} xqc={report.xqc} />
      <TokenMeter tokens={report.tokens} />
      <ReportGroups report={report} />
      <Kit files={report.kit} />

      <details className="card transcript-card">
        <summary>Original transcript (unchanged)</summary>
        <p dir="auto" className="transcript-text">{report.transcript}</p>
      </details>
    </section>
  );
}
