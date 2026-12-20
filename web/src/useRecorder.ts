import { useCallback, useEffect, useRef, useState } from "react";
import { meterLevel } from "./audioLevel";

export type RecorderState = "idle" | "requesting" | "recording" | "denied" | "unsupported" | "error";

const MAX_MS = 60_000;

function pickMime(): string | undefined {
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return types.find((t) => MediaRecorder.isTypeSupported?.(t));
}

export function useRecorder(onAudio: (blob: Blob) => void, maxMs = MAX_MS) {
  const [state, setState] = useState<RecorderState>(() =>
    typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia ? "unsupported" : "idle",
  );
  const recRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | undefined>(undefined);
  const stopWanted = useRef(false);
  const onAudioRef = useRef(onAudio);
  /** Live mic loudness 0..1 while recording; 0 otherwise. */
  const levelRef = useRef(0);
  const unmeterRef = useRef<() => void>(() => {});
  onAudioRef.current = onAudio;

  const stop = useCallback(() => {
    stopWanted.current = true;
    window.clearTimeout(timerRef.current);
    if (recRef.current?.state === "recording") recRef.current.stop();
  }, []);

  const start = useCallback(async () => {
    if (recRef.current?.state === "recording") return;
    stopWanted.current = false;
    setState("requesting");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const name = (e as DOMException).name;
      setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
      return;
    }
    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (ev) => ev.data.size > 0 && chunks.push(ev.data);
    rec.onstop = () => {
      unmeterRef.current();
      unmeterRef.current = () => {};
      stream.getTracks().forEach((t) => t.stop());
      recRef.current = null;
      setState("idle");
      const blob = new Blob(chunks, { type: (rec.mimeType || "audio/webm").split(";")[0] });
      if (blob.size > 0) onAudioRef.current(blob);
    };
    recRef.current = rec;
    rec.start();
    unmeterRef.current = meterLevel(stream, levelRef);
    setState("recording");
    timerRef.current = window.setTimeout(stop, maxMs);
    // The user may have released the button while the permission prompt was open.
    if (stopWanted.current) stop();
  }, [maxMs, stop]);

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
      unmeterRef.current();
      const rec = recRef.current;
      if (rec?.state === "recording") {
        rec.onstop = () => rec.stream.getTracks().forEach((t) => t.stop());
        rec.stop();
      }
    },
    [],
  );

  return { state, start, stop, levelRef };
}
