---
name: "Campus Badminton Tournament"
colors:
  background: "#0b1020"
  surface: "#141b30"
  on-surface: "#eef2f7"
  muted: "#9aa6b8"
  primary: "#ffb000"
  on-primary: "#0b1020"
typography:
  display:
    fontFamily: "Scoreboard mono"
    fontSize: 53px
  headline:
    fontFamily: "Scoreboard mono"
    fontSize: 29px
  body:
    fontFamily: "Scoreboard mono"
    fontSize: 16px
rounded:
  base: 6px
spacing:
  density: 0.4
---

# Campus Badminton Tournament

## Overview

Layout: Stadium scoreboard (`scoreboard`). A dark board with tabular numerals, court lines and one bright accent for the match you saved. Palette: Scoreboard amber.

## Colors

Background #0b1020, cards #141b30, text #eef2f7, secondary text #9aa6b8, accent #ffb000 with #0b1020 on top.

## Typography

Scoreboard mono. Type scale 1.35 from a 16 px base: 16, 22, 29, 39, 53 px.

## Layout

Density 0.4 on a 0 (roomy) to 1 (compact) scale. Corner radius 6 px. Motion: none, and always off when the visitor asks for reduced motion.

## Components

Primary action "Save match" (star, row-end), at least 44 px, label visible.

## Do's and Don'ts

See BAN.md. Values here are exact; keep them in sync with tokens.json.
