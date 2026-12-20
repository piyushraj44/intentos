export type Language = "en" | "hi" | "hinglish";

export type EngineId = "cloud" | "local" | "gemini";

export interface EngineReport {
  id: EngineId;
  label: string;
  fellBack: boolean;
}

export interface Evidence {
  text: string;
  quote: string;
}

export interface XqcHit {
  id: string;
  phrase: string;
  count: number;
  meaning: string;
  meme: string;
}

export interface ClarifyQuestion {
  id: string;
  text: string;
  options: [string, string, string];
}

export interface ClarifyAnswer {
  questionId: string;
  question: string;
  answer: string;
}

export interface TokenReport {
  raw: number;
  refined: number;
  saved: number;
  savedPct: number;
  engineIn: number;
  engineOut: number;
  method: "estimate";
}

export interface KitFile {
  path: string;
  content: string;
}

export interface IntentReport {
  runId: string;
  language: Language;
  transcript: string;
  goal: string;
  said: Evidence[];
  inferred: Evidence[];
  suggested: string[];
  unknowns: string[];
  question: ClarifyQuestion | null;
  prompt: string;
  xqc: { total: number; hits: XqcHit[] };
  tokens: TokenReport;
  kit: KitFile[];
  engine: EngineReport;
}

export interface RefineRequest {
  name: string;
  transcript: string;
  answers?: ClarifyAnswer[];
  engine?: EngineId;
}

export type VoiceProvider = "elevenlabs" | "workers-ai";

export interface TranscribeResponse {
  text: string;
  language: Language;
  provider?: VoiceProvider;
}

export interface SpeakRequest {
  text: string;
}

export interface EnginesResponse {
  cloud: { available: true; label: string };
  local: { available: boolean; label: string };
  gemini: { available: boolean; label: string; via: "ai-gateway" | "direct" | null };
}

export interface LeaderboardRow {
  name: string;
  runs: number;
  xqcTotal: number;
  tokensSaved: number;
}

export interface ApiError {
  error: string;
}

export interface SignRequest {
  /** Base64 JPEG webcam frames, oldest first. */
  frames: string[];
}

export type SignConfidence = "low" | "medium" | "high";

export interface SignReading {
  reading: string;
  alternatives: string[];
  confidence: SignConfidence;
  handsVisible: boolean;
  model: string;
  via: "ai-gateway" | "direct";
}
