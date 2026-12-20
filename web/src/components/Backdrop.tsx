import { useMemo } from "react";
import GradientASCII from "../vendor/reactbits/GradientASCII";

// Warm "signal" ramp: ink -> ember -> vermilion -> peach. Matches --ink / --signal in styles.css.
const COLORS = ["#0a0908", "#1f0f08", "#6b230a", "#d94a16", "#f0a070"];

/** Probe once: a fast WebGL2 context, not a software fallback that would cost CPU. */
function hasFastWebGL2(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * Full-viewport ASCII gradient behind everything, fixed under the canvas (never inside the moving
 * world). Decorative only: no pointer input, drawn every display frame up to 60 fps at up to 1.5x
 * pixel ratio so it moves evenly and the glyphs stay sharp, paused by the component when the tab is hidden, a still frame under
 * reduced motion, and a plain CSS glow when the GPU is missing or software-only.
 */
export function Backdrop({ mode }: { mode: "entry" | "app" }) {
  const gl = useMemo(hasFastWebGL2, []);
  const dpr = useMemo(() => Math.min(window.devicePixelRatio || 1, 1.5), []);
  return (
    <div className={`backdrop backdrop-${mode}`} aria-hidden="true">
      {gl && (
        <GradientASCII
          className="backdrop-ascii"
          colors={COLORS}
          shape="horizon"
          characters=" .:-=+*%#"
          cellSize={mode === "entry" ? 16 : 14}
          density={0.75}
          glyphOpacity={0.8}
          glow={0.15}
          flicker={0.12}
          flow={0.35}
          speed={0.35}
          gradientOpacity={0.46}
          grain={0.05}
          mouseInteraction={false}
          clickEffect="none"
          fontFamily='"JetBrains Mono", ui-monospace, Consolas, monospace'
          dpr={dpr}
          fps={60}
        />
      )}
      <div className="backdrop-scrim" />
    </div>
  );
}
