import type { SignConfidence, SignReading, SignRequest } from "../../shared/contract";
import { HttpError } from "./http";
import { extractJson } from "./intent";
import { GeminiError, geminiGenerate, geminiKey, geminiVisionModel } from "./gemini";
import type { ProviderEnv } from "./providers";

export const SIGN_SYSTEM = `You see a few webcam frames, oldest first, of one person who may be signing or gesturing to a web app.
Say what they most likely mean as a short English phrase (at most 8 words). They may use Indian Sign Language, fingerspelling, or a plain gesture such as thumbs up.
Sign recognition from still frames is unreliable. Give up to 2 other plausible readings and an honest confidence. If no hands are visible or the meaning is unclear, set reading to "" and confidence to "low".
Never describe the person's appearance.`;

export const SIGN_SCHEMA = {
  type: "object",
  properties: {
    reading: { type: "string" },
    alternatives: { type: "array", items: { type: "string" }, maxItems: 2 },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    handsVisible: { type: "boolean" },
  },
  required: ["reading", "alternatives", "confidence", "handsVisible"],
};

const CONFIDENCE: readonly SignConfidence[] = ["low", "medium", "high"];
const short = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 80) : "");

export async function readSign(env: ProviderEnv, req: SignRequest, fetchImpl: typeof fetch = fetch): Promise<SignReading> {
  if (!geminiKey(env)) throw new HttpError(503, "Sign reading needs Gemini. Set the GEMINI_API_KEY secret on the Worker.");
  let result;
  try {
    result = await geminiGenerate(
      env,
      {
        system: SIGN_SYSTEM,
        parts: [{ text: `${req.frames.length} frames follow.` }, ...req.frames.map((data) => ({ inlineData: { mimeType: "image/jpeg", data } }))],
        schema: SIGN_SCHEMA,
        maxOutputTokens: 200,
        temperature: 0,
      },
      geminiVisionModel(env),
      fetchImpl,
    );
  } catch (e) {
    if (e instanceof GeminiError) throw new HttpError(502, `Gemini could not read the frames (${e.status})`);
    throw e;
  }
  const o = (extractJson(result.text) ?? {}) as Record<string, unknown>;
  const confidence = CONFIDENCE.includes(o.confidence as SignConfidence) ? (o.confidence as SignConfidence) : "low";
  const alternatives = Array.isArray(o.alternatives) ? o.alternatives.map(short).filter(Boolean).slice(0, 2) : [];
  return { reading: short(o.reading), alternatives, confidence, handsVisible: o.handsVisible === true, model: result.model, via: result.via };
}
