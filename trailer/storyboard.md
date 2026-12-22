# E3-style trailer: storyboard

60 seconds, 1920×1080, 60 fps. The score is in 3/4 at 144 BPM, so one bar is
1.25 s and every cut lands on the grid.

Sources: **CG** = pre-rendered in Blender, **GAME** = captured from the running
game, **CARD** = title card.

| Time | Source | Picture | Sound |
| --- | --- | --- | --- |
| 0.0 | CARD | "World premiere" slate, studio mark | Wind, one sleigh-bell shake |
| 2.5 | CG | Snowy rooftop under a huge moon, camera cranes up. Credit: "Made by Pat Eason" | Music box states the theme |
| 7.5 | CARD | "Every Christmas Eve, Santa rewards the good children." | Strings enter |
| 10.0 | CG | A cougar on the ridge, black against the moon | Low strings, heartbeat |
| 13.75 | CARD | "For the others…" | Music drops out |
| 15.0 | CG | Eyes open in the dark. The pupils find you | Riser |
| 17.5 | CG | The cougar roars on the roof | Full hit, scream |
| 21.25 | GAME | The cougar dives down the chimney; the kid rips off the blanket and jumps out of bed | Ostinato starts |
| 23.75 | CARD | "Hide." | Timpani |
| 25.0 | GAME | Kid's view: creeping through the dark house | Footsteps |
| 26.25 | FEATURE | "Hide in first person", held for 2.5 s | Thump in, claws out |
| 28.75 | GAME | Searching a drawer for the key | |
| 30.0 | GAME | From inside a hiding place, the cougar pads past | Music thins |
| 33.75 | CARD | "Sneak." | |
| 35.0 | GAME | A trap goes off; the cougar sees stars | Slip |
| 37.5 | CARD | "…or be the Cougar." | Brass |
| 40.0 | GAME | Third person prowl | |
| 41.25 | FEATURE | "Hunt in third person", held for 2.5 s | |
| 43.75 | GAME | Focus sense: scent trails | |
| 44.6 | GAME | Sprint, pounce and a comic mauling | Scuffle |
| 47.9 | FEATURE | "3 homes to haunt" | |
| 48.75 | GAME | Fast cuts: house, apartments, mansion | |
| 50.8 | FEATURE | "1 cougar vs 4 kids" | |
| 51.7 | GAME | The escape | |
| 52.5 | CG | The logo: letters land, claws rake COUGAR, a held breath, the cougar bursts out of the O | A hit, a scratch, silence, the biggest hit |
| 56.5 | CARD | "1 cougar · up to 4 kids · coming soon" | Bells ring out |
| 57.75 | CARD | "Made by Pat Eason" | |
| 58.75 | CG | The cougar licks its chops | One yowl |

Nothing on a card claims more than the build does, except "coming soon".
"Lump of Coal Games" is an invented studio name for the slate.

## Rebuilding it

    node trailer/make.mjs            # capture, render, score, cut
    node trailer/make.mjs sound cut  # just the named stages

Needs a Chromium-family browser (or `CHROME=/path`), `blender` and `ffmpeg`.
Stages: `capture` drives the game frame by frame, `cg` exports the posed cougar
and renders it in Blender, `sound` synthesises the score, `cut` composites and
encodes to `trailer/out/`. The cut list is `edit.js`.

The soundtrack mixes the generated score, announcer and effects in `art/audio/`
(see `art/audio/SOURCES.md`). Without them `score.js` synthesises its own.
