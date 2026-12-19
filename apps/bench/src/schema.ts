import { z } from "zod";
import {
  LAYOUTS,
  PrimaryActionSchema,
  SCHEMA_VERSION,
  ShopContentSchema,
  FlexContentSchema,
  TournamentContentSchema,
  TokensSchema,
  parseSiteSpec,
  type Domain,
  type SiteSpec,
} from "@intentos/contracts";

const CONTENT = { tournament: TournamentContentSchema, shop: ShopContentSchema, content: FlexContentSchema } as const;

export function wireSchema(domain: Domain) {
  return z.strictObject({
    title: z.string().max(80),
    tagline: z.string().max(160).nullable(),
    layout: z.enum(LAYOUTS[domain] as unknown as [string, ...string[]]),
    tokens: TokensSchema,
    primaryAction: PrimaryActionSchema,
    content: CONTENT[domain],
  });
}

export function wireJsonSchema(domain: Domain): object {
  return z.toJSONSchema(wireSchema(domain));
}

export interface HarnessFields {
  id: string;
  revision: number;
  domain: Domain;
  locked: string[];
}

export type Assembled = { ok: true; spec: SiteSpec; raw: unknown } | { ok: false; issues: string[]; raw: unknown };

export function assembleSpec(content: string, h: HarnessFields): Assembled {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch (e) {
    return { ok: false, issues: [`output is not valid JSON: ${(e as Error).message.slice(0, 160)}`], raw: null };
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) return { ok: false, issues: ["output is not a JSON object"], raw: json };
  const candidate = { schemaVersion: SCHEMA_VERSION, id: h.id, revision: h.revision, domain: h.domain, locked: h.locked, ...(json as Record<string, unknown>) };
  for (const k of ["schemaVersion", "id", "revision", "domain", "locked"] as const) (candidate as Record<string, unknown>)[k] = { schemaVersion: SCHEMA_VERSION, ...h }[k];
  const r = parseSiteSpec(candidate);
  return r.ok ? { ok: true, spec: r.spec, raw: json } : { ok: false, issues: r.issues.slice(0, 12), raw: json };
}
