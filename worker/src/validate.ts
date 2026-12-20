import type { ClarifyAnswer, EngineId, RefineRequest, SignRequest, SpeakRequest } from "../../shared/contract";
import { HttpError } from "./http";

export const LIMITS = {
  refineBodyBytes: 32 * 1024,
  speakBodyBytes: 4 * 1024,
  audioBytes: 10 * 1024 * 1024,
  nameChars: 40,
  transcriptChars: 4000,
  answers: 3,
  answerChars: 300,
  speakChars: 300,
  signBodyBytes: 1536 * 1024,
  signFrames: 6,
  signFrameChars: 300 * 1024,
} as const;

const ENGINES: readonly EngineId[] = ["cloud", "local", "rules", "gemini"];

const CONTROL = /[\u0000-\u001F\u007F]/g;

function obj(v: unknown): Record<string, unknown> {
  if (v == null || typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "Body must be a JSON object");
  return v as Record<string, unknown>;
}

function boundedString(v: unknown, field: string, max: number): string {
  if (typeof v !== "string") throw new HttpError(400, `${field} must be a string`);
  if (!v.trim()) throw new HttpError(400, `${field} must not be empty`);
  if ([...v].length > max) throw new HttpError(400, `${field} is too long (max ${max} characters)`);
  return v;
}

export function parseRefineRequest(body: unknown): RefineRequest {
  const b = obj(body);
  const name = boundedString(b.name, "name", LIMITS.nameChars).replace(CONTROL, "").trim();
  if (!name) throw new HttpError(400, "name must not be empty");
  const transcript = boundedString(b.transcript, "transcript", LIMITS.transcriptChars);
  const req: RefineRequest = { name, transcript };
  if (b.answers !== undefined) {
    if (!Array.isArray(b.answers)) throw new HttpError(400, "answers must be an array");
    if (b.answers.length > LIMITS.answers) throw new HttpError(400, `answers has too many items (max ${LIMITS.answers})`);
    req.answers = b.answers.map((a, i): ClarifyAnswer => {
      const o = obj(a);
      return {
        questionId: boundedString(o.questionId, `answers[${i}].questionId`, 40).trim(),
        question: boundedString(o.question, `answers[${i}].question`, LIMITS.answerChars).trim(),
        answer: boundedString(o.answer, `answers[${i}].answer`, LIMITS.answerChars).trim(),
      };
    });
  }
  if (b.engine !== undefined) {
    if (!ENGINES.includes(b.engine as EngineId)) throw new HttpError(400, 'engine must be "cloud", "local", "rules" or "gemini"');
    req.engine = b.engine as EngineId;
  }
  return req;
}

export function parseSpeakRequest(body: unknown): SpeakRequest {
  const b = obj(body);
  return { text: boundedString(b.text, "text", LIMITS.speakChars).trim() };
}

export function audioContentType(req: Request): "audio/webm" | "audio/wav" {
  const type = (req.headers.get("content-type") ?? "").toLowerCase().split(";")[0]!.trim();
  if (type === "audio/webm") return "audio/webm";
  if (type === "audio/wav" || type === "audio/wave" || type === "audio/x-wav") return "audio/wav";
  throw new HttpError(415, "Content-Type must be audio/webm or audio/wav");
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export function parseSignRequest(body: unknown): SignRequest {
  const b = obj(body);
  if (!Array.isArray(b.frames) || b.frames.length === 0 || b.frames.length > LIMITS.signFrames) {
    throw new HttpError(400, `frames must be an array of 1 to ${LIMITS.signFrames} base64 JPEG images`);
  }
  const frames = b.frames.map((f, i) => {
    if (typeof f !== "string" || f.length === 0 || f.length > LIMITS.signFrameChars || !BASE64.test(f)) {
      throw new HttpError(400, `frames[${i}] must be base64 JPEG data under ${LIMITS.signFrameChars} characters, without a data: prefix`);
    }
    return f;
  });
  return { frames };
}
