import type { ReactNode, Ref } from "react";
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
  tailor?: ReactNode;
}

function readBack(report: IntentReport): string {
  const parts = [report.goal ? `Goal: ${report.goal}` : "Your prompt is ready."];
  if (report.question) parts.push(`One question first: ${report.question.text}`);
  else parts.push("The prompt is ready. Use Copy prompt to paste it into your coding agent.");
  return parts.join(" ");
}

const ENGINE_NAMES: Record<EngineId, string> = { rules: "Rules", cloud: "Cloud", local: "The operator tunnel", gemini: "Gemini" };

export function Result({ ref, report, requested, answering, onAnswer, tailor }: Props) {
  return (
    <section ref={ref} tabIndex={-1} className="result" aria-labelledby="result-h" aria-busy={answering}>
      <header className="result-head">
        <h2 id="result-h" className="result-title">Result</h2>
        <p className="result-meta">
          <span>Input: {LANGUAGE_NAMES[report.language] ?? report.language}</span>
          <span>Review before use</span>
        </p>
        <ReadAloud text={readBack(report)} label="Read result aloud" />
        {report.goal && (
          <p className="goal">
            <span className="goal-label">Goal</span> {report.goal}
          </p>
        )}
      </header>

      {report.question && (
        <Question key={report.question.id + report.runId} question={report.question} busy={answering} onAnswer={onAnswer} />
      )}

      {tailor}

      <p className="engine-used muted small">
        {report.engine.fellBack ? `${ENGINE_NAMES[requested]} was unreachable, so this was answered by ${report.engine.label}.` : `Answered by ${report.engine.label}.`}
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
