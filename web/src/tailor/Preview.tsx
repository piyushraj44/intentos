import type { CSSProperties } from "react";
import type { Direction, Palette } from "../../../shared/tailor";

// Lightweight live sketches of each direction: CSS + SVG only, no WebGL.
// Animations run only while hovered or selected (see .tp rules in styles.css).

const NET_POINTS: [number, number][] = [[8, 20], [22, 8], [36, 26], [52, 12], [68, 30], [84, 10], [94, 34], [14, 48], [30, 56], [48, 44], [62, 58], [80, 50], [92, 62]];

function Net() {
  const lines: [number, number, number, number][] = [];
  NET_POINTS.forEach(([x, y], i) => NET_POINTS.slice(i + 1).forEach(([a, b]) => { if (Math.hypot(x - a, y - b) < 22) lines.push([x, y, a, b]); }));
  return (
    <svg className="tp-layer tp-drift" viewBox="0 0 100 70" preserveAspectRatio="none" aria-hidden="true">
      {lines.map(([x, y, a, b], i) => <line key={i} x1={x} y1={y} x2={a} y2={b} stroke="var(--a)" strokeOpacity="0.45" strokeWidth="0.3" />)}
      {NET_POINTS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.9" fill="var(--a)" />)}
    </svg>
  );
}

function Topo() {
  return (
    <svg className="tp-layer tp-drift" viewBox="0 0 100 70" preserveAspectRatio="none" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <ellipse key={i} cx={70} cy={40} rx={8 + i * 7} ry={5 + i * 4.5} fill="none" stroke="var(--a)" strokeOpacity={0.5 - i * 0.05} strokeWidth="0.35" transform={`rotate(${-12 + i * 3} 70 40)`} />
      ))}
    </svg>
  );
}

function Stars() {
  return (
    <svg className="tp-layer" viewBox="0 0 100 70" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 40 }, (_, i) => <circle key={i} cx={(i * 37) % 100} cy={(i * 53) % 70} r={i % 5 === 0 ? 0.5 : 0.25} fill="#fff" fillOpacity={0.4 + (i % 3) * 0.2} />)}
      <g className="tp-spin" style={{ transformOrigin: "72px 40px" }}>
        <circle cx="72" cy="40" r="20" fill="none" stroke="var(--a)" strokeOpacity="0.6" strokeWidth="0.4" strokeDasharray="0.6 1.6" />
        <ellipse cx="72" cy="40" rx="20" ry="7" fill="none" stroke="var(--b)" strokeOpacity="0.5" strokeWidth="0.3" strokeDasharray="0.6 1.2" />
      </g>
      <circle cx="72" cy="40" r="12" fill="var(--a)" fillOpacity="0.12" />
    </svg>
  );
}

export function Preview({ d, title, palette }: { d: Direction; title: string; palette?: Palette }) {
  const p = palette ?? d.palette;
  const style = { "--bg": p.bg, "--sf": p.surface, "--tx": p.text, "--mu": p.muted, "--a": p.accent, "--b": p.accent2 } as CSSProperties;
  const t = title || d.name;
  return (
    <div className={`tp tp-${d.preview}`} style={style} aria-hidden="true">
      {d.preview === "net" && <Net />}
      {d.preview === "topo" && <Topo />}
      {d.preview === "cosmos" && <Stars />}
      {d.preview === "aurora" && (<><span className="tp-blob b1" /><span className="tp-blob b2" /><span className="tp-blob b3" /></>)}
      {d.preview === "terminal" && <span className="tp-scan" />}
      <div className="tp-nav"><span className="tp-logo" /><span /><span /><span /></div>
      {d.preview === "editorial" && <div className="tp-photo" />}
      <div className="tp-hero">
        {d.preview === "terminal" && <span className="tp-prompt">$ </span>}
        <span className="tp-title">{t}</span>
        {d.preview === "terminal" && <span className="tp-caret">_</span>}
      </div>
      <span className="tp-cta" />
      {d.preview === "poster" && <div className="tp-ribbon"><span>{`${t} • `.repeat(6)}</span></div>}
      {d.preview === "folio" && <div className="tp-grid">{[34, 22, 28, 18, 30, 24].map((h, i) => <span key={i} style={{ height: `${h}%` }} />)}</div>}
      {d.preview === "commerce" && <div className="tp-shop">{[0, 1, 2].map((i) => <span key={i}><i /><b /></span>)}</div>}
      {d.preview === "aurora" && <div className="tp-bento"><span /><span /><span /></div>}
    </div>
  );
}
