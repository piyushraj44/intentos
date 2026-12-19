## @intentos/bench third-party components

Checked 2026-12-19 on darwin-arm64, Node 26.13.0. Versions are exact pins in `apps/bench/package.json`. Integrity hashes are taken from `package-lock.json`. None of these packages is redistributed in a generated artifact. The report HTML embeds no third-party code.

| Component | Source | Files used | Purpose | Version | Checksum | Licence | Enabled | Tests |
|---|---|---|---|---|---|---|---|---|
| `playwright` | npm, github.com/microsoft/playwright | `chromium.launch({ channel: "chrome" })` in `src/browser.ts` | Browser gate: overflow at 360 px, console errors, real clicks, screenshots | 1.66.1 | sha512-dc9JMi1mUPTn0lNKkxLZQBFbFV3pU2xJjjCKx6mNi20ipII36WjWGsf+Yh/J7HrL5dxl4QtR3G892K/FLabMPw== | Apache-2.0 | yes | exercised by every live run |
| `playwright-core` (dependency of playwright) | same repo | loaded by `playwright` | Browser protocol client | 1.66.1 | sha512-lP5efAl+gYWinAxY57w9Nmrx84KG5xTxwNkMp+wygEFVXHLLjSIoVqRqW0DgJlLcTdr4qOKjyiyMb3tLHxJBAg== | Apache-2.0 | yes | as above |
| Google Chrome | system install, not bundled | launched by Playwright through `channel:"chrome"` | Browser under test | 159.0.8154.112 (version recorded per run) | n/a | Google Chrome terms; not redistributed | yes | as above |
| `tsx` | npm, github.com/privatenumber/tsx | runs `src/cli/*.ts` | TypeScript runner for the `bench` and `bench:report` scripts | 4.23.16 | sha512-AdAQF29QXfohymtFo7DAJVTfkiWrfPNVxlfs0vrS9Sly/FZfPBJRG308k51LNHY6lxPCdjIlxKwCGVY2kyqmKA== | MIT | yes | `test/cli.test.ts` |
| `@types/node` | npm, DefinitelyTyped | type declarations | Typecheck | 26.6.12 | sha512-h66s0eBOU3ft10iH445vz5xkINr7pxStqYUwrKDsTPlSFX8cpr95NvPL7//EXRZSWHAS5lhQMp+sRWO5a3teXg== | MIT | dev only | `npm run typecheck` |
| `zod` | npm | `z.toJSONSchema` in `src/schema.ts` | Ollama `format` schemas built from the shared SiteSpec schemas | 4.6.7 | sha512-g8W2D2kU6a8untc053fX1uVBKzM7yqAxW/3zwk83+6RyF2+SKOuV+c0wBDhUwzV1PaGapmZH+rmcUzPf+3CGwg== (shared with contracts) | MIT | yes | `test/gates.test.ts` |
| `impeccable` 4.13.16 | already pinned and documented in `packages/broker/THIRD_PARTY.part.md` | invoked only through the broker's `design.detect_slop` adapter | Detector step of the IntentOS arm | see broker | see broker | Apache-2.0 | yes, unless the `no-detector` ablation is on | live runs |
| Ollama with `qwen3.5:4b` | local install, not bundled | HTTP API at 127.0.0.1:11434 | The builder model for both arms | Ollama 0.40.24, model digest recorded per call | digest in the results file | Ollama MIT; model weights under their own licence, not redistributed | yes | live runs |
