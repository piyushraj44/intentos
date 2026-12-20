import type { ReactNode, Ref } from "react";
import type { ClarifyAnswer, IntentReport } from "../../../shared/contract";
import { PromptCard } from "./PromptCard";
import { Question } from "./Question";
import { ReportGroups } from "./ReportGroups";
import { TokenMeter } from "./TokenMeter";
import { XqcCounter } from "./XqcCounter";
import { Kit } from "./Kit";
import { LANGUAGE_NAMES } from "./labels";

interface Props {
  ref?: Ref<HTMLElement>;
  report: IntentReport;
  answering: boolean;
  onAnswer: (a: ClarifyAnswer) => void;
  tailor?: ReactNode;
}

export function Result({ ref, report, answering, onAnswer, tailor }: Props) {
  return (
    <section ref={ref} tabIndex={-1} className="result" aria-labelledby="result-h" aria-busy={answering}>
      <header className="result-head">
        <h2 id="result-h" className="result-title">Result</h2>
        <p className="result-meta">
          <span>Input: {LANGUAGE_NAMES[report.language] ?? report.language}</span>
          <span>Review before use</span>
        </p>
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
        {report.engine.fellBack ? `Local was unreachable, so Cloud answered. ${report.engine.label}.` : `Answered by ${report.engine.label}.`}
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
