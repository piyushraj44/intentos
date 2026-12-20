import { useMemo } from "react";
import GradientASCII from "../vendor/reactbits/GradientASCII";

// Warm "signal" ramp: ink -> ember -> vermilion -> peach. Matches --ink / --signal in styles.css.
const COLORS = ["#0d0c0a", "#2a140a", "#8a2c0b", "#ff5b1f", "#ffb98a"];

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
 * Full-viewport ASCII gradient behind everything. Decorative only: no pointer input, capped at
 * 30 fps and 1x pixel ratio, paused by the component when the tab is hidden, a still frame under
 * reduced motion, and a plain CSS glow when the GPU is missing or software-only.
 */
export function Backdrop({ mode }: { mode: "entry" | "app" }) {
  const gl = useMemo(hasFastWebGL2, []);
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
          gradientOpacity={0.55}
          grain={0.05}
          mouseInteraction={false}
          clickEffect="none"
          fontFamily='"JetBrains Mono", ui-monospace, Consolas, monospace'
          dpr={1}
          fps={30}
        />
      )}
      <div className="backdrop-scrim" />
    </div>
  );
}
