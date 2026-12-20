# Recorded run

A real export made by the IntentOS studio, kept so a demo can recover if the live model is not available. Do not edit these files by hand; run the command again instead.

- date: 2026-12-19T17:15:11.357Z
- mode: manual (keyword rules, no model; Ollama was not contacted)
- command: npm run record-example -w apps/studio
- request: "bro make a night site for our campus badminton tournament, loud but clean, show fixtures and let me save a match, no purple"
- checks: 12 pass, 0 fail, 2 not run

## Steps

1. Read the request with keyword rules (manual mode): "Campus Badminton Tournament", rules: Show the fixtures, Let visitors save a match, No purple.
2. Made 3 directions: Fixture poster, Sports section, Stadium scoreboard.
3. Question "Where will people open it?": Choose for me.
4. Chose "Stadium scoreboard". State after checks: ready.
5. Two control edits (spacing, motion off), then "you ruined the spacing, undo just that": Undo spacing only. Spacing back to 0.4, motion still none.
6. Exported the ZIP: 23 files, 103556 bytes. Model requests: 0.

## Checks from checks.json

| id | status | detail |
| --- | --- | --- |
| shield-export | pass | Approved runtime and style hashes, no external scripts, forms or connections. Only the offline page was checked. |
| schema | pass | SiteSpec v1 validated with Zod |
| ban-purple | pass | Hue check passed on all 6 authored colour tokens (not on photos) |
| goal-replay | pass | Replayed through the shared reducer |
| targets | pass | 6 targets |
| touch-target | pass | 44 px minimum (44 px needed) |
| action-label | pass | Shows "Save match" |
| contrast | pass | text 16.8:1, on cards 15.2:1, button 10.3:1, secondary 7.7:1 (4.5:1 needed) |
| offline | pass | No external URLs in 125022 bytes of HTML |
| sample-labelled | pass | Content is sample data and the page says so |
| user-test | not run | Press Test and try it in the preview |
| browser | not run | Not run inside the studio. Run npm run test:e2e for Playwright and axe on the export. |
| design-lint | pass | @google/design.md 0.5.0: 0 errors, 0 warnings. First: Design system defines 6 colors, 3 typography scales, 1 rounding level. |
| slop-detector | pass | impeccable 4.13.16: clean |

The main action was not tried in a browser during this recording, so user-test is not run. The browser suite (npm run test:e2e) tries it for real.

File hashes are in recording.json. The studio compares them before showing this run.
