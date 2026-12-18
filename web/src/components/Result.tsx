import type { Ref } from "react";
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
}

export function Result({ ref, report, answering, onAnswer }: Props) {
  return (
    <section ref={ref} tabIndex={-1} className="result" aria-labelledby="result-h" aria-busy={answering}>
      <div className="result-head">
        <h2 id="result-h" className="section-title">Result</h2>
        <span className="badge">Input: {LANGUAGE_NAMES[report.language] ?? report.language}</span>
        <span className="badge">Prompt: English</span>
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
