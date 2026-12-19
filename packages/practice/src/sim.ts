import { COURT_CM } from "@intentos/renderer";

export type Vec3 = [number, number, number];

export const GRAVITY = 9.81;
export const TERMINAL_VELOCITY = 6.8;
export const FIXED_DT = 1 / 240;
export const NET_POST_HEIGHT = 1.55;
export const NET_CENTRE_HEIGHT = 1.524;
export const HIT_RADIUS = 0.6;
export const SWING_BAND = 2.5;
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5] as const;
const SPEED_MIN = SPEEDS[0];
const SPEED_MAX = SPEEDS[4];
export const SWING_TIME = 0.28;
export const MAX_STEP = 0.25;

const cm = (v: number) => v / 100;

export const COURT = {
  length: cm(COURT_CM.length),
  width: cm(COURT_CM.width),
  halfLength: cm(COURT_CM.length) / 2,
  halfWidth: cm(COURT_CM.width) / 2,
  singlesHalfWidth: cm(COURT_CM.width) / 2 - cm(COURT_CM.singlesInset),
  shortService: cm(COURT_CM.shortService),
  doublesLongService: cm(COURT_CM.doublesLongService),
  line: cm(COURT_CM.line),
} as const;

export const FEEDER: Vec3 = [4.6, 2.3, 0];
export const RACKET_X = -4.0;

export type Phase = "serve" | "incoming" | "return" | "dead";
export type SwingOutcome = "hit" | "early" | "late" | "miss";
export type RallyResult = "in" | "out" | "net" | "missed";

export type SimEvent =
  | { type: "serve"; t: number }
  | { type: "swing"; t: number; outcome: SwingOutcome; distance: number }
  | { type: "net"; t: number }
  | { type: "land"; t: number; result: RallyResult; at: Vec3 };

export interface Shuttle {
  p: Vec3;
  v: Vec3;
  dir: Vec3;
}

export interface Score {
  points: number;
  misses: number;
  rally: number;
  best: number;
  serves: number;
}

export interface SimState {
  version: 1;
  seed: number;
  rng: number;
  t: number;
  acc: number;
  speed: number;
  phase: Phase;
  timer: number;
  shuttle: Shuttle;
  contact: { p: Vec3; t: number } | null;
  swingAt: number | null;
  swung: boolean;
  netHit: boolean;
  score: Score;
  last: { swing: SwingOutcome | null; result: RallyResult | null; distance: number | null };
  events: SimEvent[];
}

export interface SimInput {
  swing?: boolean;
}

export interface PhysicsParams {
  gravity: number;
  terminalVelocity: number;
}

export const DEFAULT_PHYSICS: PhysicsParams = { gravity: GRAVITY, terminalVelocity: TERMINAL_VELOCITY };

export function dragK(p: PhysicsParams = DEFAULT_PHYSICS): number {
  return p.gravity / (p.terminalVelocity * p.terminalVelocity);
}

export function nextRandom(rng: number): [number, number] {
  const s = (rng + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

export function netHeightAt(z: number): number {
  const f = Math.min(1, Math.abs(z) / COURT.halfWidth);
  return NET_CENTRE_HEIGHT + (NET_POST_HEIGHT - NET_CENTRE_HEIGHT) * f;
}

export function integrate(s: Shuttle, dt: number, k = dragK()): Shuttle {
  const [vx, vy, vz] = s.v;
  const speed = Math.hypot(vx, vy, vz);
  const ax = -k * speed * vx;
  const ay = -GRAVITY - k * speed * vy;
  const az = -k * speed * vz;
  const v: Vec3 = [vx + ax * dt, vy + ay * dt, vz + az * dt];
  const p: Vec3 = [s.p[0] + v[0] * dt, s.p[1] + v[1] * dt, s.p[2] + v[2] * dt];
  const vs = Math.hypot(v[0], v[1], v[2]);
  let dir = s.dir;
  if (vs > 1e-6) {
    const a = Math.min(1, 14 * dt);
    const d: Vec3 = [s.dir[0] + (v[0] / vs - s.dir[0]) * a, s.dir[1] + (v[1] / vs - s.dir[1]) * a, s.dir[2] + (v[2] / vs - s.dir[2]) * a];
    const n = Math.hypot(d[0], d[1], d[2]);
    dir = n > 1e-6 ? [d[0] / n, d[1] / n, d[2] / n] : [v[0] / vs, v[1] / vs, v[2] / vs];
  }
  return { p, v, dir };
}

function heightAtDistance(from: Vec3, angle: number, speed: number, dist: number): { y: number; t: number } | null {
  let s: Shuttle = { p: [0, from[1], 0], v: [Math.cos(angle) * speed, Math.sin(angle) * speed, 0], dir: [1, 0, 0] };
  for (let i = 0; i < 240 * 6; i++) {
    const n = integrate(s, FIXED_DT);
    if (n.p[0] >= dist) {
      const f = (dist - s.p[0]) / (n.p[0] - s.p[0]);
      return { y: s.p[1] + (n.p[1] - s.p[1]) * f, t: (i + f) * FIXED_DT };
    }
    if (n.p[1] < -0.5 || n.v[0] < 0.05) return null;
    s = n;
  }
  return null;
}

export function solveLaunch(from: Vec3, to: Vec3, angle: number): Vec3 | null {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const dist = Math.hypot(dx, dz);
  let lo = 2;
  let hi = 90;
  if (!heightAtDistance(from, angle, hi, dist)) return null;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const r = heightAtDistance(from, angle, mid, dist);
    if (!r || r.y < to[1]) lo = mid;
    else hi = mid;
  }
  const speed = hi;
  const h = Math.cos(angle) * speed;
  return [(dx / dist) * h, Math.sin(angle) * speed, (dz / dist) * h];
}

function predict(s: Shuttle, untilX: number): { p: Vec3; t: number } | null {
  let cur = s;
  for (let i = 0; i < 240 * 8; i++) {
    const n = integrate(cur, FIXED_DT);
    if (n.p[0] <= untilX) {
      const f = (untilX - cur.p[0]) / (n.p[0] - cur.p[0]);
      return { p: [untilX, cur.p[1] + (n.p[1] - cur.p[1]) * f, cur.p[2] + (n.p[2] - cur.p[2]) * f], t: (i + f) * FIXED_DT };
    }
    cur = n;
  }
  return null;
}

const DEG = Math.PI / 180;

function serve(state: SimState): SimState {
  let rng = state.rng;
  const draw = () => {
    const [r, n] = nextRandom(rng);
    rng = n;
    return r;
  };
  const from: Vec3 = [FEEDER[0], FEEDER[1], (draw() - 0.5) * 1.6];
  const target: Vec3 = [RACKET_X, 1.25 + draw() * 0.6, (draw() - 0.5) * 2.4];
  let angle = (16 + draw() * 14) * DEG;
  let v: Vec3 | null = null;
  for (let tries = 0; tries < 8; tries++) {
    v = solveLaunch(from, target, angle);
    if (v) {
      const probe = predict({ p: from, v, dir: [0, 0, 0] }, 0);
      if (probe && probe.p[1] > netHeightAt(probe.p[2]) + 0.25) break;
    }
    angle += 5 * DEG;
    v = null;
  }
  if (!v) v = solveLaunch(from, target, 45 * DEG) ?? [-12, 6, 0];
  const sp = Math.hypot(v[0], v[1], v[2]);
  const shuttle: Shuttle = { p: from, v, dir: [v[0] / sp, v[1] / sp, v[2] / sp] };
  const c = predict(shuttle, RACKET_X);
  return {
    ...state,
    rng,
    phase: "incoming",
    timer: 0,
    shuttle,
    contact: c ? { p: c.p, t: state.t + c.t } : null,
    swingAt: state.swingAt,
    swung: false,
    netHit: false,
    score: { ...state.score, serves: state.score.serves + 1 },
    last: { swing: null, result: null, distance: null },
    events: [...state.events, { type: "serve", t: state.t }],
  };
}

export function createState(opts: { seed?: number; speed?: number } = {}): SimState {
  const seed = (opts.seed ?? 1) >>> 0;
  return {
    version: 1,
    seed,
    rng: seed,
    t: 0,
    acc: 0,
    speed: clampSpeed(opts.speed ?? 1),
    phase: "serve",
    timer: 1.2,
    shuttle: { p: [...FEEDER], v: [0, 0, 0], dir: [-1, 0, 0] },
    contact: null,
    swingAt: null,
    swung: false,
    netHit: false,
    score: { points: 0, misses: 0, rally: 0, best: 0, serves: 0 },
    last: { swing: null, result: null, distance: null },
    events: [],
  };
}

export function reset(state: SimState): SimState {
  return createState({ seed: state.seed, speed: state.speed });
}

export function clampSpeed(v: number): number {
  return Math.min(SPEED_MAX, Math.max(SPEED_MIN, Number.isFinite(v) ? v : 1));
}

export function stepSpeed(state: SimState, dir: 1 | -1): SimState {
  const i = SPEEDS.findIndex((s) => s >= state.speed - 1e-9);
  const next = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, (i < 0 ? SPEEDS.length - 1 : i) + dir))]!;
  return { ...state, speed: next };
}

export function classifySwing(shuttle: Vec3, contact: Vec3): { outcome: SwingOutcome; distance: number } {
  const distance = Math.hypot(shuttle[0] - contact[0], shuttle[1] - contact[1], shuttle[2] - contact[2]);
  if (distance <= HIT_RADIUS) return { outcome: "hit", distance };
  if (distance <= SWING_BAND) return { outcome: shuttle[0] > contact[0] ? "early" : "late", distance };
  return { outcome: "miss", distance };
}

function returnShot(state: SimState, distance: number, early: boolean): SimState {
  let rng = state.rng;
  const [r, n] = nextRandom(rng);
  rng = n;
  const q = Math.min(1, distance / HIT_RADIUS);
  const target: Vec3 = [3.2 + 3.8 * q * q, 0, (r - 0.5) * 3.6];
  const angle = (early ? 26 + 6 * q : 26 - 22 * q) * DEG;
  const from = state.shuttle.p;
  const v = solveLaunch(from, target, angle) ?? [14, 4, 0];
  return { ...state, rng, phase: "return", shuttle: { ...state.shuttle, v } };
}

function land(state: SimState): SimState {
  const [x, , z] = state.shuttle.p;
  let result: RallyResult;
  if (state.phase === "incoming") result = "missed";
  else if (state.netHit) result = "net";
  else result = x > 0 && x <= COURT.halfLength && Math.abs(z) <= COURT.singlesHalfWidth ? "in" : "out";
  const score = { ...state.score };
  if (result === "in") {
    score.points += 1;
    score.rally += 1;
    score.best = Math.max(score.best, score.rally);
  } else {
    if (result === "missed") score.misses += 1;
    score.rally = 0;
  }
  return {
    ...state,
    phase: "dead",
    timer: result === "in" ? 0.6 : 1.1,
    shuttle: { p: [x, 0, z], v: [0, 0, 0], dir: state.shuttle.dir },
    score,
    last: { ...state.last, result },
    events: [...state.events, { type: "land", t: state.t, result, at: [x, 0, z] }],
  };
}

function netCheck(prev: Shuttle, next: Shuttle): Shuttle | null {
  if (Math.sign(prev.p[0]) === Math.sign(next.p[0]) || prev.p[0] === 0) return null;
  const f = prev.p[0] / (prev.p[0] - next.p[0]);
  const y = prev.p[1] + (next.p[1] - prev.p[1]) * f;
  const z = prev.p[2] + (next.p[2] - prev.p[2]) * f;
  if (Math.abs(z) > COURT.halfWidth || y > netHeightAt(z) || y < 0) return null;
  const side = Math.sign(prev.p[0]) * 0.02;
  return { p: [side, y, z], v: [-next.v[0] * 0.08, Math.min(0, next.v[1]) * 0.3, next.v[2] * 0.3], dir: next.dir };
}

function tick(state: SimState, k: number): SimState {
  let s = { ...state, t: state.t + FIXED_DT };
  if (s.phase === "serve" || s.phase === "dead") {
    s.timer -= FIXED_DT;
    if (s.timer <= 0) s = serve(s);
    return s;
  }
  const next = integrate(s.shuttle, FIXED_DT, k);
  const net = s.netHit ? null : netCheck(s.shuttle, next);
  if (net) {
    s = { ...s, shuttle: net, netHit: true, events: [...s.events, { type: "net", t: s.t }] };
  } else {
    s = { ...s, shuttle: next };
  }
  if (s.shuttle.p[1] <= 0) s = land(s);
  return s;
}

function applySwing(state: SimState): SimState {
  const s = { ...state, swingAt: state.t };
  if (s.phase !== "incoming" || s.swung || !s.contact) return s;
  const { outcome, distance } = classifySwing(s.shuttle.p, s.contact.p);
  const out: SimState = {
    ...s,
    swung: true,
    last: { swing: outcome, result: null, distance },
    events: [...s.events, { type: "swing", t: s.t, outcome, distance }],
  };
  return outcome === "hit" ? returnShot(out, distance, s.shuttle.p[0] > s.contact.p[0]) : out;
}

export function step(state: SimState, input: SimInput, dt: number, physics: PhysicsParams = DEFAULT_PHYSICS): SimState {
  const k = dragK(physics);
  let s: SimState = { ...state, events: [] };
  if (input.swing) s = applySwing(s);
  let acc = s.acc + Math.min(MAX_STEP, Math.max(0, dt)) * s.speed;
  while (acc >= FIXED_DT - 1e-12) {
    s = tick(s, k);
    acc -= FIXED_DT;
  }
  return { ...s, acc };
}

export function swingProgress(state: SimState): number | null {
  if (state.swingAt === null) return null;
  const p = (state.t - state.swingAt) / SWING_TIME;
  return p >= 0 && p <= 1 ? p : null;
}

export function physicsConfig(opts: { seed: number; terminalVelocity?: number }) {
  const terminalVelocity = opts.terminalVelocity ?? TERMINAL_VELOCITY;
  return {
    kind: "intentos.practice.physics",
    version: 1,
    units: "SI",
    integrator: "semi-implicit-euler",
    fixedDt: FIXED_DT,
    gravity: GRAVITY,
    terminalVelocity,
    dragK: dragK({ gravity: GRAVITY, terminalVelocity }),
    dragModel: "quadratic",
    orientation: "cork-leads-velocity",
    seed: opts.seed >>> 0,
    rng: "mulberry32",
    court: { length: COURT.length, width: COURT.width, singlesWidth: COURT.singlesHalfWidth * 2 },
    net: { postHeight: NET_POST_HEIGHT, centreHeight: NET_CENTRE_HEIGHT, x: 0 },
    hitWindow: { hitRadius: HIT_RADIUS, swingBand: SWING_BAND },
    speed: { min: SPEED_MIN, max: SPEED_MAX, steps: [...SPEEDS] },
  };
}

export type PhysicsConfig = ReturnType<typeof physicsConfig>;
