import type { IntentBackendEnv } from "./intent-backend";

export interface Env extends IntentBackendEnv {
  AI: Ai;
  ASSETS?: Fetcher;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_KEY?: string;
}
