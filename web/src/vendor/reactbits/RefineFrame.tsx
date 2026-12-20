// Adapted from React Bits RefineFrame (https://reactbits.dev/micro/refine-frame). See ./LICENSE.
// Intentos changes:
// - Children here are live DOM sketches, never <img>, so the original's WebGL "develop" pass
//   (which only runs for images) is removed. The staged CSS focus pull is kept as is.
// - @hugeicons icons are replaced by small inline SVGs (no extra dependency).
// - `announce` lets a frame inside a labelled button skip its own live region and group role.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import "./RefineFrame.css";

export type RefineFrameStatus = "queued" | "generating" | "refining" | "complete" | "error";

export interface RefineFrameProps {
  status?: RefineFrameStatus;
  children?: ReactNode;
  aspectRatio?: string;
  width?: number | string;
  radius?: number;
  background?: string;
  color?: string;
  stageDuration?: number;
  showStatus?: boolean;
  hideAfter?: number;
  labels?: Partial<Record<RefineFrameStatus, string>>;
  retryLabel?: string;
  onRetry?: () => void;
  announce?: boolean;
  className?: string;
}

type Stage = { blur: number; sat: number; scale: number; opacity: number };
const STAGES: Record<RefineFrameStatus, Stage> = {
  queued: { blur: 24, sat: 0.6, scale: 1.04, opacity: 0.55 },
  generating: { blur: 12, sat: 0.8, scale: 1.02, opacity: 0.85 },
  refining: { blur: 6, sat: 0.92, scale: 1.01, opacity: 0.95 },
  complete: { blur: 0, sat: 1, scale: 1, opacity: 1 },
  error: { blur: 2, sat: 0.5, scale: 1, opacity: 0.28 },
};
const DEFAULT_LABELS: Record<RefineFrameStatus, string> = {
  queued: "Queued",
  generating: "Generating",
  refining: "Refining",
  complete: "Ready",
  error: "Failed",
};
const ACTIVE = new Set<RefineFrameStatus>(["queued", "generating", "refining"]);

const Icon = ({ d, size = 15 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const TICK = "M5 12.5l4.5 4.5L19 7.5";
const ALERT = "M12 8v5m0 3.5v.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z";
const SPIN = "M12 3a9 9 0 1 0 9 9";
const RETRY = "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6";

export default function RefineFrame({
  status = "generating",
  children,
  aspectRatio = "4 / 3",
  width = 320,
  radius = 16,
  background = "#1c1c1e",
  color = "#f5f5f5",
  stageDuration = 400,
  showStatus = true,
  hideAfter = 1200,
  labels,
  retryLabel = "Retry",
  onRetry,
  announce = true,
  className = "",
}: RefineFrameProps) {
  const stage = STAGES[status] ?? STAGES.generating;
  const text = { ...DEFAULT_LABELS, ...labels };
  const active = ACTIVE.has(status);

  const [chip, setChip] = useState(showStatus);
  useEffect(() => {
    if (!showStatus) {
      setChip(false);
      return undefined;
    }
    setChip(true);
    if (status === "complete" && hideAfter > 0) {
      const timer = setTimeout(() => setChip(false), hideAfter);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [status, showStatus, hideAfter]);

  return (
    <div
      className={`refine-frame${className ? ` ${className}` : ""}`}
      role={announce ? "group" : undefined}
      aria-label={announce ? text[status] : undefined}
      aria-busy={(announce && active) || undefined}
      data-status={status}
      data-wait={status === "queued" ? "" : undefined}
      data-active={active ? "" : undefined}
      style={
        {
          "--rf-w": typeof width === "number" ? `${width}px` : width,
          "--rf-aspect": aspectRatio,
          "--rf-radius": `${radius}px`,
          "--rf-bg": background,
          "--rf-ink": color,
          "--rf-stage": `${stageDuration}ms`,
          "--rf-blur": `${stage.blur}px`,
          "--rf-sat": stage.sat,
          "--rf-scale": stage.scale,
          "--rf-opacity": stage.opacity,
        } as CSSProperties
      }
    >
      <div className="refine-frame__media" aria-hidden="true">
        <div className="refine-frame__print">{children}</div>
      </div>
      {showStatus ? (
        <div className="refine-frame__chip" data-hidden={!chip || undefined} aria-hidden="true">
          <span className="refine-frame__mark" data-kind={active ? "spin" : status}>
            <Icon d={status === "complete" ? TICK : status === "error" ? ALERT : SPIN} />
          </span>
          <span key={status} className="refine-frame__label">{text[status]}</span>
        </div>
      ) : null}
      {status === "error" && onRetry ? (
        <button type="button" className="refine-frame__retry" onClick={onRetry}>
          <Icon d={RETRY} size={14} />
          <span>{retryLabel}</span>
        </button>
      ) : null}
      {announce ? (
        <span className="refine-frame__sr" role="status">
          {text[status]}
        </span>
      ) : null}
    </div>
  );
}
