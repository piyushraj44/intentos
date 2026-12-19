# Live receipt: Playtest on workers.dev

- **When:** 2026-12-19, 11:38 to 11:39 UTC.
- **Where:** https://intentos.piyushnitagartala.workers.dev/playtest/. Playtest is mounted in the `intentos` Worker; the deployed version was `b07bd2d9-5340-4b3c-8387-677a34403151`.
- **How:** `node apps/edge/scripts/e2e.mjs` with `PLAYTEST_URL` set to the URL above. It drives a host and two 360 px phone guests in headed Chrome, against the real Worker, Durable Object and Workers AI.
- **Sanitising:** room IDs are shortened to 4 characters by the script, and no tokens or access codes appear below. Both rooms were deleted at the end of the run, one by the host and one by expiry.

```
2026-12-19T11:38:51.956Z host setup page loaded
2026-12-19T11:38:52.796Z wrong operator code rejected in UI
2026-12-19T11:38:54.703Z host preview frame geometry {"innerWidth":360,"sw":293,"cw":293,"docSw":360}
2026-12-19T11:38:54.704Z room created, join link path /playtest/join
2026-12-19T11:38:58.037Z guest A joined by link
2026-12-19T11:38:58.451Z guest A tapped the 4 PM row twice without hitting save
2026-12-19T11:38:58.914Z guest A pointed at the save control and sent an English note
2026-12-19T11:39:01.668Z guest B missed, pointed at the row, sent a Bengali note and gave up
2026-12-19T11:39:02.546Z host received both notes live
2026-12-19T11:39:04.710Z analysis: Workers AI read 2 distinct notes. @cf/baai/bge-m3 · 1 call · 2 distinct notes sent · 0.0258 neurons reported by Cloudflare · room allowance 1/12
2026-12-19T11:39:05.943Z host confirmed the abstained Bengali note by hand
2026-12-19T11:39:05.945Z suggested change: Show the word "Save" next to the icon
2026-12-19T11:39:06.828Z host approved the change
2026-12-19T11:39:08.157Z guest A received v1
2026-12-19T11:39:08.262Z guest A retried on v1 and reached the goal
2026-12-19T11:39:09.817Z server attempts: chyX v0 open a0 m2 -ms | 0BNB v0 gave_up a0 m1 -ms | chyX v1 success a1 m0 919ms | 0BNB v1 open a0 m0 -ms
2026-12-19T11:39:09.819Z retested table:  Testers Finished Gave up Extra taps Median time* v0 2 0/2 1 1.50 none yet v1 retested 1 1/1 0 0.00 0.9 s people trying again 1 1/1 0 0.00 0.9 s
2026-12-19T11:39:10.079Z exported patch p0-show-label, base digest 0cca46a4de73
2026-12-19T11:39:11.786Z undo broadcast; guest control classes now: pa pa--inline pa--icon-only
2026-12-19T11:39:12.906Z guest B left; Bengali note still shown on host: false
2026-12-19T11:39:15.458Z uploaded shop SiteSpec with a filter goal and created a second room
2026-12-19T11:39:15.764Z host closed the second room
2026-12-19T11:39:15.764Z console errors: host: HTTP 403 POST /api/rooms | host: Failed to load resource: the server responded with a status of 403 ()
2026-12-19T11:39:15.764Z elapsed 26.0 s
```

## What this shows

- **Real Workers AI.** `@cf/baai/bge-m3` was called once for 2 distinct notes. Cloudflare reported 0.0258 neurons.
- **The Bengali note abstained** and was confirmed by hand. That is the designed behaviour on low margin, not a failure hidden from the host.
- **Two console errors are expected.** They are the deliberate wrong-access-code check at the start of the run.
- **Retest results are anecdotal.** The "Retested" numbers come from one scripted tester, so they make no statistical claim.
