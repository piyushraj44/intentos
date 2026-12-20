import { useEffect, useRef, useState } from "react";
import type { ClarifyAnswer, EngineId, IntentReport } from "../../shared/contract";
import { engines as fetchEngines, refine } from "./api";
import { Entry } from "./components/Entry";
import { Composer } from "./components/Composer";
import type { EngineStatus } from "./components/EngineSwitch";
import { Result } from "./components/Result";
import { Leaderboard } from "./components/Leaderboard";

const NAME_KEY = "intentos.name";
const ENGINE_KEY = "intentos.engine";
type View = "compose" | "leaderboard";

export function App() {
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [view, setView] = useState<View>("compose");
  const [transcript, setTranscript] = useState("");
  const [report, setReport] = useState<IntentReport | null>(null);
  const [answers, setAnswers] = useState<ClarifyAnswer[]>([]);
  const [engine, setEngine] = useState<EngineId>(() => {
    const saved = localStorage.getItem(ENGINE_KEY);
    return saved === "local" || saved === "gemini" ? saved : "cloud";
  });
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({ cloud: "up", local: "checking", gemini: "checking" });
  const [reportEngine, setReportEngine] = useState<EngineId>("cloud");
  const [busy, setBusy] = useState<"refine" | "answer" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (report) resultRef.current?.focus({ preventScroll: true });
    if (report) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [report]);

  useEffect(() => {
    fetchEngines().then(
      (r) => setEngineStatus({ cloud: "up", local: r.local.available ? "up" : "down", gemini: r.gemini?.available ? "up" : "down" }),
      () => setEngineStatus({ cloud: "up", local: "down", gemini: "down" }),
    );
  }, []);

  const chosenEngine: EngineId = engineStatus[engine] === "up" ? engine : "cloud";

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

  async function run(text: string, nextAnswers: ClarifyAnswer[], kind: "refine" | "answer", useEngine: EngineId) {
    setBusy(kind);
    setError(null);
    try {
      const r = await refine({ name, transcript: text, answers: nextAnswers.length ? nextAnswers : undefined, engine: useEngine });
      setAnswers(nextAnswers);
      setReportEngine(useEngine);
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
              engine={chosenEngine}
              engineStatus={engineStatus}
              onEngineChange={(e) => {
                localStorage.setItem(ENGINE_KEY, e);
                setEngine(e);
              }}
              onRefine={() => run(transcript, [], "refine", chosenEngine)}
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
                requested={reportEngine}
                answering={busy === "answer"}
                onAnswer={(a) => run(report.transcript, [...answers, a], "answer", reportEngine)}
              />
            )}
          </>
        )}
      </main>
      <footer className="foot">
        Token counts are estimates. Transcripts and prompts are not stored.
        <br />
        Built a page and want to know if people can use it? <a href="/playtest/">Run a phone playtest</a>.
      </footer>
    </>
  );
}
