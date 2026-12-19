export const LIMITS = {
  roomTtlMinutes: 30,
  maxSessions: 24,
  joinBurst: 8,
  joinWindowMs: 10_000,
  maxEventsPerRequest: 40,
  maxEventsPerSession: 600,
  maxEventsPerRoom: 6_000,
  maxNotesPerSession: 5,
  maxNotesPerRoom: 60,
  noteGapMs: 6_000,
  noteMaxChars: 280,
  maxAiCallsPerRoom: 12,
  maxRevisions: 20,
  maxBodyBytes: 16 * 1024,
  maxSpecBytes: 64 * 1024,
  maxWsMessageBytes: 2 * 1024,
  maxPathSteps: 24,
  maxActionsPerAttempt: 40,
  aiTimeoutMs: 15_000,
} as const;

export const BASE_PATH = "/playtest/" as const;
