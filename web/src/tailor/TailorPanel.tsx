import { useEffect, useMemo, useRef, useState } from "react";
import type { WebTailor } from "../../../shared/contract";
import { DIRECTIONS, classifyLink, paletteFor, pickThree, rankDirections, type FigmaChoice, type Ranked, type Reference } from "../../../shared/tailor";
import { readReference } from "../api";
import { Preview } from "./Preview";
import RefineFrame, { type RefineFrameStatus } from "../vendor/reactbits/RefineFrame";
import { readImage } from "./readImage";

export interface TailorState {
  directionId: string;
  picked: boolean;
  reference: Reference | null;
  figma: FigmaChoice;
  figmaUrl: string;
}

export const initialTailor = (web: WebTailor): TailorState => ({ directionId: web.chosen, picked: false, reference: null, figma: "unasked", figmaUrl: "" });

interface Props {
  web: WebTailor;
  transcript: string;
  state: TailorState;
  onChange: (update: (prev: TailorState) => TailorState) => void;
  /** The report is being re-run (an answer to the clarifying question is in flight). */
  rerunning?: boolean;
}

const FRAME_LABELS: Partial<Record<RefineFrameStatus, string>> = {
  generating: "Cutting looks",
  refining: "Re-cutting",
  complete: "Ready",
  error: "Not cut",
};

/** A neutral page sketch shown while the real looks do not exist yet. */
function BlankSketch() {
  return (
    <div className="tp tp-blank" aria-hidden="true">
      <div className="tp-nav"><span className="tp-logo" /><span /><span /><span /></div>
      <div className="tp-hero"><span className="tp-line" /><span className="tp-line short" /></div>
      <span className="tp-cta" />
    </div>
  );
}

/**
 * Stand-in for the tailor while /api/refine is in flight for a website request, or after it failed.
 * No invented progress: "generating" only means the request is out; "error" means it came back failed.
 */
export function TailorPending({ status, onRetry }: { status: "generating" | "error"; onRetry?: () => void }) {
  return (
    <section className="card tailor-pending" aria-labelledby="tailor-pending-h" aria-busy={status === "generating"}>
      <p className="kicker">Pick a look</p>
      <h3 id="tailor-pending-h">{status === "error" ? "The looks could not be cut." : "Cutting three looks for your site."}</h3>
      <p className="muted small">
        {status === "error" ? "The request failed before anything came back. Nothing was changed." : "They appear here as soon as your prompt is ready."}
      </p>
      <div className="looks-ghost">
        {[0, 1, 2].map((i) => (
          <div key={i} className="look-ghost">
            <RefineFrame
              status={status}
              width="100%"
              aspectRatio="16 / 10"
              radius={0}
              background="#151310"
              color="#efe8da"
              labels={FRAME_LABELS}
              announce={i === 0}
              onRetry={i === 0 ? onRetry : undefined}
              retryLabel="Try again"
            >
              <BlankSketch />
            </RefineFrame>
            <span className="look-body" aria-hidden="true">
              <span className="look-skel" />
              <span className="look-skel short" />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

const dir = (id: string) => DIRECTIONS.find((d) => d.id === id)!;

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn small" onClick={async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); } catch { /* user can select */ } }}>
      {done ? "Copied" : "Copy"}
    </button>
  );
}

export function TailorPanel({ web, transcript, state, onChange, rerunning = false }: Props) {
  const [skip, setSkip] = useState<string[]>([]);
  const [refOpen, setRefOpen] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<TailorState>) => onChange((prev) => ({ ...prev, ...patch }));

  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);

  const ranked: Ranked[] = useMemo(() => (state.reference ? rankDirections(transcript, state.reference) : web.ranked), [state.reference, transcript, web.ranked]);
  const three = useMemo(() => {
    const t = pickThree(ranked, skip);
    return t.length ? t : pickThree(ranked);
  }, [ranked, skip]);

  // Each new set of three (first arrival, "show me others", a reference re-rank) develops in from
  // "generating" to "complete" on the next frame. The set is real and already computed; the frame
  // only stages its reveal.
  const setKey = three.map((r) => r.id).join("|");
  const [shownKey, setShownKey] = useState("");
  useEffect(() => {
    const raf = requestAnimationFrame(() => setShownKey(setKey));
    return () => cancelAnimationFrame(raf);
  }, [setKey]);
  const frameStatus: RefineFrameStatus = busy || rerunning ? "refining" : shownKey === setKey ? "complete" : "generating";

  async function onFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const ref = await readImage(file);
      if (thumb) URL.revokeObjectURL(thumb);
      setThumb(URL.createObjectURL(file));
      const best = rankDirections(transcript, ref)[0]!.id;
      setSkip([]);
      onChange((prev) => ({ ...prev, reference: ref, directionId: prev.picked ? prev.directionId : best }));
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function onLink() {
    const c = classifyLink(link);
    if (!c) return setNote("That does not look like a link.");
    setNote(null);
    if (c.kind === "figma") {
      onChange((prev) => ({ ...prev, figmaUrl: c.url, figma: prev.figma === "declined" ? "unasked" : prev.figma }));
      setNote("That is a Figma design. Connect Figma below so the builder can read it.");
      return;
    }
    setBusy(true);
    try {
      const r = await readReference(c.url);
      const ref: Reference = { ...r, kind: "url" };
      if (thumb) URL.revokeObjectURL(thumb);
      setThumb(null);
      setSkip([]);
      const best = rankDirections(transcript, ref)[0]!.id;
      onChange((prev) => ({ ...prev, reference: ref, directionId: prev.picked ? prev.directionId : best }));
      if (r.note && !r.palette) setNote(r.note);
    } catch (e) {
      // Even if the Worker cannot read it, the agent can open it with Playwright.
      if ((e as Error).message !== "Cancelled.") setNote(`${(e as Error).message} The builder will still open it with its browser.`);
      onChange((prev) => ({ ...prev, reference: { kind: "url", label: new URL(c.url).hostname, url: c.url } }));
    } finally {
      setBusy(false);
    }
  }

  const chosen = dir(state.directionId);
  const subject = web.subject;
  const figmaOn = state.figma === "manual" || state.figma === "agent";
  const figmaBad = state.figmaUrl.trim() !== "" && classifyLink(state.figmaUrl)?.kind !== "figma";

  return (
    <section className="card tailor" aria-labelledby="tailor-h">
      <p className="kicker">Pick a look</p>
      <h3 id="tailor-h">Which of these feels like {subject ? <em>{subject}</em> : "your site"}?</h3>
      <p className="muted small">Three looks cut for what you said. Pick the one you vibe with; your prompt updates instantly.</p>

      <div className="looks" role="group" aria-labelledby="tailor-h">
        {three.map((r) => {
          const d = dir(r.id);
          const on = state.directionId === r.id;
          return (
            <button
              key={r.id}
              type="button"
              aria-pressed={on}
              className={`look ${on ? "sel" : ""}`}
              onClick={() => set({ directionId: r.id, picked: true })}
            >
              <RefineFrame
                status={frameStatus}
                width="100%"
                aspectRatio="16 / 10"
                radius={0}
                background="#151310"
                color="#efe8da"
                labels={FRAME_LABELS}
                announce={false}
                stageDuration={520}
              >
                <Preview d={d} title={subject} palette={paletteFor(d, transcript).palette} />
              </RefineFrame>
              <span className="look-body">
                <span className="look-name">{d.name}</span>
                <span className="look-vibe">{d.vibe}</span>
                <span className="look-fit">
                  <span className="fit-bar" aria-hidden="true"><span style={{ width: `${r.confidence}%` }} /></span>
                  <span className="fit-num">{r.confidence}% fit</span>
                </span>
                <span className="look-why">Because {r.reasons.join(", ")}.</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="tailor-actions">
        <button type="button" className="btn" onClick={() => setSkip((s) => [...new Set([...s, ...three.map((x) => x.id)])].slice(-(DIRECTIONS.length - 3)))}>
          None of these, show me others
        </button>
        <button type="button" className="btn" aria-expanded={refOpen} onClick={() => setRefOpen((o) => !o)}>
          I have a reference in mind
        </button>
      </div>

      {refOpen && (
        <div className="ref-box">
          <div className="ref-col">
            <p className="ref-h">A photo or screenshot</p>
            <p className="muted small">A Pinterest pin, a poster, a site you love. Read on this device; never uploaded.</p>
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} id="ref-file" />
            <label htmlFor="ref-file" className="btn small" aria-disabled={busy}>Choose image</label>
          </div>
          <div className="ref-col">
            <p className="ref-h">Or a link</p>
            <p className="muted small">Any website, or a Figma design link.</p>
            <form className="ref-link" onSubmit={(e) => { e.preventDefault(); onLink(); }}>
              <label className="sr-only" htmlFor="ref-url">Reference link</label>
              <input id="ref-url" type="url" inputMode="url" placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} />
              <button className="btn small" disabled={busy || !link.trim()}>Use it</button>
            </form>
          </div>
        </div>
      )}
      {busy && <p className="muted small" role="status"><span className="spinner" aria-hidden="true" /> Studying your reference…</p>}
      {note && <p className="muted small" role="status">{note}</p>}

      {state.reference && (
        <div className="ref-chip">
          {thumb && <img src={thumb} alt="" width={48} height={48} />}
          <div>
            <strong>Re-tailored to your reference</strong>
            <span className="muted small"> {state.reference.label}</span>
            {state.reference.palette?.length ? (
              <span className="swatches" aria-label={`Colours found: ${state.reference.palette.join(", ")}`}>
                {state.reference.palette.map((c) => <span key={c} style={{ background: c }} title={c} />)}
              </span>
            ) : null}
          </div>
          <button type="button" className="link" onClick={() => { set({ reference: null }); setThumb(null); }}>Remove</button>
        </div>
      )}

      <div className="figma">
        {state.figma === "unasked" && (
          <>
            <p className="ref-h">Got a design in Figma?</p>
            <p className="muted small">Connect Figma and the builder reads your actual frames, colours and spacing instead of guessing from words.</p>
            <div className="tailor-actions">
              <button type="button" className="btn primary small" onClick={() => set({ figma: "agent" })}>Connect Figma</button>
              <button type="button" className="btn small ghost" onClick={() => set({ figma: "declined" })}>No thanks</button>
            </div>
          </>
        )}
        {figmaOn && (
          <>
            <p className="ref-h">Figma: how should we set it up?</p>
            <div className="engine-options" role="radiogroup" aria-label="Figma setup">
              <label className={`engine-option ${state.figma === "agent" ? "on" : ""}`}>
                <input type="radio" name="figma" checked={state.figma === "agent"} onChange={() => set({ figma: "agent" })} />Let the builder do it
              </label>
              <label className={`engine-option ${state.figma === "manual" ? "on" : ""}`}>
                <input type="radio" name="figma" checked={state.figma === "manual"} onChange={() => set({ figma: "manual" })} />I&rsquo;ll do it myself
              </label>
            </div>
            {state.figma === "agent" ? (
              <p className="small">The builder installs the Figma connector and opens a browser tab. You click <strong>Allow access</strong> once (Figma only lets the account owner approve). That&rsquo;s it.</p>
            ) : (
              <ol className="steps small">
                <li>In your project terminal: <code>claude mcp add --transport http figma https://mcp.figma.com/mcp</code> <Copy text="claude mcp add --transport http figma https://mcp.figma.com/mcp" /></li>
                <li>In Claude Code type <code>/mcp</code>, pick <strong>figma</strong>, press <strong>Authenticate</strong>, then <strong>Allow access</strong> in the browser.</li>
                <li>Paste your frame link below (right-click the frame &gt; Copy link to selection).</li>
              </ol>
            )}
            <label className="small" htmlFor="figma-url">Frame link (optional)</label>
            <input id="figma-url" type="url" className="figma-url" placeholder="https://www.figma.com/design/…" value={state.figmaUrl} onChange={(e) => set({ figmaUrl: e.target.value })} aria-describedby="figma-url-note" aria-invalid={figmaBad} />
            {figmaBad && <p id="figma-url-note" className="inline-error small">That is not a Figma link, so the builder will ask you for one instead.</p>}
            <p className="muted small">Free Figma accounts get about 20 design reads a month, so the builder reads each frame once and keeps a copy.</p>
            <button type="button" className="link" onClick={() => set({ figma: "declined" })}>Turn Figma off</button>
          </>
        )}
        {state.figma === "declined" && (
          <p className="muted small">Figma skipped. <button type="button" className="link" onClick={() => set({ figma: "unasked" })}>Changed your mind?</button></p>
        )}
      </div>

      <p className="tailor-done" role="status" aria-live="polite">
        <span className="dot" style={{ background: chosen.palette.accent }} aria-hidden="true" />
        <span>Tailored to <strong>{chosen.name}</strong>{state.reference ? " + your reference" : ""}{figmaOn ? " + Figma" : ""}. The prompt and kit below are updated.</span>
      </p>
    </section>
  );
}
