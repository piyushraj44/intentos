# IntentOS implementation status

Spec: `IntentOS_Fable.md` (copied to `docs/spec/`). The companion `IntentOS_Research.md` was not supplied.
Legend: DONE (verified by a check that ran), PARTIAL, BLOCKED (named external dependency), TODO.

## Architecture

| Unit | Path | Owner | Status |
|---|---|---|---|
| Shared contracts (SiteSpec, reducer, events, patches, brief) | `packages/contracts` | orchestrator | DONE: 10 tests pass |
| Renderer (3 layouts per domain, runtime, court SVG, export HTML) | `packages/renderer` | renderer agent | DONE: 43 unit and 22 browser tests pass (system Chrome; Firefox, Safari and a real phone untested) |
| Playtest on Cloudflare (Worker, Durable Object, bge-m3, patch search) | `apps/edge` | edge agent | DONE locally: 40 Worker tests, real-Chrome judge journey (fixture and live AI), dry-run 1480 KiB / 592 KiB gzip. Not deployed. |
| Local studio (Fastify, Ollama Qwen, directions, tweaks, export ZIP, UI) | `apps/studio` | studio agent | IN PROGRESS |
| Capability broker (planner, DAG, MCP stdio, WAV, slides, FFmpeg, design.md, impeccable, skills) | `packages/broker` | broker agent | DONE: 75 tests pass, 1 skipped (live Stitch BLOCKED, no `STITCH_API_KEY`) |
| Three.js badminton practice scene, GLB export, 2D fallback | `packages/practice` | practice agent | DONE: 17 unit and 10 browser tests pass |
| Playtest mounted in the live `intentos` Worker | `worker/` | orchestrator | DONE: deployed to https://intentos.piyushnitagartala.workers.dev/playtest/ ; live judge journey passed |
| Studio merge, paired benchmark, docs | various | orchestrator | TODO |

## Environment facts (checked 2026-12-19)
- macOS on Apple M5, 16 GB. Node 26.13.0, npm 11.20.0.
- Ollama installed with Homebrew; `qwen3.5:4b` (4.0 GB) is being pulled.
- ffmpeg 9.1 installed. Wrangler logged in to the operator's free Cloudflare account.
- Headless Chrome 159 here closes itself after about 30 s; browser checks longer than that run headed.
- Playwright viewport emulation does not reach sandboxed srcdoc iframes here. In headed mode with DPR 2, a 360 px iframe reports innerWidth 720; headless reports 180. Host-page checks with iframes use `viewport: null`. A real window gives the correct 360.

## Decisions
- New repository beside the earlier Intentos prompt refiner; that project is untouched.
- Contracts are TypeScript source consumed directly by Vite, Wrangler and tsx; no build step.
- No celebrity likeness or clips in this app, per spec section 1.

## Log
- 2026-12-19: contracts written and tested.
- 2026-12-19: four build agents started in parallel (renderer, edge, studio, broker) against the committed contracts. Each owns one directory; installs are serialised by a lock.
- 2026-12-19: user asked for everything to live in the existing `intentos` repo. Plan: finish here, then merge with history next to `worker/` and `web/`, and mount Playtest in the existing Worker.
- 2026-12-19: renderer landed. Orchestrator re-ran typecheck and 43 unit tests and reviewed screenshots of scoreboard, newspaper, poster and shelf.
- 2026-12-19: broker landed. Orchestrator re-ran typecheck and tests. The MCP stdio round trip, ffmpeg trim, design.md lint and offline impeccable detection run for real. The contract gained `ui.variants`, `game.physics` and `importArtifact`.
- 2026-12-19: playtest runtime now emits `task_start` at ready and after reset, so search time before the first tap is measured.
- 2026-12-19: Playtest landed. Orchestrator re-ran typecheck and 40 Worker tests and reviewed host diagnosis, patch and guest note screenshots. bge-m3 eval on 52 held-out notes: 12 correct, 2 wrong, 38 abstained; keyword baseline 13 / 7 / 32. Full table in `apps/edge/docs/EVAL.md`. Remote AI used about 2.01 neurons in total, read from the binding's `meta.neurons`.
- 2026-12-19: practice scene landed. The court width was corrected from 606 to the regulation 610 cm (singles 518 cm with the 46 cm inset), and the renderer, edge and practice suites were re-run green.
- 2026-12-19: merged into the existing `intentos` repo with full history. Playtest is mounted via `handlePlaytest()` in `worker/src/index.ts`, and `PlaytestRoom` is a SQLite Durable Object (migration v1). The old refiner routes are unchanged (89 + 4 worker tests). Deployed version b07bd2d9. The live journey against workers.dev passed in 26 s; bge-m3 reported 0.0258 neurons for 2 notes. The operator code is a Cloudflare secret, kept locally in the gitignored `.env`.
