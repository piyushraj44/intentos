import type {
  ApiError,
  EnginesResponse,
  IntentReport,
  LeaderboardRow,
  RefineRequest,
  SignReading,
  SignRequest,
  SpeakRequest,
  TranscribeResponse,
} from "../../shared/contract";

async function errorFrom(res: Response): Promise<Error> {
  try {
    const body = (await res.json()) as Partial<ApiError>;
    if (body.error) return new Error(body.error);
  } catch {
    /* non-JSON error body */
  }
  return new Error(`Request failed (${res.status})`);
}

async function call(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  if (!res.ok) throw await errorFrom(res);
  return res;
}

export async function refine(req: RefineRequest): Promise<IntentReport> {
  const res = await call("/api/refine", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  return res.json();
}

export async function transcribe(audio: Blob): Promise<TranscribeResponse> {
  const res = await call("/api/transcribe", {
    method: "POST",
    headers: { "content-type": audio.type || "audio/webm" },
    body: audio,
  });
  return res.json();
}

export async function readSign(req: SignRequest): Promise<SignReading> {
  const res = await call("/api/sign", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  return res.json();
}

export async function speak(req: SpeakRequest): Promise<Blob> {
  const res = await call("/api/speak", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
  });
  return res.blob();
}

export async function leaderboard(): Promise<LeaderboardRow[]> {
  const res = await call("/api/leaderboard");
  return res.json();
}

export async function engines(): Promise<EnginesResponse> {
  const res = await call("/api/engines");
  return res.json();
}
