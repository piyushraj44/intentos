# AGENTS.md

A map for any coding agent picking up this project. No IntentOS account is needed.

## What this is

Campus Badminton Tournament: a tournament site in the "Stadium scoreboard" layout. Goal for visitors: Save the 4 PM match..

## Files

- index.html: the finished site. One file, no network, opens by double click.
- site.json: the validated SiteSpec the page was rendered from.
- tokens.json and DESIGN.md: exact design values. Change both together.
- BRIEF.json: what the owner asked for, with evidence for each rule.
- BAN.md: rules you must not break, each with how it is checked.
- TASKS.md: what is left, in order.
- checks.json: the last check results. Failing checks come first in TASKS.md.
- assets/: generated files listed in assets/manifest.json.
- receipt.json: what ran, what it cost, what left the device.

## How to work

1. Read BAN.md before changing anything.
2. Pick the first open task in TASKS.md.
3. Keep content the owner wrote. Sample data is labelled; replace it only with real data from the owner.
4. After a change, open index.html with the network off and try: Save the 4 PM match..
5. Update checks.json with what you actually ran. Never mark a check passed that you did not run.

## Skills selected

- browser-accessibility: browser-accessibility is a mandatory check for tournament output.
- design-direction: design-direction adds exclusions, loud, clean, night for about 520 estimated tokens.
- export: export adds export for about 330 estimated tokens.
- asset-prep: asset-prep adds assets for about 350 estimated tokens.
