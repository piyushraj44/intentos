const enc = new TextEncoder();

export function randomToken(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(s: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;
export const ROOM_RE = /^[A-Za-z0-9_-]{22}$/;
export const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

export const API_HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: API_HEADERS });
}

export function fail(status: number, code: string, error: string, extra: Record<string, unknown> = {}): Response {
  return json({ error, code, ...extra }, status);
}

export function originAllowed(request: Request, allowed: string | undefined): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const self = new URL(request.url).origin;
  if (origin === self) return true;
  return (allowed ?? "").split(",").map((s) => s.trim()).filter(Boolean).includes(origin);
}

export function bearer(request: Request): string | null {
  const h = request.headers.get("authorization") ?? "";
  const m = /^Bearer ([A-Za-z0-9_-]{32,64})$/.exec(h);
  return m ? m[1]! : null;
}

export async function readJsonLimited(request: Request, max: number): Promise<{ ok: true; value: unknown } | { ok: false; res: Response }> {
  const len = Number(request.headers.get("content-length") ?? "0");
  if (len > max) return { ok: false, res: fail(413, "too_large", "Request is too large.") };
  const ct = request.headers.get("content-type") ?? "";
  if (!ct.startsWith("application/json")) return { ok: false, res: fail(415, "bad_type", "Send JSON.") };
  const buf = await request.arrayBuffer();
  if (buf.byteLength > max) return { ok: false, res: fail(413, "too_large", "Request is too large.") };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { ok: false, res: fail(400, "bad_json", "Request is not valid JSON.") };
  }
}
