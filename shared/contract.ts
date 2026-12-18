export type Language = "en" | "hi" | "hinglish";

export type EngineId = "cloud" | "local";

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

export interface TranscribeResponse {
  text: string;
  language: Language;
}

export interface SpeakRequest {
  text: string;
}

export interface EnginesResponse {
  cloud: { available: true; label: string };
  local: { available: boolean; label: string };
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
