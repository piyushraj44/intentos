import { useState } from "react";
import type { EngineId, Language } from "../../../shared/contract";
import { transcribe } from "../api";
import { useRecorder } from "../useRecorder";
import { SAMPLES } from "../samples";
import { EngineSwitch, type LocalStatus } from "./EngineSwitch";
import { MicButton } from "./MicButton";
import { LANGUAGE_NAMES } from "./labels";

interface Props {
  value: string;
  onChange: (v: string) => void;
  busy: boolean;
  cloudAvailable: boolean;
  engine: EngineId;
  localStatus: LocalStatus;
  onEngineChange: (e: EngineId) => void;
  onRefine: () => void;
}

export function Composer({ cloudAvailable, value, onChange, busy, engine, localStatus, onEngineChange, onRefine }: Props) {
  const [transcribing, setTranscribing] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [heard, setHeard] = useState<Language | null>(null);

  const rec = useRecorder(async (blob) => {
    setTranscribing(true);
    setMicError(null);
    try {
      const r = await transcribe(blob);
      const text = r.text.trim();
      if (!text) {
        setMicError("I did not catch any words. Try again, a little closer to the mic.");
      } else {
        onChange(value.trim() ? `${value.trim()} ${text}` : text);
        setHeard(r.language);
      }
    } catch (e) {
      setMicError(`Transcription failed: ${(e as Error).message}`);
    } finally {
      setTranscribing(false);
    }
  });

  const status =
    rec.state === "recording"
      ? "Recording. Release, or press again, to stop."
      : rec.state === "requesting"
        ? "Asking for microphone access."
        : transcribing
          ? "Transcribing your recording."
          : rec.state === "denied"
            ? "Microphone access was blocked. Allow it in your browser's site settings, or type below."
            : rec.state === "unsupported"
              ? "This browser cannot record audio here. Type below instead."
              : rec.state === "error"
                ? "No microphone was found. Type below instead."
                : "Hold to talk, or tap to start and tap again to stop. English, Hindi or Hinglish.";

  const canRefine = (engine === "rules" || (engine === "cloud" ? cloudAvailable : localStatus === "up")) && value.trim().length > 0 && !busy && !transcribing && rec.state !== "recording";

  return (
    <section className="card composer" aria-labelledby="compose-h">
      <p className="kicker">Say it</p>
      <h2 id="compose-h" className="section-title">What do you want built?</h2>
      <div className="mic-row">
        <MicButton
          state={rec.state}
          busy={transcribing || !cloudAvailable}
          onStart={rec.start}
          onStop={rec.stop}
          levelRef={rec.levelRef}
          phase={rec.state === "recording" ? "listening" : rec.state === "requesting" || transcribing || busy ? "thinking" : "idle"}
        />
        <p className={`mic-status ${rec.state === "recording" ? "live" : ""}`} role="status" aria-live="polite">
          {rec.state === "recording" && <span className="rec-dot" aria-hidden="true" />}
          {cloudAvailable ? status : "Cloud voice unavailable. Type below."}
        </p>
      </div>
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
            <button type="button" className="btn ghost" onClick={() => { onChange(""); setHeard(null); }}>
              Clear
            </button>
          )}
        </div>
        <EngineSwitch cloudAvailable={cloudAvailable} value={engine} localStatus={localStatus} disabled={busy} onChange={onEngineChange} />
      </div>
    </section>
  );
}
