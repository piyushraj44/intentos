# IntentOS paired benchmark: methodology

This benchmark compares two workflows that drive one local model and one renderer. It does not measure unrestricted coding agents, other models or hosted services.

- **Baseline.** A direct prompt to the builder.
- **IntentOS.** The IntentOS planning steps placed in front of the same builder.

## What is held constant

Both arms share:

- **Builder.** `src/builder.ts`, which sends one `/api/chat` call to Ollama at 127.0.0.1:11434 with `qwen3.5:4b`. The digest and Ollama version are recorded in every call row.
  - Options: `stream:false`, `think:false`, `temperature:0`, `seed:20261219`, `num_ctx:4096`.
  - `format` is a JSON Schema generated from the shared zod SiteSpec schemas for the fixture's site kind (`src/schema.ts`).
  - Caps: the build call is capped at `num_predict:1800`. The IntentOS brief call uses the studio pipeline's own cap of 768.
- **Harness-filled fields.** The model writes `title`, `tagline`, `layout`, `tokens`, `primaryAction` and `content`. The harness fills `schemaVersion`, `id`, `revision`, `domain` and `locked` identically for both arms, from the fixture or the initial snapshot. Any values the model sends for these fields are overwritten.
- **Validator and renderer.** `parseSiteSpec` from `@intentos/contracts` and `renderSiteHTML` from `@intentos/renderer` in export mode. No supplied assets: the asset pool is empty for both arms, and the renderer draws its own court art.
- **Builder rules.** The system message `BUILDER_RULES` in `src/builder.ts`.
- **Facts and requirements.** The same approved design facts and interaction requirements, and the same original request text.
- **Starting point.** The same initial snapshot (only the correction fixture has one).
- **Repair allowance.** One repair. It is fed the real validator, renderer, content, reducer and browser failures from the previous attempt.
- **Gates.** The same gates, applied by the same code.

### What the baseline gets

The system message, then one user message containing:

- the request
- the approved facts
- the interaction requirements
- the existing project as JSON (correction fixture only)

Its repair continues the chat: the previous output as the assistant turn, then the failures. This is an ordinary, competent direct prompt.

### What the IntentOS arm adds

All of it is counted in its time and token totals.

1. **Brief.** The studio brief pipeline `interpret()` (`apps/studio/src/intent/pipeline.ts`) runs on the request, through the same Ollama client, seed and options. This is one model call, or two if its own JSON repair is needed.
   - For the correction fixture, IntentOS instead uses the studio's deterministic correction resolver (`resolveCorrection`), which makes no model call. That is what the product does for corrections.
2. **Skill selection.** `selectSkills` from `@intentos/broker` picks skills using the fixture's site kind and tags derived from the request and brief. The selected SKILL.md bodies are loaded from the registry.
3. **Context assembly.** `buildContext` from `@intentos/broker` builds the prompt:
   - stable sections first: the facts, the skill bodies, and the existing project
   - then observations: the skill selection reasons, the brief notes and, on repair, the previous output and the failed checks
   - the user change last: the original request, the compiled brief, or the planned correction with its locked paths
4. **Repair under the pstack policy.** On repair, the regression-repair policy adds its "smallest patch" and "rerun the same and adjacent checks" steps to the repair text and records evidence in a `PolicyRun` ledger.
5. **Detector.** After the build, the impeccable 4.13.16 detector runs through the broker's `design.detect_slop` adapter on the rendered HTML.
   - It is evidence only. Findings never change the artifact and are not a gate.

The broker is created once before the timed runs, as the studio server does at startup. Its setup time is recorded separately as `environment.brokerSetupMs`.

## Predeclared pass gates

The gates were written in `src/gates.ts`, `src/browser.ts` and `src/fixtures.ts` before any results run. The results file records the SHA-256 of those sources (`predeclaredSourceSha256`). A run passes only if every gate passes on its final attempt.

1. **validates.** The model output parses as JSON, and the assembled object passes `parseSiteSpec`. When `done_reason` is `length`, the failure says the output hit the token cap.
2. **renders.** `renderSiteHTML` returns a page that is not the renderer's error page and that carries the layout marker.
3. **content.** Required content survives:
   - **Exact text:** proper nouns, dates, places and times (some fixtures accept listed alternative formats such as "14 March" or "March 14"). Section names the user typed are matched in any case.
   - **Fixtures:** each fixture's names, time and court.
   - **Prices:** shop prices exactly.
   - **Exclusions:** checked on the six authored palette tokens. A colour is in a hue family when its saturation is at least 0.15, its lightness is between 0.08 and 0.95, and its hue is in range: orange 15 to 45, blue 195 to 255, purple 255 to 300, pink 300 to 345.
   - **Correction fixture:**
     - Only `tokens.typeScale` may change, and it must decrease.
     - Every locked path (`title`, `tokens.palette`) must be byte-identical.
     - Every other field must equal the snapshot (`revision` is excluded).
4. **action.** The fixture's primary task is replayed through the shared reducer (`reduce`, `goalMet` from `@intentos/contracts`):
   - tournament: save the named match
   - tea shop: set a maxPrice filter of value 100, check that the visible items are exactly the under-₹100 teas, then shortlist Kashmiri kahwa
   - poster and club pages: RSVP, which also requires a section of kind `cta`
   - correction: save the final
5. **browser.** System Chrome through Playwright `channel:"chrome"`, headless, offline context, 360 x 780 viewport. The gate requires:
   - no horizontal overflow (`scrollWidth <= clientWidth`)
   - no console errors and no page errors
   - the primary action control (and the filter control on the shop) present, with its state changing after a real click

Every attempt records its gate results, its raw model output and its SHA-256. The final artifact also records the rendered HTML's SHA-256, the spec's SHA-256 and a full-page screenshot at 360 px, taken after the interaction.

## Fixtures

Defined in `src/fixtures.ts`:

- `tournament`
- `tea-shop`
- `research-poster`
- `club-event`
- `correction-locks`: an existing project, the request "make the headings smaller but keep my title and colours", and locked paths `title` and `tokens.palette`

## Protocol

- **Pilot.** The first cold pair is timed, and repetitions are sized from it to fit about 60 minutes of compute. The pilot pair is kept as cold repetition 1 of the first fixture.
- **Cold block.** The model is unloaded with `keep_alive:0` before every arm run, and the harness confirms through `/api/ps` that it is gone.
- **Warm block.** The model stays loaded.
  - If it was not loaded, a warm-up call is made and logged in `harnessLog`. That call is not counted in any arm.
  - Repetitions loop over fixtures in turn, so consecutive calls rarely share a prompt prefix.
- **Order.** Arm order alternates with `(repetition + fixture index)` parity.
- **Ablations.** One flag changes per test (`src/ablation.ts`):
  - `no-policies`: the repair text is the generic text the baseline gets, and there is no evidence ledger
  - `no-detector`: the impeccable scan is skipped
  - `no-masking`: the same sections and observations are concatenated verbatim instead of going through `buildContext`
  - Each ablation run is warm and is paired with the full IntentOS warm run of the same fixture and repetition.
- **Same inputs every repetition.** With `temperature:0` and a fixed seed, repeated runs mostly measure timing variation, not output variety.

## What is captured

**Per model call:**

- model, digest, Ollama version, options, purpose, attempt, start time and wall time
- `done_reason`, `prompt_eval_count` and `eval_count`
- `load_duration`, `total_duration`, `prompt_eval_duration` and `eval_duration`, kept in nanoseconds and converted only for display (1 ms = 1,000,000 ns)
- prompt and output bytes

Missing values are stored as null, and any sum that includes a null is flagged partial. Ollama does not report a cached-token subset, so none is recorded and nothing is added twice.

**Per run:**

- wall time across the whole workflow, measured once around everything including orchestration, with model time, browser time and tool time also stored separately
- attempts, repairs, gates, failures
- planning details: brief origin, selected skills, context inspector numbers, policy ledger
- detector output
- fee
- environment checks

## Environment condition: the second local model server

An `mlx_lm.server` belonging to a separate app was running on 127.0.0.1:8088 during this work, holding a fine-tuned Qwen3-4B in unified memory. It was not stopped.

- **Each run.** Before and after every run, `lsof` checks whether port 8088 is listening, and the result is recorded.
- **Request log.** When `BENCH_MLX_LOG` points at its request log, the bytes appended during each run are scanned.
  - Any POST marks the run `contaminated: true`.
  - Other requests are counted but do not contaminate, because they do not run inference.
- **Comparisons.** Contaminated runs stay in the raw results and are excluded from comparisons.

Its resident memory still competes with Ollama, which is a limitation the log check cannot remove.

## Aggregates

Computed by `src/summary.ts` and `src/aggregate.ts` from the saved records:

- **Cost per success.** Total spend over all runs, including failed runs, divided by passes. Undefined at zero passes. The same rule gives wall time per pass.
- **Fees.** Local runs cost ₹0 in each arm, so the percentage saving shows as N/A. The formula `100*(baseline-optimized)/baseline` only applies when the baseline is positive.
- **Paired differences.** IntentOS minus baseline, with the sample count, median, minimum and maximum.
  - "Comparable" uses only pairs in which both arms passed every gate. "All pairs" reports resources consumed regardless.
  - A positive difference (IntentOS used more) is counted as a negative result and kept.
  - One sample is labelled a demo.
- **Hypothetical cloud cost.** No versioned, dated price table was fetched, so none is shown.

## Energy, carbon and water

Not measured. No power sensor readings were taken, because macOS `powermetrics` needs sudo, so the report shows "Unavailable" with what is missing. The report has a separate "Illustrative scenario" panel, which computes only from factors the reader types in and is labelled as such.

## Experiment B

The live edit challenge is `apps/studio/scripts/challenge-9b.ts`. Its saved result is referenced by file name and SHA-256 in the results file. This runner does not re-run it.

## Limitations

The limitations observed in the saved run are listed in `RESULTS.md`.
