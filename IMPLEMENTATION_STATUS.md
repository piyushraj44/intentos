# IntentOS implementation status

Spec: `IntentOS_Fable.md` (copied to `docs/spec/`). The companion `IntentOS_Research.md` was not supplied.
Legend: DONE (verified by a check that ran), PARTIAL, BLOCKED (named external dependency), TODO.

## Architecture

| Unit | Path | Owner | Status |
|---|---|---|---|
| Shared contracts (SiteSpec, reducer, events, patches, brief) | `packages/contracts` | orchestrator | DONE: 10 tests pass |
| Renderer (3 layouts per domain, runtime, court SVG, export HTML) | `packages/renderer` | renderer agent | TODO |
| Playtest on Cloudflare (Worker, Durable Object, bge-m3, patch search) | `apps/edge` | edge agent | TODO |
| Local studio (Fastify, Ollama Qwen, registry, MCP, export ZIP, UI) | `apps/studio` | studio agent | TODO |
| Quality, benchmark, Three.js, slides, WAV, FFmpeg | various | later wave | TODO |

## Environment facts (checked 2026-12-19)
- macOS on Apple M5, 16 GB. Node 26.13.0, npm 11.20.0.
- Ollama installed with Homebrew; `qwen3.5:4b` (4.0 GB) is being pulled.
- ffmpeg 9.1 installed. Wrangler logged in to the operator's free Cloudflare account.
- Headless Chrome 159 here closes itself after about 30 s; browser checks longer than that run headed.

## Decisions
- New repository beside the earlier Intentos prompt refiner; that project is untouched.
- Contracts are TypeScript source consumed directly by Vite, Wrangler and tsx; no build step.
- No celebrity likeness or clips in this app, per spec section 1.

## Log
- 2026-12-19: contracts written and tested.
