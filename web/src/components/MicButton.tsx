import { useRef } from "react";
import type { RecorderState } from "../useRecorder";
import SignalOrb from "../vendor/reactbits/SignalOrb";

export type OrbPhase = "idle" | "listening" | "thinking" | "speaking";

interface Props {
  state: RecorderState;
  busy: boolean;
  onStart: () => void;
  onStop: () => void;
  /** What the voice assistant is actually doing; drives the orb. */
  phase: OrbPhase;
  levelRef: { current: number };
}

const HOLD_MS = 350;

export function MicButton({ state, busy, onStart, onStop, phase, levelRef }: Props) {
  const pressedAt = useRef(0);
  const fromPointer = useRef(false);
  const recording = state === "recording" || state === "requesting";
  const disabled = busy || state === "unsupported";

  const label = busy
    ? "Transcribing"
    : state === "requesting"
      ? "Waiting for microphone"
      : state === "recording"
        ? "Stop recording"
        : "Start recording";

  return (
    <button
      type="button"
      className={`mic ${recording ? "on" : ""} ${busy ? "busy" : ""}`}
      data-phase={phase}
      aria-pressed={recording}
      aria-label={label}
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        fromPointer.current = true;
        if (recording) {
          pressedAt.current = 0;
          onStop();
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        pressedAt.current = Date.now();
        onStart();
      }}
      onPointerUp={() => {
        const held = pressedAt.current ? Date.now() - pressedAt.current : 0;
        pressedAt.current = 0;
        if (held >= HOLD_MS) onStop();
      }}
      onClick={() => {
        if (fromPointer.current) {
          fromPointer.current = false;
          return;
        }
        (recording ? onStop : onStart)();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <SignalOrb
        decorative
        className="mic-orb"
        size="100%"
        state={phase}
        levelRef={phase === "listening" ? levelRef : undefined}
        color="#c2410c"
        highlight="#ffc58a"
        followPointer={false}
        maxFps={phase === "idle" ? 20 : 60}
        paused={disabled && phase === "idle"}
      />
      <svg viewBox="0 0 24 24" aria-hidden="true" className="mic-icon">
        {recording ? (
          <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" />
        ) : (
          <path
            fill="currentColor"
            d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"
          />
        )}
      </svg>
    </button>
  );
}
