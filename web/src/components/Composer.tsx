import { useEffect, useRef, useState } from "react";
import type { EngineId, Language } from "../../../shared/contract";
import { transcribe } from "../api";
import { earcon } from "../earcons";
import { SILENCE_MS, useRecorder } from "../useRecorder";
import { SAMPLES } from "../samples";
import { CameraPanel } from "./CameraPanel";
import { EngineSwitch, type EngineStatus } from "./EngineSwitch";
import { MicButton } from "./MicButton";
import { LANGUAGE_NAMES } from "./labels";

const AUTO_STOP_KEY = "intentos.autostop";

interface Props {
  value: string;
  onChange: (v: string) => void;
  busy: boolean;
  engine: EngineId;
  engineStatus: EngineStatus;
  /** A voice provider (ElevenLabs or Workers AI) is enabled on the server. */
  voiceAvailable: boolean;
  onEngineChange: (e: EngineId) => void;
  onRefine: () => void;
}

export function Composer({ value, onChange, busy, engine, engineStatus, voiceAvailable, onEngineChange, onRefine }: Props) {
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [heard, setHeard] = useState<Language | null>(null);
  const [lastHeard, setLastHeard] = useState<string | null>(null);
  const history = useRef<string[]>([]);
  const valueRef = useRef(value);
  valueRef.current = value;
  const addText = (text: string) => {
    const current = valueRef.current.trim();
    history.current.push(valueRef.current);
    onChange(current ? `${current} ${text}` : text);
  };
  const undo = () => {
    const prev = history.current.pop();
    if (prev !== undefined) onChange(prev);
  };
  const [autoStop, setAutoStop] = useState(() => localStorage.getItem(AUTO_STOP_KEY) !== "off");

  const rec = useRecorder(async (blob) => {
    setTranscribing(true);
    setMicError(null);
    try {
      const r = await transcribe(blob);
      const text = r.text.trim();
      if (!text) {
        earcon("error");
        setMicError("I did not catch any words. Try again, a little closer to the mic.");
      } else {
        earcon("done");
        addText(text);
        setHeard(r.language);
        setLastHeard(text);
      }
    } catch (e) {
      earcon("error");
      setMicError(`Transcription failed: ${(e as Error).message}`);
    } finally {
      setTranscribing(false);
    }
  }, undefined, autoStop ? SILENCE_MS : null);

  const wasRecording = useRef(false);
  useEffect(() => {
    const recording = rec.state === "recording";
    if (recording !== wasRecording.current) earcon(recording ? "start" : "stop");
    wasRecording.current = recording;
  }, [rec.state]);

  const recRef = useRef(rec);
  recRef.current = rec;
  const blocked = busy || transcribing || !voiceAvailable;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== "m" || blocked) return;
      e.preventDefault();
      const r = recRef.current;
      if (r.state === "recording" || r.state === "requesting") r.stop();
      else void r.start();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [blocked]);

  const status =
    rec.state === "recording"
      ? autoStop
        ? "Recording. I will stop when you stop talking, or press Control M."
        : "Recording. Release, or press again, to stop."
      : rec.state === "requesting"
        ? "Asking for microphone access."
        : transcribing
          ? "Transcribing your recording."
          : lastHeard
            ? `Heard: ${lastHeard}`
          : rec.state === "denied"
            ? "Microphone access was blocked. Allow it in your browser's site settings, or type below."
            : rec.state === "unsupported"
              ? "This browser cannot record audio here. Type below instead."
              : rec.state === "error"
                ? "No microphone was found. Type below instead."
                : "Hold to talk, tap to start, or press Control M from anywhere. English, Hindi or Hinglish.";

  // No silent fallback: an engine that is not up cannot be used, and the Refine button says so by being disabled.
  const canRefine = engineStatus[engine] === "up" && value.trim().length > 0 && !busy && !transcribing && rec.state !== "recording";
  const canRefineRef = useRef(canRefine);
  canRefineRef.current = canRefine;
  const onRefineRef = useRef(onRefine);
  onRefineRef.current = onRefine;

  return (
    <section className="card composer" aria-labelledby="compose-h">
      <p className="kicker">Say it</p>
      <h2 id="compose-h" className="section-title">What do you want built?</h2>
      <div className="mic-row">
        <MicButton
          state={rec.state}
          busy={transcribing || !voiceAvailable}
          onStart={rec.start}
          onStop={rec.stop}
          levelRef={rec.levelRef}
          phase={rec.state === "recording" ? "listening" : rec.state === "requesting" || transcribing || busy ? "thinking" : "idle"}
        />
        <p className={`mic-status ${rec.state === "recording" ? "live" : ""}`} role="status" aria-live="polite">
          {rec.state === "recording" && <span className="rec-dot" aria-hidden="true" />}
          {voiceAvailable ? status : "Voice is not set up on this server. Type below."}
        </p>
      </div>
      <label className="check small">
        <input
          type="checkbox"
          checked={autoStop}
          onChange={(e) => {
            setAutoStop(e.target.checked);
            localStorage.setItem(AUTO_STOP_KEY, e.target.checked ? "on" : "off");
          }}
        />{" "}
        Stop recording when I stop talking
      </label>
      {micError && <p className="inline-error" role="alert">{micError}</p>}


      <label htmlFor="transcript" className="label">
        Transcript <span className="muted">(edit before refining)</span>
        {heard && <span className="badge">Heard: {LANGUAGE_NAMES[heard]}</span>}
      </label>
      <textarea
        id="transcript"
        className="textarea"
        dir="auto"
        rows={5}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && canRefine) onRefine();
        }}
        placeholder="Speak, or type here. Ramble. That is the point."
      />

      <div className="samples" role="group" aria-label="Sample transcripts">
        <span className="samples-label">Or try</span>
        {SAMPLES.map((s) => (
          <button
            key={s.id}
            type="button"
            className="chip"
            onClick={() => {
              onChange(s.text);
              setHeard(null);
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="actions">
        <div className="actions-row">
          <button type="button" className="btn primary big" disabled={!canRefine} onClick={onRefine} aria-busy={busy}>
            {busy ? <><span className="spinner" aria-hidden="true" /> Refining…</> : "Refine"}
          </button>
          {value && !busy && (
            <button type="button" className="btn ghost" onClick={() => { onChange(""); setHeard(null); setLastHeard(null); }}>
              Clear
            </button>
          )}
        </div>
        <EngineSwitch value={engine} status={engineStatus} disabled={busy} onChange={onEngineChange} />
      </div>

      <CameraPanel
        geminiUp={engineStatus.gemini === "up"}
        onAddText={addText}
        onAction={(a) => {
          if (a === "undo") undo();
          else if (canRefineRef.current) onRefineRef.current();
        }}
      />
    </section>
  );
}
