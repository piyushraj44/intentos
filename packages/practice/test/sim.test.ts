import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Artifact, CapabilityRequest } from "@intentos/contracts";
import { describe, expect, it } from "vitest";
import { generate } from "../scripts/build-runtime.mjs";
import { gamePhysicsAdapter, PhysicsConfigSchema, type PhysicsStore } from "../src/physics-adapter";
import { COURT, createState, FIXED_DT, integrate, NET_CENTRE_HEIGHT, NET_POST_HEIGHT, netHeightAt, reset, step, stepSpeed, TERMINAL_VELOCITY, type SimState } from "../src/sim";

const untilIncoming = (s: SimState) => {
  while (s.phase !== "incoming") s = step(s, {}, FIXED_DT);
  return s;
};
const runUntil = (s: SimState, pred: (s: SimState) => boolean, max = 20_000) => {
  for (let i = 0; i < max && !pred(s); i++) s = step(s, {}, FIXED_DT);
  return s;
};
const toContact = (s: SimState, offset = 0) => runUntil(untilIncoming(s), (x) => x.t >= x.contact!.t + offset - 1e-9);

describe("practice simulation", () => {
  it("a swing at the contact time with seed 42 is a hit that scores one point", () => {
    let s = toContact(createState({ seed: 42 }));
    expect(s.contact!.t).toBeCloseTo(2.4944, 3);
    s = step(s, { swing: true }, 0);
    expect(s.last.swing).toBe("hit");
    expect(s.phase).toBe("return");
    s = runUntil(s, (x) => x.phase !== "return");
    expect(s.last.result).toBe("in");
    expect(s.score).toEqual({ points: 1, misses: 0, rally: 1, best: 1, serves: 1 });
  });

  it("no swing is a miss and swinging far too early is classified as a miss", () => {
    let s = runUntil(untilIncoming(createState({ seed: 42 })), (x) => x.phase === "dead");
    expect(s.last).toMatchObject({ swing: null, result: "missed" });
    expect(s.score).toEqual({ points: 0, misses: 1, rally: 0, best: 0, serves: 1 });

    let w = untilIncoming(createState({ seed: 42 }));
    w = step(w, { swing: true }, 0);
    expect(w.last.swing).toBe("miss");
    w = runUntil(w, (x) => x.phase === "dead");
    expect(w.score.misses).toBe(1);
    expect(w.score.points).toBe(0);
  });

  it("swings just outside the window are early or late, not hits", () => {
    const early = step(toContact(createState({ seed: 42 }), -0.2), { swing: true }, 0);
    expect(early.last.swing).toBe("early");
    const late = step(toContact(createState({ seed: 42 }), 0.2), { swing: true }, 0);
    expect(late.last.swing).toBe("late");
  });

  it("reset returns the exact initial state for the same seed and speed", () => {
    let s = toContact(createState({ seed: 9 }));
    s = step(s, { swing: true }, 0);
    s = runUntil(s, (x) => x.phase === "dead");
    const r = reset(stepSpeed(s, 1));
    expect(r).toEqual(createState({ seed: 9, speed: 1.25 }));
  });

  it("quadratic drag brings a dropped shuttle to the badminton terminal velocity", () => {
    let sh = { p: [0, 30, 0] as [number, number, number], v: [0, 0, 0] as [number, number, number], dir: [0, -1, 0] as [number, number, number] };
    for (let i = 0; i < 240 * 5; i++) sh = integrate(sh, FIXED_DT);
    expect(Math.abs(sh.v[1])).toBeCloseTo(TERMINAL_VELOCITY, 2);
    let fast = { p: [0, 3, 0] as [number, number, number], v: [60, 0, 0] as [number, number, number], dir: [1, 0, 0] as [number, number, number] };
    for (let i = 0; i < 240; i++) fast = integrate(fast, FIXED_DT);
    expect(Math.hypot(...fast.v)).toBeLessThan(10);
  });

  it("the shuttle flips so the cork leads after a hit", () => {
    let s = step(toContact(createState({ seed: 42 })), { swing: true }, 0);
    expect(s.shuttle.dir[0]).toBeLessThan(0);
    s = runUntil(s, (x) => x.t > s.t + 0.3);
    expect(s.shuttle.dir[0]).toBeGreaterThan(0.5);
  });

  it("the net is 1.55 m at the posts and 1.524 m at the centre, and stops a low shot", () => {
    expect(netHeightAt(0)).toBe(NET_CENTRE_HEIGHT);
    expect(netHeightAt(COURT.halfWidth)).toBeCloseTo(NET_POST_HEIGHT, 9);
    const base = createState({ seed: 3 });
    let s: SimState = { ...base, phase: "return", timer: 0, shuttle: { p: [-1, 1.0, 0.2], v: [12, 0.5, 0], dir: [1, 0, 0] } };
    const events: string[] = [];
    for (let i = 0; i < 2000 && s.phase === "return"; i++) {
      s = step(s, {}, FIXED_DT);
      events.push(...s.events.map((e) => e.type));
    }
    expect(events).toContain("net");
    expect(s.shuttle.p[0]).toBeLessThan(0.05);
    expect(s.last.result).toBe("net");
    expect(s.score.rally).toBe(0);
  });

  it("the same seed gives identical trajectories and different seeds differ", () => {
    const trace = (seed: number) => {
      let s = createState({ seed });
      const out: number[] = [];
      for (let i = 0; i < 900; i++) {
        s = step(s, { swing: i === 600 }, 1 / 60);
        out.push(...s.shuttle.p);
      }
      return out;
    };
    expect(trace(7)).toEqual(trace(7));
    expect(trace(7)).not.toEqual(trace(8));
  });

  it("step is pure: it does not mutate its input and repeats exactly", () => {
    const s = untilIncoming(createState({ seed: 5 }));
    const frozen = JSON.parse(JSON.stringify(s));
    const deepFreeze = (o: unknown): void => {
      if (!o || typeof o !== "object") return;
      for (const v of Object.values(o)) deepFreeze(v);
      Object.freeze(o);
    };
    deepFreeze(s);
    const a = step(s, { swing: true }, 0.1);
    const b = step(s, { swing: true }, 0.1);
    expect(a).toEqual(b);
    expect(JSON.parse(JSON.stringify(s))).toEqual(frozen);
    expect(JSON.parse(JSON.stringify(a))).toEqual(a);
  });

  it("speed scales simulated time and stays within the offered steps", () => {
    const s = createState({ seed: 1, speed: 1 });
    expect(step(stepSpeed(s, 1), {}, 0.1).t).toBeCloseTo(0.125, 2);
    let slow = s;
    for (let i = 0; i < 10; i++) slow = stepSpeed(slow, -1);
    expect(slow.speed).toBe(0.5);
  });
});

describe("game.physics adapter", () => {
  const mem = (): PhysicsStore & { blobs: Map<string, Uint8Array> } => {
    const blobs = new Map<string, Uint8Array>();
    return {
      blobs,
      async put(bytes, meta) {
        const id = `mem-${blobs.size}`;
        blobs.set(id, bytes);
        const a: Artifact = { id, mediaType: meta.mediaType, bytes: bytes.byteLength, digest: id, source: meta.source, license: meta.license, attribution: meta.attribution, localPath: null, provenance: { ...meta.provenance, createdAt: "fixed" } };
        return a;
      },
      async bytes(id) {
        return blobs.get(id) ?? null;
      },
    };
  };
  const req: CapabilityRequest = { id: "r1", operation: "game.physics", outputMime: "application/json", constraints: { seed: 42 }, inputArtifactIds: [], acceptableSubstitutions: [], locality: "local_only", licenseRequirement: "redistributable", budgetInr: 0, dependsOn: [] };

  it("returns a validated JSON physics config artifact routed independently of geometry and sound", async () => {
    const store = mem();
    const a = gamePhysicsAdapter(store);
    expect(a.manifest.operations).toEqual(["game.physics"]);
    expect(a.manifest.offline).toBe(true);
    const res = await a.execute(req, [], new AbortController().signal);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.usage.remoteRequests).toBe(0);
    const v = await a.validate(res, req);
    expect(v).toEqual({ ok: true, problems: [] });
    const cfg = PhysicsConfigSchema.parse(JSON.parse(new TextDecoder().decode(store.blobs.get(res.artifacts[0]!.id)!)));
    expect(cfg.seed).toBe(42);
    expect(cfg.terminalVelocity).toBe(6.8);
    expect(cfg.net).toEqual({ postHeight: 1.55, centreHeight: 1.524, x: 0 });
  });

  it("validate rejects a tampered artifact", async () => {
    const store = mem();
    const a = gamePhysicsAdapter(store);
    const res = await a.execute(req, [], new AbortController().signal);
    if (!res.ok) throw new Error("expected ok");
    store.blobs.set(res.artifacts[0]!.id, new TextEncoder().encode(JSON.stringify({ kind: "intentos.practice.physics", gravity: 30 })));
    const v = await a.validate(res, req);
    expect(v.ok).toBe(false);
    expect(v.problems.length).toBeGreaterThan(0);
  });
});

describe("generated runtime", () => {
  it("is not stale", async () => {
    const fresh = (readFileSync(join(import.meta.dirname, "../src/runtime.generated.ts"), "utf8") === (await generate()));
    expect(fresh, "src/runtime.generated.ts is stale; run npm run build:runtime -w packages/practice").toBe(true);
  });
});
