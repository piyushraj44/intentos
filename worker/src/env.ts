import type { PlaytestEnv } from "@intentos/edge";
import type { IntentBackendEnv } from "./intent-backend";

export interface Env extends IntentBackendEnv, PlaytestEnv {
  AI: Ai;
  ASSETS: Fetcher;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_KEY?: string;
}
