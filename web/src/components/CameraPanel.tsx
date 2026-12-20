import { useEffect, useRef, useState } from "react";
import type { SignReading } from "../../../shared/contract";
import { readSign } from "../api";
import { earcon } from "../earcons";

const MP_VERSION = "1.5.0";
const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const GESTURE_MODEL = "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";
const HOLD_MS = 1000;
const COOLDOWN_MS = 1500;
const MIN_SCORE = 0.7;
const FRAMES = 4;
const FRAME_GAP_MS = 300;
const FRAME_WIDTH = 384;

export type GestureAction = "refine" | "undo" | "read-sign";

const GESTURES: Record<string, { action: GestureAction; label: string }> = {
  Thumb_Up: { action: "refine", label: "Thumbs up: refine" },
  Thumb_Down: { action: "undo", label: "Thumbs down: undo the last addition" },
  Victory: { action: "read-sign", label: "Victory sign: read my next sign with Gemini" },
};

interface Recognizer {
  recognizeForVideo(video: HTMLVideoElement, ts: number): { gestures: { categoryName: string; score: number }[][] };
  close(): void;
}

async function loadRecognizer(): Promise<Recognizer> {
  const vision = await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`);
  const fileset = await vision.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  return vision.GestureRecognizer.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: GESTURE_MODEL, delegate: "GPU" },
    runningMode: "VIDEO",
    numHands: 1,
  });
}

function grabFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): string {
  const scale = FRAME_WIDTH / (video.videoWidth || FRAME_WIDTH);
  canvas.width = FRAME_WIDTH;
  canvas.height = Math.round((video.videoHeight || FRAME_WIDTH) * scale);
  canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7).split(",")[1]!;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Props {
  geminiUp: boolean;
  onAction: (a: Exclude<GestureAction, "read-sign">) => void;
  onAddText: (text: string) => void;
}

type CamState = "off" | "starting" | "on" | "denied" | "error";

export function CameraPanel({ geminiUp, onAction, onAddText }: Props) {
  const [cam, setCam] = useState<CamState>("off");
  const [gesturesOn, setGesturesOn] = useState<"loading" | "on" | "failed">("loading");
  const [seen, setSeen] = useState<{ name: string; score: number; progress: number } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [reading, setReading] = useState<"idle" | "countdown" | "capturing" | "asking">("idle");
  const [count, setCount] = useState(0);
  const [result, setResult] = useState<SignReading | null>(null);
  const [signError, setSignError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const handlers = useRef({ onAction, readNext: () => {} });
  handlers.current.onAction = onAction;

  async function start() {
    setCam("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
      streamRef.current = stream;
      setCam("on");
      setAnnounce("Camera on. Hold a thumbs up for one second to refine.");
    } catch (e) {
      const name = (e as DOMException).name;
      setCam(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
    }
  }

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCam("off");
    setSeen(null);
    setAnnounce("Camera off.");
  }

  useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  useEffect(() => {
    if (cam !== "on" || !videoRef.current || !streamRef.current) return;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    void video.play();
    let recognizer: Recognizer | null = null;
    let timer = 0;
    let held: { name: string; since: number } | null = null;
    let coolUntil = 0;
    let cancelled = false;
    setGesturesOn("loading");
    loadRecognizer().then(
      (r) => {
        if (cancelled) return r.close();
        recognizer = r;
        setGesturesOn("on");
        timer = window.setInterval(() => {
          if (!recognizer || video.readyState < 2) return;
          const now = performance.now();
          const top = recognizer.recognizeForVideo(video, now).gestures[0]?.[0];
          const known = top && top.score >= MIN_SCORE && GESTURES[top.categoryName] ? top : null;
          if (!known || now < coolUntil) {
            held = null;
            setSeen(known ? { name: known.categoryName, score: known.score, progress: 0 } : null);
            return;
          }
          if (held?.name !== known.categoryName) held = { name: known.categoryName, since: now };
          const progress = Math.min(1, (now - held.since) / HOLD_MS);
          setSeen({ name: known.categoryName, score: known.score, progress });
          if (progress >= 1) {
            const g = GESTURES[known.categoryName]!;
            coolUntil = now + COOLDOWN_MS;
            held = null;
            earcon("done");
            setAnnounce(g.label);
            if (g.action === "read-sign") handlers.current.readNext();
            else handlers.current.onAction(g.action);
          }
        }, 100);
      },
      () => !cancelled && setGesturesOn("failed"),
    );
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      recognizer?.close();
    };
  }, [cam]);

  async function readMySign() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || reading !== "idle") return;
    setResult(null);
    setSignError(null);
    setReading("countdown");
    for (let n = 3; n > 0; n--) {
      setCount(n);
      setAnnounce(`Sign in ${n}`);
      await sleep(700);
    }
    setReading("capturing");
    setAnnounce("Capturing. Sign now.");
    earcon("start");
    const frames: string[] = [];
    for (let i = 0; i < FRAMES; i++) {
      frames.push(grabFrame(video, canvas));
      await sleep(FRAME_GAP_MS);
    }
    earcon("stop");
    setReading("asking");
    setAnnounce("Asking Gemini what the sign means.");
    try {
      const r = await readSign({ frames });
      setResult(r);
      setAnnounce(
        r.reading
          ? `Gemini suggests: ${r.reading}. ${r.confidence} confidence. Choose Add to use it.`
          : "Gemini could not read a sign. Try again with your hands in view, or type instead.",
      );
    } catch (e) {
      setSignError((e as Error).message);
      setAnnounce(`Sign reading failed: ${(e as Error).message}`);
      earcon("error");
    } finally {
      setReading("idle");
    }
  }
  handlers.current.readNext = () => void readMySign();

  const choose = (text: string) => {
    onAddText(text);
    setResult(null);
    setAnnounce(`Added "${text}" to your request.`);
  };

  return (
    <section className="card camera" aria-labelledby="camera-h">
      <div className="card-head">
        <h3 id="camera-h">Camera (experimental)</h3>
        {cam === "on" ? (
          <button type="button" className="btn ghost" onClick={stop}>Turn camera off</button>
        ) : (
          <button type="button" className="btn" onClick={start} disabled={cam === "starting"}>
            {cam === "starting" ? "Starting camera…" : "Turn camera on"}
          </button>
        )}
      </div>
      <p className="muted small">
        For people who prefer not to speak. Gesture shortcuts: hold a thumbs up for one second to refine, thumbs down to undo, or a victory sign to read your next sign. Typing always works too.
      </p>
      {cam === "denied" && <p className="inline-error" role="alert">Camera access was blocked. Allow it in your browser's site settings, or type instead.</p>}
      {cam === "error" && <p className="inline-error" role="alert">No camera was found. Type instead.</p>}

      {cam === "on" && (
        <div className="camera-body">
          <div className="camera-view">
            <video ref={videoRef} muted playsInline aria-label="Your camera preview" />
            {reading === "countdown" && <span className="camera-count" aria-hidden="true">{count}</span>}
            {seen && (
              <span className="camera-seen" aria-hidden="true">
                {GESTURES[seen.name]?.label ?? seen.name} · {Math.round(seen.score * 100)}%
                <span className="camera-hold" style={{ width: `${seen.progress * 100}%` }} />
              </span>
            )}
          </div>
          <canvas ref={canvasRef} hidden />
          <p className="muted small">
            {gesturesOn === "loading" ? "Loading gesture shortcuts…" : gesturesOn === "failed" ? "Gesture shortcuts could not load here. Sign reading and typing still work." : "Gesture shortcuts are on. They run on this device; no video leaves it."}
          </p>

          <div className="actions">
            <button type="button" className="btn" disabled={!geminiUp || reading !== "idle"} onClick={readMySign}>
              {reading === "idle" ? "Read my sign with Gemini" : reading === "asking" ? "Asking Gemini…" : "Get ready…"}
            </button>
          </div>
          {!geminiUp && <p className="muted small">Sign reading needs Gemini, which is not set up on this server.</p>}
          {geminiUp && (
            <p className="muted small">
              Sends {FRAMES} still frames to Gemini only when you press the button. Its reading is a guess: you choose whether to use it.
            </p>
          )}
          {signError && <p className="inline-error">{signError}</p>}
          {result && (
            <div className="sign-result">
              {result.reading ? (
                <>
                  <p>
                    Gemini suggests <strong>“{result.reading}”</strong> <span className="badge">{result.confidence} confidence</span>
                  </p>
                  <div className="actions">
                    <button type="button" className="btn primary" onClick={() => choose(result.reading)}>Add “{result.reading}”</button>
                    {result.alternatives.map((a) => (
                      <button key={a} type="button" className="btn ghost" onClick={() => choose(a)}>Add “{a}”</button>
                    ))}
                    <button type="button" className="btn ghost" onClick={() => setResult(null)}>None of these</button>
                  </div>
                </>
              ) : (
                <p>Gemini could not read a sign{result.handsVisible ? "" : " (no hands in view)"}. Try again, or type instead.</p>
              )}
            </div>
          )}
        </div>
      )}
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>
    </section>
  );
}
