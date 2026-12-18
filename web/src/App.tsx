import { useEffect, useRef, useState } from "react";
import type { ClarifyAnswer, IntentReport } from "../../shared/contract";
import { refine } from "./api";
import { Entry } from "./components/Entry";
import { Composer } from "./components/Composer";
import { Result } from "./components/Result";
import { Leaderboard } from "./components/Leaderboard";

const NAME_KEY = "intentos.name";
type View = "compose" | "leaderboard";

export function App() {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [view, setView] = useState<View>("compose");
  const [transcript, setTranscript] = useState("");
  const [report, setReport] = useState<IntentReport | null>(null);
  const [answers, setAnswers] = useState<ClarifyAnswer[]>([]);
  const [busy, setBusy] = useState<"refine" | "answer" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (report) resultRef.current?.focus({ preventScroll: true });
    if (report) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [report]);

  if (!name) {
    return (
      <Entry
        onSubmit={(n) => {
          localStorage.setItem(NAME_KEY, n);
          setName(n);
        }}
      />
    );
  }

  async function run(text: string, nextAnswers: ClarifyAnswer[], kind: "refine" | "answer") {
    setBusy(kind);
    setError(null);
    try {
      const r = await refine({ name, transcript: text, answers: nextAnswers.length ? nextAnswers : undefined });
      setAnswers(nextAnswers);
      setReport(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <button className="brand" onClick={() => setView("compose")} aria-label="Intentos, go to input">
          <span className="brand-mark" aria-hidden="true">≡</span> Intentos
        </button>
        <nav aria-label="Main">
          <button className={view === "compose" ? "tab active" : "tab"} aria-current={view === "compose" ? "page" : undefined} onClick={() => setView("compose")}>
            Prompt
          </button>
          <button className={view === "leaderboard" ? "tab active" : "tab"} aria-current={view === "leaderboard" ? "page" : undefined} onClick={() => setView("leaderboard")}>
            Leaderboard
          </button>
        </nav>
        <div className="who">
          <span className="who-name" title={name}>{name}</span>
          <button
            className="link"
            onClick={() => {
              localStorage.removeItem(NAME_KEY);
              setName("");
              setReport(null);
            }}
          >
            Change name
          </button>
        </div>
      </header>

      <main id="main">
        {view === "leaderboard" ? (
          <Leaderboard me={name} />
        ) : (
          <>
            <Composer
              value={transcript}
              onChange={setTranscript}
              busy={busy === "refine"}
              onRefine={() => run(transcript, [], "refine")}
            />
            {error && (
              <div className="alert" role="alert">
                <strong>That did not work.</strong> {error}
                <button className="btn small" onClick={() => setError(null)}>Dismiss</button>
              </div>
            )}
            {report && (
              <Result
                ref={resultRef}
                report={report}
                answering={busy === "answer"}
                onAnswer={(a) => run(report.transcript, [...answers, a], "answer")}
              />
            )}
          </>
        )}
      </main>
      <footer className="foot">
        Token counts are estimates. Transcripts and prompts are not stored.
      </footer>
    </>
  );
}
