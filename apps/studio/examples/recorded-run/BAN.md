# BAN.md

Things this project must not do. Each rule says why, where it applies, how it is checked and when it may be broken.

## Identity: deny by default, authorize each object server-side, use managed authentication, expire single-use codes, enforce atomic attempt limits and protect sessions.

- id: shield-0
- reason: The offline renderer cannot implement a trusted backend.
- scope: backend
- source: Shield
- severity: block
- verification: Review and test the backend before deployment. (human judgment)
- exception: Offline prototype only.

## No purple

- id: ban-purple
- reason: Owner constraint. See BRIEF.json.
- scope: Authored colour tokens in tokens.json and the rendered CSS
- source: user, stated
- severity: block
- verification: checks.json id ban-purple: hue range check on all six palette tokens. Photos are not checked.
- exception: Your own uploaded photos and logos are not recoloured.

## No broken actions

- id: ban-broken-actions
- reason: Every button must do what it says.
- scope: Primary action, filters
- source: IntentOS default
- severity: block
- verification: checks.json id goal-replay (reducer replay) and the Playwright export test that saves and unsaves.
- exception: None.

## No fake testimonials, attendance, dates or prices

- id: ban-fake-content
- reason: Invented facts mislead visitors.
- scope: All copy
- source: IntentOS default
- severity: block
- verification: Sample data must be labelled: checks.json id sample-labelled. Invented quotes need human review. (human judgment)
- exception: Clearly labelled sample data until the owner replaces it.

## No external dependencies

- id: ban-external
- reason: The site must open offline by double click.
- scope: index.html
- source: IntentOS default
- severity: block
- verification: checks.json id offline: no http(s) URLs in src, href, url() or @import.
- exception: Links the owner adds on purpose, such as a map link.

## Must work on a phone

- id: ban-phone
- reason: Owner constraint. See BRIEF.json.
- scope: Layout at 360 px, tap targets
- source: user, stated
- severity: block
- verification: checks.json id touch-target (44 px) and the Playwright 360 px overflow check.
- exception: None.
