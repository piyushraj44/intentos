import type { Adapter, AdapterManifest, Artifact, CapabilityRequest, ExecuteResult, Operation } from "@intentos/contracts";
import { createHash } from "node:crypto";
import { z } from "zod";
import { physicsConfig, TERMINAL_VELOCITY } from "./sim";

export const PhysicsConfigSchema = z.strictObject({
  kind: z.literal("intentos.practice.physics"),
  version: z.literal(1),
  units: z.literal("SI"),
  integrator: z.literal("semi-implicit-euler"),
  fixedDt: z.number().positive().max(0.05),
  gravity: z.number().min(9).max(10.5),
  terminalVelocity: z.number().min(4).max(10),
  dragK: z.number().positive().max(1),
  dragModel: z.literal("quadratic"),
  orientation: z.literal("cork-leads-velocity"),
  seed: z.number().int().nonnegative().max(0xffffffff),
  rng: z.literal("mulberry32"),
  court: z.strictObject({ length: z.number().min(13).max(14), width: z.number().min(5.9).max(6.2), singlesWidth: z.number().min(5).max(5.3) }),
  net: z.strictObject({ postHeight: z.number().min(1.5).max(1.6), centreHeight: z.number().min(1.5).max(1.6), x: z.literal(0) }),
  hitWindow: z.strictObject({ hitRadius: z.number().positive().max(2), swingBand: z.number().positive().max(5) }),
  speed: z.strictObject({ min: z.number().positive(), max: z.number().positive(), steps: z.array(z.number().positive()).min(1).max(12) }),
});

export interface PhysicsStore {
  put(bytes: Uint8Array, meta: { mediaType: string; source: string; license: string; attribution: string | null; provenance: { adapterId: string; operation: Operation | "import"; inputDigest: string } }): Promise<Artifact>;
  bytes(id: string): Promise<Uint8Array | null>;
}

export const PHYSICS_MEDIA_TYPE = "application/vnd.intentos.physics+json";

export const PHYSICS_MANIFEST: AdapterManifest = {
  id: "game-physics.practice-sim",
  provider: "IntentOS practice simulation",
  version: "0.1.0",
  operations: ["game.physics"],
  inputTypes: [],
  outputTypes: [PHYSICS_MEDIA_TYPE],
  transport: "library",
  platforms: ["any"],
  offline: true,
  attribution: null,
  license: "original",
  authorizationScopes: [],
  price: { costClass: "free_local", amountInr: 0, source: "runs on this device", checkedAt: null, expiresAt: null },
  dataDestinations: [],
  timeoutMs: 2_000,
  fallbackIds: [],
};

const usage = (wallMs: number) => ({ wallMs: Math.round(wallMs), modelRequests: 0, remoteRequests: 0, feeInr: 0, tokensIn: null, tokensOut: null });

export function buildPhysicsArtifact(req: Pick<CapabilityRequest, "constraints">): { config: z.infer<typeof PhysicsConfigSchema>; bytes: Uint8Array } {
  const seedRaw = req.constraints.seed;
  const tvRaw = req.constraints.terminalVelocity;
  const seed = typeof seedRaw === "number" && Number.isFinite(seedRaw) ? Math.trunc(Math.abs(seedRaw)) >>> 0 : 1;
  const terminalVelocity = typeof tvRaw === "number" && Number.isFinite(tvRaw) ? Math.min(10, Math.max(4, tvRaw)) : TERMINAL_VELOCITY;
  const config = PhysicsConfigSchema.parse(physicsConfig({ seed, terminalVelocity }));
  return { config, bytes: new TextEncoder().encode(JSON.stringify(config)) };
}

export function gamePhysicsAdapter(store: PhysicsStore): Adapter {
  return {
    manifest: PHYSICS_MANIFEST,
    probe: async () => ({ available: true, detail: "deterministic simulation in code, no engine download" }),
    estimate: async () => PHYSICS_MANIFEST.price,
    async execute(req, inputs, signal): Promise<ExecuteResult> {
      const t0 = performance.now();
      signal.throwIfAborted();
      if (req.operation !== "game.physics") return { ok: false, error: `unsupported operation ${req.operation}`, usage: usage(performance.now() - t0), retryable: false, ambiguousBilling: false };
      const { bytes } = buildPhysicsArtifact(req);
      const art = await store.put(bytes, {
        mediaType: PHYSICS_MEDIA_TYPE,
        source: `${PHYSICS_MANIFEST.provider} ${PHYSICS_MANIFEST.version}`,
        license: PHYSICS_MANIFEST.license,
        attribution: null,
        provenance: { adapterId: PHYSICS_MANIFEST.id, operation: "game.physics", inputDigest: createHash("sha256").update(JSON.stringify({ constraints: req.constraints, inputs: inputs.map((a) => a.digest) })).digest("hex") },
      });
      return { ok: true, artifacts: [art], usage: usage(performance.now() - t0), limitations: ["analytic drag model; no rigid-body engine"] };
    },
    async validate(result) {
      if (!result.ok) return { ok: false, problems: [result.error] };
      const problems: string[] = [];
      for (const a of result.artifacts) {
        const bytes = await store.bytes(a.id);
        if (!bytes) {
          problems.push(`missing ${a.id}`);
          continue;
        }
        try {
          const parsed = PhysicsConfigSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
          if (!parsed.success) problems.push(...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));
        } catch (err) {
          problems.push((err as Error).message);
        }
      }
      return { ok: problems.length === 0, problems };
    },
    cancel: async () => undefined,
    dispose: async () => undefined,
  };
}
