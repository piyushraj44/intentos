# Handover (paused 2026-12-19)

Use this to pick the work up again. The overall state is in `IMPLEMENTATION_STATUS.md`. This file covers what an agent or person continuing needs that the code does not show.

## Where things are
- **One repo.** `~/Desktop/Projects/intentos`, at github.com/piyushraj44/intentos, on `main`. Everything is pushed. `~/Desktop/Projects/intentos-os` is the old staging copy, merged in with history. Do not work there.
- **Live Worker.** `intentos` at https://intentos.piyushnitagartala.workers.dev. It serves the voice refiner at `/` and Playtest at `/playtest/`.
  - Deploy with `npm run edge:deploy`.
  - The Playtest access code is the Cloudflare secret `OPERATOR_CODE`. The local copy is `INTENTOS_OPERATOR_CODE` in `.env`, which is gitignored. Never print it.
- **Local model.** Ollama 0.40.24 on 127.0.0.1:11434 with `qwen3.5:4b`. Start it with `ollama serve` if it is not running.
- **Refiner's local engine.** A background `finetune/serve.sh` process (mlx_lm.server on 8088 plus a cloudflared Quick Tunnel) may still be running, or may have stopped when this session ended. It is optional. When it is down, the refiner falls back to Cloud.

## Rules the user set
- **Stay in this repo.** All IntentOS work goes here; do not create a new repo. Pushes and deploys to this repo are approved.
- **Commits.** Small, with one-line messages, ending with the Co-Authored-By trailer.
- **The xQc sticker** stays in the refiner only. IntentOS has no likeness.
- **Never fabricate** results, users or numbers. Keep negative results.
- **Hackathon rules.** HackDay TIU requires event work from 12:00 to 16:00 on 20 Dec, in a repo created after 12:00. This repo is preparation (see DISCLOSURE.md). The user said they will rebuild at the event themselves.

## Do next, in order
1. **Done 2026-12-20: benchmark re-run** (`bench-2026-12-20T05-04-04-623Z.json`). IntentOS now passes more (warm 12 vs 11 of 15) but is still slower per pair (median +7.3 s). Close the lid only after a run ends; clamshell sleep cut off run 046. Note: `npm run bench -- --fixtures x` does not forward flags through the root script; run `npm run bench -w apps/bench -- --fixtures x` instead.
   - New lead: club-event fails in both arms because qwen picks `#2c3e50` for ink, which the "no blue" gate rejects. A palette constraint in the brief (IntentOS only) is the obvious thing to try. Measure it.
2. **Look at why IntentOS loses the benchmark** on tea-shop and research-poster pairs. The brief step adds a model call and about 550 prompt tokens. Options:
   - skip the Qwen brief when the request is already specific
   - make the Studio actually send the selected context (the inspector shows it, but the brief call does not use it yet; status PARTIAL)
   Measure before claiming any improvement.
3. **Unexplained 1800 output tokens.** One baseline call reported 1800 output tokens with 413 bytes of content. It has not been diagnosed. The likely suspect is hidden thinking despite `think:false`. Reproduce it with the saved prompt in the results JSON.
4. **Done 2026-12-20: full browser suites and live Playtest journey passed.** To repeat: `npm run test:e2e`, plus `PLAYTEST_URL=https://intentos.piyushnitagartala.workers.dev npm run edge:e2e`. Then redeploy if anything changed.
5. **Not done, by choice or because blocked:**
   - no `lint` script
   - rtk and caveman are not built (see `packages/broker/ROADMAP.md`)
   - Stitch is blocked without a key
   - energy readings are blocked (they need sudo)
   - no real user record yet (needs a real person)

## Environment gotchas
- **Headless Chrome 159 here dies after about 30 s.** Use headed Playwright (`headless: false`, `channel: "chrome"`) for anything longer.
- **Viewport emulation and srcdoc iframes.** Playwright emulation does not reach sandboxed srcdoc iframes: a 360 px frame reports 720 headed or 180 headless. Use `viewport: null` for in-frame measurements.
- **Studio e2e and Ollama.** The studio e2e points Ollama at the closed port 5319 on purpose, so it never calls the live model.
- **Recorded run.** `apps/studio/examples/recorded-run/` must be re-recorded with `npm run record-example -w apps/studio` whenever renderer output changes. Its hash check will flag a stale copy.
- **Renderer runtime changes** require `npm run build:runtime -w packages/renderer`, then `npm run build -w apps/edge` to regenerate the CSP hash, then a redeploy.
- **Workers AI free quota** is 10,000 neurons a day, shared with the refiner. Playtest has used about 2 neurons in total so far.
