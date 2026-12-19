# IntentOS paired benchmark: results

Every number on this page comes from `results/bench-2026-12-19T12-13-41-706Z.json`. Each table below is printed verbatim by `npx tsx src/cli/tables.ts results/bench-2026-12-19T12-13-41-706Z.json`. The per-run and per-call rows are in `results/bench-2026-12-19T12-13-41-706Z-runs.csv` and `results/bench-2026-12-19T12-13-41-706Z-calls.csv`, final-artifact screenshots are in `results/bench-2026-12-19T12-13-41-706Z-shots/`, and the interactive report is `results/bench-2026-12-19T12-13-41-706Z-report.html`.

This compares two workflows on one renderer with one local 4B model (`qwen3.5:4b` on Ollama 0.40.24). It does not measure unrestricted coding agents, other models or hosted services. The method and the predeclared gates are in `METHODOLOGY.md`.

## Summary

Source for everything in this section: `bench-2026-12-19T12-13-41-706Z.json`.

- **Pass rate.** In the warm block, the baseline passed 12 of 15 runs and IntentOS passed 10 of 15. In the cold block, the baseline passed 4 of 5 and IntentOS passed 3 of 5.
- **Time per pass.** Wall time per pass, failed runs included, was 47.6 s for the baseline and 56.5 s for IntentOS when warm. Cold, it was 50.1 s and 62.7 s.
- **Paired difference.** Over the 10 comparable warm pairs, the median wall-time difference (IntentOS minus baseline) was +8.3 s, with a range of -46.9 to +11.2 s. IntentOS took longer in 6 of the 10. It also used a median of 1 more model call (the brief step) and 551.5 more prompt tokens.
- **Where IntentOS was slower.** On the tea shop and on research-poster, IntentOS was slower in every pair.
- **Where IntentOS was faster.** On tournament it was faster only in the cold run and warm repetition 1, where the baseline's first attempt hit the 1800-token cap and needed a repair. In warm repetitions 2 and 3 the baseline passed on its first call, and IntentOS was slower in those pairs. IntentOS was faster on correction-locks in every pair: it planned the edit with the studio's correction resolver (no model call) and passed first time, while the baseline needed a repair in every repetition because it left `typeScale` unchanged.
- **Failures.** Neither arm passed club-event in any warm run.
  - The baseline put the dark navy `#2c3e50` into its palette, which the predeclared "no blue" gate counts as blue.
  - IntentOS dropped the "schedule" section. Its brief step had classified the request as a tournament (see "Defects found" below).
  - On research-poster, IntentOS passed 1 of 3 warm runs and the baseline passed 3 of 3. Both arms' first attempts left out the 3 PM time and the `cta` section, and the baseline's repair fixed this more often.
- **Fees.** ₹0 in each arm, because both ran locally. The percentage saving is N/A. No hypothetical cloud cost is shown.
- **Ablations.** Turning off the pstack policies, the detector or context masking (one at a time, one repetition per fixture) changed wall time by about 1 s or less in the comparable pairs. It changed no gate outcome that the full workflow did not also vary on.
  - On research-poster, all three toggles passed while the matching full run (015) failed. The `no-detector` toggle cannot affect generation, so this is run-to-run variation, not an effect of the toggles.
  - With one repetition each, these are demos, not estimates.
- **Determinism.** Despite `temperature:0` and a fixed seed, outputs were not identical across repetitions. For example, the baseline tournament run hit the token cap in warm repetition 1 but not in 2 or 3.
- **The other model server.** No run was contaminated by the separate mlx server: 0 POST requests reached it during any run. It was listening for all 55 runs.
- **Compute.** The benchmark run took 35.2 min of compute.

The negative results above are kept on purpose: in this setup the IntentOS planning steps cost more time than they saved on most fixtures, and they lowered the pass rate on research-poster and club-event.

## Tables

Source: `bench-2026-12-19T12-13-41-706Z.json`. Total compute 35.2 min. Plan {"cold":1,"warm":3,"ablation":1,"pilotArmRunMs":51856}. Contaminated runs: 0.

### cold

| Arm | Runs | Passes | Total wall s | Wall s per pass | Model calls | Output tokens | Fee | Fee per pass |
|---|---|---|---|---|---|---|---|---|
| Baseline | 5 | 4 | 200.5 | 50.1 | 8 | 6192 | ₹0 | ₹0 |
| IntentOS | 5 | 3 | 188.1 | 62.7 | 11 | 5576 | ₹0 | ₹0 |

Fee saving: N/A.

| Paired difference (IntentOS minus baseline) | Comparable pairs | Median (range), comparable | Median (range), all pairs | Pairs where IntentOS used more |
|---|---|---|---|---|
| wallMs (s) | 3 of 5 | -2.8 (-47.9 to 10.8) | 5.9 (-47.9 to 21.7) | 1 |
| modelCalls | 3 of 5 | 0 (-1 to 1) | 1 (-1 to 2) | 1 |
| promptTokens | 3 of 5 | 21 (-842 to 551) | 551 (-842 to 1886) | 2 |
| outputTokens | 3 of 5 | -110 (-1569 to 368) | 166 (-1569 to 529) | 1 |

| Fixture | Baseline passes | IntentOS passes | Baseline wall s per pass | IntentOS wall s per pass |
|---|---|---|---|---|
| tournament | 1 of 1 | 1 of 1 | 75.8 | 27.9 |
| tea-shop | 1 of 1 | 1 of 1 | 24.0 | 34.7 |
| research-poster | 0 of 1 | 0 of 1 | undefined | undefined |
| club-event | 1 of 1 | 0 of 1 | 27.3 | undefined |
| correction-locks | 1 of 1 | 1 of 1 | 26.8 | 24.0 |

### warm

| Arm | Runs | Passes | Total wall s | Wall s per pass | Model calls | Output tokens | Fee | Fee per pass |
|---|---|---|---|---|---|---|---|---|
| Baseline | 15 | 12 | 571.6 | 47.6 | 25 | 17474 | ₹0 | ₹0 |
| IntentOS | 15 | 10 | 565.3 | 56.5 | 33 | 16752 | ₹0 | ₹0 |

Fee saving: N/A.

| Paired difference (IntentOS minus baseline) | Comparable pairs | Median (range), comparable | Median (range), all pairs | Pairs where IntentOS used more |
|---|---|---|---|---|
| wallMs (s) | 10 of 15 | 8.3 (-46.9 to 11.2) | 3.5 (-46.9 to 11.2) | 6 |
| modelCalls | 10 of 15 | 1 (-1 to 1) | 1 (-1 to 1) | 6 |
| promptTokens | 10 of 15 | 551.5 (-842 to 907) | 641 (-842 to 907) | 7 |
| outputTokens | 10 of 15 | 219 (-1548 to 330) | 71 (-1548 to 330) | 6 |

| Fixture | Baseline passes | IntentOS passes | Baseline wall s per pass | IntentOS wall s per pass |
|---|---|---|---|---|
| tournament | 3 of 3 | 3 of 3 | 38.5 | 28.4 |
| tea-shop | 3 of 3 | 3 of 3 | 23.8 | 34.1 |
| research-poster | 3 of 3 | 1 of 3 | 49.1 | 167.5 |
| club-event | 0 of 3 | 0 of 3 | undefined | undefined |
| correction-locks | 3 of 3 | 3 of 3 | 26.6 | 23.0 |

### ablations

| Toggle | Passes | Full passes | Wall s, toggle minus full (comparable) | Output tokens, toggle minus full (comparable) | Repairs seen |
|---|---|---|---|---|---|
| no-policies | 4 of 5 | 3 of 5 | 1.1 (0.4 to 1.1) | 0 (-43 to 0) | 4 |
| no-detector | 4 of 5 | 3 of 5 | 0.8 (0.2 to 0.8) | -12 (-51 to 0) | 4 |
| no-masking | 4 of 5 | 3 of 5 | 0.9 (-0.5 to 1.6) | 0 (-53 to 0) | 4 |

### failures (all runs that failed, and first-attempt failures that were repaired)

| Run | Result | Repairs | First attempt failures | Final failures |
|---|---|---|---|---|
| 002-cold-tournament-baseline-r1 | pass | 1 | validates: output stopped at the token cap before the JSON was complete; validates: output is not valid JSON: Unexpected end of JSON input; browser: not run: nothing rendered |  |
| 005-cold-research-poster-intentos-r1 | fail | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control | action: no cta section for the RSVP control |
| 006-cold-research-poster-baseline-r1 | fail | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |
| 008-cold-club-event-intentos-r1 | fail | 1 | content: missing text "schedule" (any case) | content: missing text "schedule" (any case) |
| 010-cold-correction-locks-baseline-r1 | pass | 1 | content: tokens.typeScale should be smaller than 1.5, got 1.5 |  |
| 012-warm-tournament-baseline-r1 | pass | 1 | validates: output stopped at the token cap before the JSON was complete; validates: output is not valid JSON: Unexpected end of JSON input; browser: not run: nothing rendered |  |
| 015-warm-research-poster-intentos-r1 | fail | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |
| 016-warm-research-poster-baseline-r1 | pass | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |  |
| 017-warm-club-event-baseline-r1 | fail | 1 | content: tokens.palette.ink #2c3e50 is blue, which the user excluded | content: tokens.palette.accentInk #2c3e50 is blue, which the user excluded |
| 018-warm-club-event-intentos-r1 | fail | 1 | content: missing text "schedule" (any case) | content: missing text "schedule" (any case) |
| 020-warm-correction-locks-baseline-r1 | pass | 1 | content: tokens.typeScale should be smaller than 1.5, got 1.5 |  |
| 025-warm-research-poster-baseline-r2 | pass | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |  |
| 026-warm-research-poster-intentos-r2 | pass | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |  |
| 027-warm-club-event-intentos-r2 | fail | 1 | content: missing text "schedule" (any case) | content: missing text "schedule" (any case) |
| 028-warm-club-event-baseline-r2 | fail | 1 | content: tokens.palette.ink #2c3e50 is blue, which the user excluded | content: tokens.palette.accentInk #2c3e50 is blue, which the user excluded |
| 029-warm-correction-locks-baseline-r2 | pass | 1 | content: tokens.typeScale should be smaller than 1.5, got 1.5 |  |
| 035-warm-research-poster-intentos-r3 | fail | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |
| 036-warm-research-poster-baseline-r3 | pass | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |  |
| 037-warm-club-event-baseline-r3 | fail | 1 | content: tokens.palette.ink #2c3e50 is blue, which the user excluded | content: tokens.palette.accentInk #2c3e50 is blue, which the user excluded |
| 038-warm-club-event-intentos-r3 | fail | 1 | content: missing text "schedule" (any case) | content: missing text "schedule" (any case) |
| 040-warm-correction-locks-baseline-r3 | pass | 1 | content: tokens.typeScale should be smaller than 1.5, got 1.5 |  |
| 047-ablation-research-poster-intentos-no-policies-r1 | pass | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |  |
| 048-ablation-research-poster-intentos-no-detector-r1 | pass | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |  |
| 049-ablation-research-poster-intentos-no-masking-r1 | pass | 1 | content: missing text "3 PM" or "3:00 PM" or "15:00"; action: no cta section for the RSVP control |  |
| 050-ablation-club-event-intentos-no-policies-r1 | fail | 1 | content: missing text "schedule" (any case) | content: missing text "schedule" (any case) |
| 051-ablation-club-event-intentos-no-detector-r1 | fail | 1 | content: missing text "schedule" (any case) | content: missing text "schedule" (any case) |
| 052-ablation-club-event-intentos-no-masking-r1 | fail | 1 | content: missing text "schedule" (any case) | content: missing text "schedule" (any case) |

### IntentOS planning and detector

| Run | Brief calls | Skills | Context est. tokens (first attempt) | Detector |
|---|---|---|---|---|
| 001-cold-tournament-intentos-r1 | 1 | browser-accessibility, design-direction, asset-prep | 625 | clean, 116 ms |
| 004-cold-tea-shop-intentos-r1 | 1 | browser-accessibility, design-direction | 536 | findings (1), 199 ms |
| 005-cold-research-poster-intentos-r1 | 1 | browser-accessibility, design-direction | 541 | clean, 224 ms |
| 008-cold-club-event-intentos-r1 | 1 | browser-accessibility, prototype | 541 | findings (1), 204 ms |
| 009-cold-correction-locks-intentos-r1 | 0 | browser-accessibility, context-trimming | 675 | clean, 128 ms |
| 011-warm-tournament-intentos-r1 | 1 | browser-accessibility, design-direction, asset-prep | 625 | clean, 96 ms |
| 014-warm-tea-shop-intentos-r1 | 1 | browser-accessibility, design-direction | 538 | findings (1), 213 ms |
| 015-warm-research-poster-intentos-r1 | 1 | browser-accessibility, design-direction | 508 | failed, 224 ms |
| 018-warm-club-event-intentos-r1 | 1 | browser-accessibility, prototype | 541 | findings (1), 271 ms |
| 019-warm-correction-locks-intentos-r1 | 0 | browser-accessibility, context-trimming | 675 | clean, 1 ms |
| 022-warm-tournament-intentos-r2 | 1 | browser-accessibility, design-direction, asset-prep | 625 | clean, 107 ms |
| 023-warm-tea-shop-intentos-r2 | 1 | browser-accessibility, design-direction | 538 | findings (1), 211 ms |
| 026-warm-research-poster-intentos-r2 | 1 | browser-accessibility, design-direction | 541 | clean, 271 ms |
| 027-warm-club-event-intentos-r2 | 1 | browser-accessibility, prototype | 541 | findings (1), 206 ms |
| 030-warm-correction-locks-intentos-r2 | 0 | browser-accessibility, context-trimming | 675 | clean, 103 ms |
| 031-warm-tournament-intentos-r3 | 1 | browser-accessibility, design-direction, asset-prep | 625 | clean, 1 ms |
| 034-warm-tea-shop-intentos-r3 | 1 | browser-accessibility, design-direction | 536 | findings (1), 216 ms |
| 035-warm-research-poster-intentos-r3 | 1 | browser-accessibility, design-direction | 512 | clean, 302 ms |
| 038-warm-club-event-intentos-r3 | 1 | browser-accessibility, prototype | 541 | findings (1), 121 ms |
| 039-warm-correction-locks-intentos-r3 | 0 | browser-accessibility, context-trimming | 675 | clean, 1 ms |
| 041-ablation-tournament-intentos-no-policies-r1 | 1 | browser-accessibility, design-direction, asset-prep | 625 | clean, 102 ms |
| 042-ablation-tournament-intentos-no-detector-r1 | 1 | browser-accessibility, design-direction, asset-prep | 625 | skipped |
| 043-ablation-tournament-intentos-no-masking-r1 | 1 | browser-accessibility, design-direction, asset-prep | 625 | clean, 101 ms |
| 044-ablation-tea-shop-intentos-no-policies-r1 | 1 | browser-accessibility, design-direction | 505 | findings (1), 342 ms |
| 045-ablation-tea-shop-intentos-no-detector-r1 | 1 | browser-accessibility, design-direction | 505 | skipped |
| 046-ablation-tea-shop-intentos-no-masking-r1 | 1 | browser-accessibility, design-direction | 505 | findings (1), 225 ms |
| 047-ablation-research-poster-intentos-no-policies-r1 | 1 | browser-accessibility, design-direction | 541 | clean, 253 ms |
| 048-ablation-research-poster-intentos-no-detector-r1 | 1 | browser-accessibility, design-direction | 541 | skipped |
| 049-ablation-research-poster-intentos-no-masking-r1 | 1 | browser-accessibility, design-direction | 541 | clean, 240 ms |
| 050-ablation-club-event-intentos-no-policies-r1 | 1 | browser-accessibility, prototype | 541 | findings (1), 132 ms |
| 051-ablation-club-event-intentos-no-detector-r1 | 1 | browser-accessibility, prototype | 541 | skipped |
| 052-ablation-club-event-intentos-no-masking-r1 | 1 | browser-accessibility, prototype | 541 | findings (1), 125 ms |
| 053-ablation-correction-locks-intentos-no-policies-r1 | 0 | browser-accessibility, context-trimming | 675 | clean, 1 ms |
| 054-ablation-correction-locks-intentos-no-detector-r1 | 0 | browser-accessibility, context-trimming | 675 | skipped |
| 055-ablation-correction-locks-intentos-no-masking-r1 | 0 | browser-accessibility, context-trimming | 675 | clean, 106 ms |

## Experiment B (referenced, not re-run)

`bench-2026-12-19T12-13-41-706Z.json` references `apps/studio/results/9b-live-edit-2026-12-19T11-35-41-357Z.json` (sha256 prefix 0ad70a7c1d6b05cf), produced by `apps/studio/scripts/challenge-9b.ts`. It is one run, so it is a demo. The controls arm made 0 model requests in 11 ms. The model-edit arm made 3 requests in 1930 ms. Both changed the same three fields, with different values. User decision time was not measured.

## Defects found (outside this package, not fixed here)

1. **Brief domain bug.** In `apps/studio/src/intent/text.ts`, `fuzzyHas` treats "March" as a match for the tournament keyword "match" (edit distance 1). So `manualFacts` classifies "Riverbend Pottery Club open studio on Saturday 21 March ..." as a tournament, and adds "Show the fixtures" and "Let visitors save a match". The IntentOS arm passed that brief to the builder, which is why its club-event runs dropped the schedule section.
2. **Detector failure.** In run 015, the impeccable adapter returned "detector reported findings with a clean exit code" (`packages/broker/src/adapters/impeccable.ts`). The run is recorded with detector status `failed`.
3. **Detector cache hits.** Several detector calls took 1 ms. Those are broker cache hits on byte-identical artifacts from an earlier repetition, not new scans.

## Limitations

- **Small sample.** 5 fixtures, with 1 cold, 3 warm and 1 ablation repetition. All repetitions share one seed, and `temperature:0` does not make outputs identical, so medians from 3 to 10 pairs are fragile. Ablations are single samples.
- **Narrow scope.** One model, one machine and one renderer. The result cannot be generalised to other models, to hosted APIs or to coding agents.
- **Gate judgement calls.** The hue bands are predeclared: `#2c3e50` counts as blue, and the poster's walk-through time must appear as "3 PM", "3:00 PM" or "15:00". Different bands or formats would change the club-event and research-poster results. The gates do not penalise invented details (for example, an organiser name the user never gave).
- **Wall time includes verification.** Wall time covers verification (browser checks take about 1 to 2 s per attempt) and orchestration for both arms. The broker's one-off setup (423 ms) is recorded separately and is not included.
- **Order effects.** Each ablation is paired with the full warm run from earlier in the session, not interleaved with it, so order effects are not controlled for ablations.
- **Cached prompt tokens.** Ollama reports no cached-token count. In warm runs, `prompt_eval_count` may exclude a reused prefix.
- **Unexplained token count.** The baseline tournament run that hit the cap reported 1800 output tokens but returned only 413 bytes of content. The cause was not diagnosed.
- **Shared memory.** The mlx server on port 8088 held memory throughout the run. It received no requests, but its resident memory may still have affected timings.
- **Energy, carbon and water.** Not measured.
