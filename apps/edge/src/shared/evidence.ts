import type { AttemptView, Metrics, SessionView } from "./api.ts";

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round((s[m - 1]! + s[m]!) / 2);
}

export function extraClicks(a: AttemptView): number {
  const taps = a.actions + a.misses;
  return a.outcome === "success" ? Math.max(0, taps - 1) : taps;
}

export function metrics(attempts: AttemptView[]): Metrics {
  const counted = attempts.filter((a) => a.outcome !== "open" || a.actions + a.misses > 0);
  const successes = counted.filter((a) => a.outcome === "success");
  const extra = counted.reduce((s, a) => s + extraClicks(a), 0);
  return {
    sessions: new Set(counted.map((a) => a.session)).size,
    attempts: counted.length,
    successes: successes.length,
    gaveUp: counted.filter((a) => a.outcome === "gave_up").length,
    abandoned: counted.filter((a) => a.outcome === "abandoned").length,
    open: counted.filter((a) => a.outcome === "open").length,
    misses: counted.reduce((s, a) => s + a.misses, 0),
    extraClicks: extra,
    extraClicksPerAttempt: counted.length ? Math.round((extra / counted.length) * 100) / 100 : null,
    medianSuccessMs: median(successes.map((a) => a.durationMs ?? 0)),
  };
}

export function isRepeat(session: SessionView, rev: number, attempts: AttemptView[]): boolean {
  return attempts.some((a) => a.session === session.id && a.rev < rev);
}

export function splitByRepeat(attempts: AttemptView[], sessions: SessionView[], revs: number[]) {
  const inRevs = attempts.filter((a) => revs.includes(a.rev));
  const firstRev = Math.min(...revs);
  const repeatIds = new Set(sessions.filter((s) => attempts.some((a) => a.session === s.id && a.rev < firstRev)).map((s) => s.id));
  const first = inRevs.filter((a) => !repeatIds.has(a.session));
  const repeat = inRevs.filter((a) => repeatIds.has(a.session));
  return { all: metrics(inRevs), firstTime: metrics(first), repeat: metrics(repeat) };
}

export function sampleLabel(sessions: number): string {
  if (sessions === 0) return "No testers yet";
  if (sessions === 1) return "One person: anecdotal";
  if (sessions < 10) return `${sessions} people: too few for a statistical claim`;
  return `${sessions} people: still a small sample, no causal claim`;
}
