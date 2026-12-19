import { CATEGORIES, type Category, type Lang } from "./taxonomy.ts";

export const EMBED_MODEL = "@cf/baai/bge-m3" as const;
export const EMBED_DIMS = 1024;
export const MAX_BATCH = 4;

export interface AnchorEntry {
  category: Category;
  role: "positive" | "contrast";
  text: string;
  lang: Lang;
  vector: Float32Array;
}

export interface Thresholds {
  minBest: number;
  minMargin: number;
  contrastGap: number;
}

export interface AnchorSet {
  model: string;
  taxonomyVersion: string;
  generatedAt: string;
  dims: number;
  thresholds: Thresholds;
  entries: AnchorEntry[];
}

export interface AnchorFile {
  model: string;
  taxonomyVersion: string;
  generatedAt: string;
  dims: number;
  pooling: string;
  provenance: string;
  usage: { inputTokens: number; neurons: number; calls: number };
  thresholds: Thresholds;
  calibration: string;
  entries: { category: Category; role: "positive" | "contrast"; text: string; lang: Lang; f32: string }[];
}

export function decodeF32(b64: string): Float32Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

export function encodeF32(v: ArrayLike<number>): string {
  const f = Float32Array.from(v as ArrayLike<number>);
  const bytes = new Uint8Array(f.buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

export function loadAnchors(file: AnchorFile): AnchorSet {
  if (file.model !== EMBED_MODEL || file.dims !== EMBED_DIMS) throw new Error("anchor file does not match the embedding model");
  const entries = file.entries.map((e) => {
    const vector = l2normalise(decodeF32(e.f32));
    if (vector.length !== file.dims) throw new Error("anchor vector has wrong dimensions");
    return { category: e.category, role: e.role, text: e.text, lang: e.lang, vector };
  });
  return { model: file.model, taxonomyVersion: file.taxonomyVersion, generatedAt: file.generatedAt, dims: file.dims, thresholds: file.thresholds, entries };
}

export function l2normalise(v: ArrayLike<number>): Float32Array {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i]! * v[i]!;
  const n = Math.sqrt(s);
  const out = new Float32Array(v.length);
  if (!(n > 0)) return out;
  for (let i = 0; i < v.length; i++) out[i] = v[i]! / n;
  return out;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

export type EmbedValidation = { ok: true; vectors: Float32Array[]; inputTokens: number | null; neurons: number | null } | { ok: false; reason: string };

export function validateEmbedResponse(raw: unknown, expectedCount: number): EmbedValidation {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "response is not an object" };
  const r = raw as { data?: unknown; shape?: unknown; meta?: { cost_metric_name_1?: unknown; cost_metric_value_1?: unknown; neurons?: unknown } };
  if (!Array.isArray(r.data)) return { ok: false, reason: "response has no data array" };
  if (r.data.length !== expectedCount) return { ok: false, reason: `expected ${expectedCount} vectors, got ${r.data.length}` };
  if (Array.isArray(r.shape) && (r.shape[0] !== expectedCount || r.shape[1] !== EMBED_DIMS)) return { ok: false, reason: "shape does not match data" };
  const vectors: Float32Array[] = [];
  for (const row of r.data) {
    if (!Array.isArray(row) || row.length !== EMBED_DIMS) return { ok: false, reason: "vector has wrong dimensions" };
    for (const x of row) if (typeof x !== "number" || !Number.isFinite(x)) return { ok: false, reason: "vector has a non-finite value" };
    const v = l2normalise(row as number[]);
    if (v.every((x) => x === 0)) return { ok: false, reason: "vector is all zeros" };
    vectors.push(v);
  }
  const meta = r.meta ?? {};
  const inputTokens = meta.cost_metric_name_1 === "input_tokens" && typeof meta.cost_metric_value_1 === "number" ? meta.cost_metric_value_1 : null;
  const neurons = typeof meta.neurons === "number" && Number.isFinite(meta.neurons) ? meta.neurons : null;
  return { ok: true, vectors, inputTokens, neurons };
}

export interface Match {
  category: Category;
  score: number;
  example: string;
  exampleLang: Lang;
}

export type ClassifyStatus = "matched" | "no_issue" | "abstain";
export type AbstainReason = "out_of_domain" | "low_margin" | "contrast";

export interface Classification {
  status: ClassifyStatus;
  category: Category | null;
  reason: AbstainReason | null;
  best: Match;
  runnerUp: Match;
  contrast: { score: number; example: string } | null;
}

export function rankCategories(vec: Float32Array, anchors: Pick<AnchorSet, "entries">, exclude?: (e: AnchorEntry) => boolean): Match[] {
  const best = new Map<Category, Match>();
  for (const e of anchors.entries) {
    if (e.role !== "positive" || exclude?.(e)) continue;
    const score = cosine(vec, e.vector);
    const cur = best.get(e.category);
    if (!cur || score > cur.score) best.set(e.category, { category: e.category, score, example: e.text, exampleLang: e.lang });
  }
  return CATEGORIES.map((c) => best.get(c)).filter((m): m is Match => !!m).sort((a, b) => b.score - a.score);
}

export function classifyVector(vec: Float32Array, anchors: Pick<AnchorSet, "entries">, t: Thresholds, exclude?: (e: AnchorEntry) => boolean): Classification {
  const ranked = rankCategories(vec, anchors, exclude);
  const best = ranked[0]!;
  const runnerUp = ranked[1]!;
  let contrast: Classification["contrast"] = null;
  for (const e of anchors.entries) {
    if (e.role !== "contrast" || e.category !== best.category || exclude?.(e)) continue;
    const score = cosine(vec, e.vector);
    if (!contrast || score > contrast.score) contrast = { score, example: e.text };
  }
  const base = { best, runnerUp, contrast };
  if (best.score < t.minBest) return { ...base, status: "abstain", category: null, reason: "out_of_domain" };
  if (best.score - runnerUp.score < t.minMargin) return { ...base, status: "abstain", category: null, reason: "low_margin" };
  if (contrast && contrast.score >= best.score - t.contrastGap) return { ...base, status: "abstain", category: null, reason: "contrast" };
  if (best.category === "unrelated") return { ...base, status: "no_issue", category: "unrelated", reason: null };
  return { ...base, status: "matched", category: best.category, reason: null };
}
