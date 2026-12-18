import type { Language, TranscribeResponse } from "../../shared/contract";
import { HttpError } from "./http";
import { detectLanguage } from "./language";
import type { AiRun } from "./intent";

export const STT_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const TTS_MODEL = "@cf/deepgram/aura-2-en";

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode(...bytes.subarray(i, i + step));
  return btoa(bin);
}

export function resolveLanguage(text: string, whisperLanguage: string | undefined): Language {
  const fromText = detectLanguage(text);
  if (fromText !== "en") return fromText;
  return whisperLanguage === "hi" ? "hinglish" : "en";
}

interface WhisperOutput {
  text?: string;
  transcription_info?: { language?: string };
}

export async function transcribe(run: AiRun, audio: Uint8Array): Promise<TranscribeResponse> {
  if (audio.byteLength === 0) throw new HttpError(400, "Audio body is empty");
  const out = (await run(STT_MODEL, { audio: toBase64(audio) })) as WhisperOutput;
  const text = (out.text ?? "").trim();
  return { text, language: resolveLanguage(text, out.transcription_info?.language) };
}

export async function speak(run: AiRun, text: string): Promise<ReadableStream | Uint8Array> {
  const out = await run(TTS_MODEL, { text });
  if (out instanceof ReadableStream || out instanceof Uint8Array) return out;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  throw new Error("Unexpected text-to-speech output");
}
