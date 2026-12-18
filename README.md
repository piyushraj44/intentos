# Intentos

Intentos turns a rambling spoken or typed request into a prompt a coding agent can act on, and shows you what it understood.

**Live app:** `TODO: live link`
**Demo video:** `TODO: demo video link`

## Who it is for

People who direct coding agents by talking, not by writing specs. That includes non-technical builders, people who think out loud, and people who think in Hindi or Hinglish but want an English prompt for their agent.

## What it does

1. You enter your name.
2. You hold the mic button and talk, or you type. English, Hindi and Hinglish all work.
3. Intentos returns:
   - **The prompt**, in English, ready to paste into a coding agent.
   - **An intent report** in four groups: what you said, what I inferred, what I suggest, what I don't know. Every "said" and "inferred" item carries a verbatim quote from your transcript. Items whose quote is not in the transcript are dropped.
   - **One clarifying question** when something material is unclear, with options A, B and C. Option D reads the question aloud and takes a spoken answer. You never have to type an answer.
   - **A token meter**: tokens in your words versus the refined prompt, and what Intentos itself spent. All counts are estimates.
   - **An xQc counter**: streamer slang such as "swarm", "do the git thing" or "gauntlet loop" is detected by code and translated into a concrete agent instruction. Each hit smashes a sticker on screen. This is affectionate parody of public clips.
   - **A kit**: `AGENTS.md`, `skills.md` and `mcp.example.json` to drop into a project. No keys are generated.
4. A leaderboard shows runs, xQc phrases and estimated tokens saved per name.

Transcripts and prompts are not stored. Only counts are logged.

See [docs/SPEC.md](docs/SPEC.md) for the full spec and [docs/NOVELTY.md](docs/NOVELTY.md) for an honest comparison with existing tools.

## How it works

```
Browser (React)                       Cloudflare Worker                      Services
---------------                       -----------------                      --------
mic (MediaRecorder) --audio bytes--> POST /api/transcribe --> Workers AI: whisper-large-v3-turbo
textarea / samples  --RefineRequest> POST /api/refine
                                        |- xQc lexicon (code, not model)
                                        |- intent extraction --> Workers AI: qwen3-30b-a3b-fp8
                                        |- quote check, token count, kit
                                        '- log counts -------> Supabase `runs` (service key)
option D            --question text-> POST /api/speak -----> Workers AI: aura-2-en
leaderboard         ---------------> GET /api/leaderboard --> Supabase `runs`
```

One Worker serves both the API and the built web app from the same origin. The browser never holds a key. API types are shared between both sides in [shared/contract.ts](shared/contract.ts).

| Path | What |
|---|---|
| `web/` | Vite + React + TypeScript app, built to `web/dist` |
| `worker/` | Cloudflare Worker: routes, engine, tests |
| `shared/contract.ts` | API types used by both |
| `supabase/schema.sql` | `runs` table, row level security, leaderboard view |
| `fixtures/` | Sample transcripts: two real xQc clips and one Hinglish request |
| `docs/` | Spec and novelty check |

## Run it locally

Requirements: Node 22 or newer, npm, and a free Cloudflare account (Workers AI runs remotely even in local dev).

```sh
# 1. Build the web app
cd web
npm install
npm run build

# 2. Run the Worker, which serves web/dist and the API
cd ../worker
npm install
npx wrangler login
npm run dev          # http://localhost:8787
```

For UI work, run the web dev server against the Worker:

```sh
cd web
npm run dev          # http://localhost:5173, proxies /api to http://localhost:8787
```

To work on the UI with no backend at all, use the dev-only mock API. It returns a realistic report, a question and xQc hits. It is never part of the production build.

```sh
cd web
npm run dev:mock
```

Supabase is optional. Without it, runs are not logged and the leaderboard is empty.

## Deploy on free tiers

1. **Supabase** (free plan). Create a project. Open the SQL editor and run [supabase/schema.sql](supabase/schema.sql). It is safe to run twice. Copy the project URL and the service role (secret) key.
2. **Cloudflare Workers + Workers AI** (free plan). From `worker/`:
   ```sh
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   cd ../web && npm run build && cd ../worker
   npx wrangler deploy
   ```
   For local dev, put the same two values in `worker/.dev.vars`. That file is git-ignored. Never commit keys.

The Workers AI free allowance is 10,000 neurons a day. Text to speech is used only for the short clarifying question to stay inside it.

## Built with

**Libraries and tools**
- React 19, React DOM
- Vite, `@vitejs/plugin-react`
- TypeScript
- Wrangler (Cloudflare CLI)
- Vitest (Worker tests)
- `gpt-tokenizer` (cl100k_base, used for token estimates)
- Playwright (used during development to drive the UI and take screenshots; not a dependency of the app)

**Platforms and APIs**
- Cloudflare Workers, Workers static assets, Workers AI
- Supabase (Postgres, PostgREST API)
- Browser APIs: MediaRecorder, getUserMedia, Clipboard, Audio

**Models** (all on Cloudflare Workers AI, no fine-tuning)
- `@cf/qwen/qwen3-30b-a3b-fp8` for intent extraction
- `@cf/openai/whisper-large-v3-turbo` for speech to text
- `@cf/deepgram/aura-2-en` for text to speech

**AI coding tools**
- Claude Code, with Claude Fable 5.2 and Claude Opus 5.5

## Limits

- Token counts are estimates from a general-purpose tokenizer. Your agent's tokenizer may count differently.
- The clarifying question is read aloud in English only.
- The xQc lexicon is a fixed list. It matches small variations, not every possible phrasing.
- No accuracy figures are claimed here. Nothing in this README has been benchmarked.

## Credits

The xQc material is affectionate parody of public stream clips. The sticker image in `web/public/xqc.png` is a placeholder until replaced.
