import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ClarifyAnswer, EngineId, IntentReport } from "../../shared/contract";
import { engines as fetchEngines, refine } from "./api";
import { Entry } from "./components/Entry";
import { Composer } from "./components/Composer";
import type { EngineStatus } from "./components/EngineSwitch";
import { Result } from "./components/Result";
import { Leaderboard } from "./components/Leaderboard";
import { applyTailor, detectWebIntent, tailorKit, type TailorChoice } from "../../shared/tailor";
import { TailorPanel, TailorPending, initialTailor, type TailorState } from "./tailor/TailorPanel";
import { Backdrop } from "./components/Backdrop";

/** Re-cut the prompt and kit from the user's tailoring choices. Pure, instant, no network. */
function tailored(report: IntentReport | null, t: TailorState | null): IntentReport | null {
  if (!report?.web || !t) return report;
  const choice: TailorChoice = { directionId: t.directionId, transcript: report.transcript, reference: t.reference, figma: t.figma, figmaUrl: t.figmaUrl.trim() || undefined };
  const prompt = applyTailor(report.web.basePrompt, choice);
  const files = tailorKit(choice);
  const kit = [...report.kit.filter((f) => !files.some((x) => x.path === f.path)), ...files];
  // Server counted exact tokens for its default plan; estimate the delta (about 4 characters per token) for the user's re-cut.
  const delta = Math.round((prompt.length - report.prompt.length) / 4);
  const refined = Math.max(1, report.tokens.refined + delta);
  const plan = Math.max(0, (report.tokens.plan ?? 0) + delta);
  const saved = report.tokens.raw - refined;
  return { ...report, prompt, kit, tokens: { ...report.tokens, refined, plan, saved, savedPct: report.tokens.raw ? Math.round((saved / report.tokens.raw) * 1000) / 10 : 0 } };
}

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
    return saved === "local" || saved === "gemini" || saved === "cloud" ? saved : "rules";
  });
  // Rules always works; the rest are probed. Nothing falls back silently: an engine that is down cannot be picked.
  const [engineStatus, setEngineStatus] = useState<EngineStatus>({ rules: "up", cloud: "checking", local: "checking", gemini: "checking" });
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [publish, setPublish] = useState(false);
  const [reportEngine, setReportEngine] = useState<EngineId>("cloud");
  const [busy, setBusy] = useState<"refine" | "answer" | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The last refine that failed, kept so the failure state can offer a retry. */
  const [pendingWeb, setPendingWeb] = useState(false);
  const [failed, setFailed] = useState<{ text: string; web: boolean } | null>(null);
  const [tailor, setTailor] = useState<TailorState | null>(null);
  const shown = useMemo(() => tailored(report, tailor), [report, tailor]);
  const resultRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!report) return;
    resultRef.current?.focus({ preventScroll: true });
    // On the two-column desk the result is already in view; only scroll when stacked.
    if (window.matchMedia("(max-width: 1099px)").matches) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      resultRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    }
  }, [report]);

  useEffect(() => {
    fetchEngines().then(
      (r) => {
        setEngineStatus({ rules: "up", cloud: r.cloud.available ? "up" : "down", local: r.local.available ? "up" : "down", gemini: r.gemini?.available ? "up" : "down" });
        setVoiceAvailable(Boolean(r.voice?.available));
      },
      () => setEngineStatus({ rules: "up", cloud: "down", local: "down", gemini: "down" }),
    );
  }, []);

  const chosenEngine: EngineId = engine;

  if (!name) {
    return (
      <>
        <Backdrop mode="entry" />
        <Entry
          onSubmit={(n) => {
            localStorage.setItem(NAME_KEY, n);
            setName(n);
          }}
        />
      </>
    );
  }

  async function run(text: string, nextAnswers: ClarifyAnswer[], kind: "refine" | "answer", useEngine: EngineId) {
    setBusy(kind);
    setError(null);
    setFailed(null);
    if (kind === "refine") setPendingWeb(detectWebIntent(text));
    try {
      const r = await refine({ name, transcript: text, answers: nextAnswers.length ? nextAnswers : undefined, engine: useEngine }, publish);
      setAnswers(nextAnswers);
      setReportEngine(useEngine);
      setTailor((prev) => (r.web ? (prev && report?.transcript === r.transcript ? prev : initialTailor(r.web)) : null));
      setReport(r);
    } catch (e) {
      const message = (e as Error).message;
      setError(message);
      // A cancelled consent dialog is the user's choice, not a failure worth a retry state.
      if (kind === "refine" && !/cancelled\.$/i.test(message)) setFailed({ text, web: detectWebIntent(text) });
    } finally {
      setBusy(null);
    }
  }

  const refining = busy === "refine";
  const retry = failed ? () => run(failed.text, [], "refine", chosenEngine) : undefined;

  let output: ReactNode;
  if (refining) {
    output = pendingWeb ? (
      <TailorPending status="generating" />
    ) : (
      <section className="card pending" aria-busy="true">
        <p className="kicker">The prompt</p>
        <p className="pending-line" role="status"><span className="spinner" aria-hidden="true" /> Reading what you said…</p>
      </section>
    );
  } else if (report && shown) {
    output = (
      <>
        <Result
          ref={resultRef}
          report={shown}
          requested={reportEngine}
          tailor={report.web && tailor ? <TailorPanel key={report.transcript} web={report.web} transcript={report.transcript} state={tailor} rerunning={busy === "answer"} onChange={(update) => setTailor((prev) => (prev ? update(prev) : prev))} /> : undefined}
          answering={busy === "answer"}
          onAnswer={(a) => run(report.transcript, [...answers, a], "answer", reportEngine)}
        />
      </>
    );
  } else if (failed?.web) {
    output = <TailorPending status="error" onRetry={retry} />;
  } else {
    output = (
      <section className="empty-out" aria-labelledby="empty-h">
        <h2 id="empty-h" className="empty-title">Say it badly.<br />Hand over a spec.</h2>
        <ol className="empty-list">
          <li><span><strong>A prompt</strong> your coding agent can act on, ready to copy.</span></li>
          <li><span><strong>For websites, three looks</strong> to pick from, or your own reference. The prompt follows your pick.</span></li>
          <li><span><strong>What it understood</strong>, with your own words quoted as proof, and what it does not know.</span></li>
        </ol>
      </section>
    );
  }

  return (
    <>
      <Backdrop mode="app" />
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <button className="brand" onClick={() => setView("compose")} aria-label="Intentos, go to input">
          <span className="brand-mark" aria-hidden="true" /> intentos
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
              setPublish(false);
              setTranscript("");
              setAnswers([]);
              setReport(null);
              setTailor(null);
              setFailed(null);
              setError(null);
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
          <div className="desk">
            <div className="desk-source">
              <Composer
                value={transcript}
                onChange={setTranscript}
                busy={refining}
                engine={chosenEngine}
                engineStatus={engineStatus}
                voiceAvailable={voiceAvailable}
                onEngineChange={(e) => {
                  localStorage.setItem(ENGINE_KEY, e);
                  setEngine(e);
                }}
                onRefine={() => run(transcript, [], "refine", chosenEngine)}
              />
              {error && (
                <div className="alert" role="alert">
                  <p><strong>That did not work.</strong> {error}</p>
                  <button className="btn small" onClick={() => { setError(null); setFailed(null); }}>Dismiss</button>
                </div>
              )}
              <div className="privacy">
                <p>All options send your text through Cloudflare. Use Studio to keep a project on this computer.</p>
                <label className="check"><input type="checkbox" checked={publish} onChange={e => setPublish(e.target.checked)} /> Share my name, language and counts with the leaderboard if enabled</label>
              </div>
            </div>
            <div className="desk-output">{output}</div>
          </div>
        )}
      </main>
      <footer className="foot">
        <p>Token counts are estimates. Avoid entering private information.</p>
        <p>Built a page and want to know if people can use it? <a href="/playtest/">Run a phone playtest</a>.</p>
      </footer>
    </>
  );
}
