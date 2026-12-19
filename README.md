# Intentos

Intentos turns a rambling spoken or typed request into a prompt a coding agent can act on. It also shows you what it understood, with an exact quote for every requirement.

**Live app:** https://intentos.piyushnitagartala.workers.dev
**Demo video:** [demo/intentos-demo.mp4](demo/intentos-demo.mp4)

## Who it is for

People who direct coding agents by talking instead of writing specs. That includes non-technical builders, people who think out loud, and people who think in Hindi or Hinglish but want an English prompt. The running example is the streamer xQc, whose voice prompts ("swarm it", "do the git thing", "we want Optimus Prime") are famous for burning tokens.

## What it does

1. You enter your name.
2. You hold the mic button and talk, or you type. English, Hindi and Hinglish all work.
3. Intentos returns:
   - **The prompt.** English, ready to paste into Claude Code, Cursor or any coding agent.
   - **An intent report** in four groups: what you said, what it inferred, what it suggests, and what it does not know. Every "said" and "inferred" item carries an exact quote from your transcript. The Worker drops any item whose quote is not in the transcript. A symptom such as "it crashed" never becomes a required fix. Fixes go under suggestions.
   - **One clarifying question** when something material is unclear. You answer with option A, B or C. Option D reads the question aloud with Deepgram Aura-2 and takes a spoken answer. You never type an answer.
   - **A token meter.** Tokens in your words against tokens in the prompt, plus what Intentos itself spent. All counts are estimates.
   - **An xQc counter.** Code, not the model, detects seven slang phrases and turns each into a real agent instruction. "Swarm" becomes parallel subagents. "Gauntlet loop" becomes iterate and verify against the reference. Each hit smashes a sticker on screen.
   - **A kit.** `AGENTS.md`, `skills.md` and `mcp.example.json` to drop into a project. No keys are generated.
4. **Two engines.** Cloud is Qwen 3.8 27B on Workers AI. Local is our fine-tuned Qwen3-4B, served from a laptop through a Cloudflare Tunnel. If the laptop is offline, Cloud answers and the result says so.
5. **A leaderboard** shows runs, xQc phrases and tokens saved per name.

Transcripts and prompts are not stored. Only counts are logged.

## Measured results

Measured on 36 held-out test cases: 18 English, 12 Hinglish and 6 Hindi. Full method and caveats are in [finetune/RESULTS.md](finetune/RESULTS.md).

| Metric | Stock Qwen3-4B | Fine-tuned Qwen3-4B | Qwen 3.8 27B (Cloud) |
|---|---|---|---|
| Valid output first try | 88.9% | 88.9% | 100% |
| Quote recall vs reference | 0.000 | 0.623 | 0.922 |
| xQc instructions missed | 50.0% | 21.4% | 14.3% |
| Tokens saved on long rambles (10 cases) | 39.8% | 58.3% | 47.9% |
| Prompt length vs reference (median) | 1.11x | 0.62x | 1.04x |
| Mean latency | 9.5 s | 5.8 s | 15.9 s |

- **Cloud is the default.** It is the most faithful engine.
- **Fine-tuning helped a lot.** The stock 4B produced a report the guard could not use. The fine-tuned 4B fixed that and halved the missed xQc instructions.
- **The fine-tuned 4B still drops content.** Its prompts are a median 0.62x the reference length. Some of its bigger token saving comes from leaving things out. In one live run it also read "we want Optimus Prime" as a request to build a robot.
- **Short asks get longer.** A two-word ask such as "Fix login." gains the missing pieces, so token savings come from long rambles, not short asks.

See [docs/NOVELTY.md](docs/NOVELTY.md) for an honest comparison with existing tools. The part we found nowhere else is the quote-grounded intent report.

## How it works

```
Browser (React)                    Cloudflare Worker                       Models and data
---------------                    -----------------                       ---------------
mic (MediaRecorder) --audio-----> POST /api/transcribe ----------------> Workers AI: whisper-large-v3-turbo
textarea / samples  --request---> POST /api/refine
                                    |- xQc lexicon (code)
                                    |- intent extraction, engine = cloud -> Workers AI: qwen3.8-27b
                                    |                       engine = local -> Cloudflare Tunnel -> fine-tuned Qwen3-4B (mlx-lm)
                                    |- quote guard, retry, safe fallback
                                    |- token count, kit
                                    '- log counts ---------------------> Supabase `runs`
option D            --question--> POST /api/speak --------------------> Workers AI: aura-2-en
engine switch       -------------> GET /api/engines (probes the tunnel)
leaderboard         -------------> GET /api/leaderboard ---------------> Supabase `runs`
```

One Worker serves the API and the built web app from the same origin. The browser never holds a key.

| Path | What |
|---|---|
| `web/` | Vite + React + TypeScript app, built to `web/dist` |
| `worker/` | Cloudflare Worker: routes, engine, guards, 89 tests |
| `shared/contract.ts` | API types used by both sides |
| `supabase/schema.sql` | `runs` table with row level security |
| `finetune/` | Training data, dataset builder, LoRA config, comparison script, results |
| `fixtures/` | Sample transcripts: two original xQc-style rants and one Hinglish request |
| `docs/` | Spec, novelty check, first engine evaluation |

## Run it locally

You need Node 22 or newer and a free Cloudflare account. Workers AI runs remotely even in local dev.

```sh
cd web && npm install && npm run build
cd ../worker && npm install && npx wrangler login
npm run dev          # http://localhost:8787
```

To work on the UI with no backend, run `npm run dev:mock` in `web/`. The mock is never part of the production build.

## Deploy on free tiers

1. **Supabase.** Create a project and run [supabase/schema.sql](supabase/schema.sql) in the SQL editor. It is safe to run twice.
2. **Cloudflare.** From `worker/`:
   ```sh
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_KEY
   cd ../web && npm run build && cd ../worker
   npx wrangler deploy
   ```
3. **Local engine (optional).** On an Apple Silicon Mac, set up the model as described in [finetune/RESULTS.md](finetune/RESULTS.md), then run `finetune/serve.sh`. It starts `mlx_lm.server`, opens a Cloudflare Quick Tunnel and points the Worker at it. Press Ctrl-C to stop. The Worker then falls back to Cloud.

The Workers AI free allowance is 10,000 neurons a day. A Cloud refine costs about 170 neurons, so the free plan covers about 59 refines a day. Local refines cost no neurons.

## Built with

**Libraries and tools:** React 19, Vite, TypeScript, Wrangler, Vitest, `gpt-tokenizer` (cl100k), `mlx-lm` 0.32.2, `cloudflared`, Playwright (used to test the UI and record the demo; not an app dependency), ffmpeg (video conversion).

**Platforms and APIs:** Cloudflare Workers, Workers static assets, Workers AI, Cloudflare Tunnel, Supabase (Postgres and PostgREST), Hugging Face (model download), browser MediaRecorder, getUserMedia, Clipboard and Audio APIs.

**Models**
- `@cf/qwen/qwen3.8-27b` on Workers AI for intent extraction (Cloud engine).
- `Qwen/Qwen3-4B-Instruct-2507`, 4-bit MLX build, with our LoRA adapter (Local engine).
- `@cf/openai/whisper-large-v3-turbo` for speech to text.
- `@cf/deepgram/aura-2-en` for text to speech.
- `@cf/google/gemma-4-26b-a4b-it` was tested as a comparison only.

**AI coding tools:** Claude Code with Claude Fable 5.2 and Claude Opus 5.5. They wrote the code, the training data and the docs, under review.

## Limits

- Token counts are estimates from a general-purpose tokenizer. Your agent may count differently.
- The question is read aloud in English only.
- The xQc lexicon is a fixed list of seven phrases.
- The Local engine needs the laptop to be on and online.
- The test set has 36 cases. It shows large gaps between models, not small ones.

## Credits

The xQc material is affectionate parody. The samples are original rants in his style, not transcripts. The sticker in `web/public/xqc.png` uses a photo of xQc shared with his permission, captioned "Your job is to execute the code. My job is to write slop prompts."
