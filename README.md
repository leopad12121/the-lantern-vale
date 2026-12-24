# the-lantern-vale

[![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/leopad12121/the-lantern-vale/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/leopad12121/the-lantern-vale/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)

**The Lantern Vale** — an open-world keeper's round in a single valley, built
for the [make.fun](https://make.fun/bounty/best-open-world-game-20261224-0000)
best-open-world-game bounty. No library, no network, no build step: a small
software 3D renderer (flat-shaded low-poly polygons, painter's algorithm) on a
2D canvas, an analytic heightfield shared by terrain, physics and minimap,
and procedural WebAudio wind, birds and chimes.

Five way-lanterns along the dirt roads have gone cold. You are the keeper:
light them, shoulder the miller's grain sack and ride the sail-rigged wind
cart up to Windmill Hill, wake the great lighthouse lamp at dusk, then touch
the ember stone in the southern Stone Circle as night falls. After the round,
the vale is yours — row Mirror Lake, gather thirty drifting ember motes, and
talk to the villagers of Ember Village.

The vale holds a market village, a mirror lake with a dock and rowing boat, a
turning windmill, a banded lighthouse with a sweeping beam, a stone circle, a
snow-capped northern peak and a dirt road loop with way-lanterns. A full day
turns in about eight minutes, from dawn through lantern-lit night; sky, sun,
fog, window-light and the lighthouse beam all follow the clock. Add
`?seed=N` to reseed the scatter of trees, rocks and flowers.

## Play

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Then open http://localhost:8080 in desktop Chrome. Any static file server
pointed at `game/` works just as well; the game makes no network requests.

## Controls

- **W A S D** — walk &nbsp;·&nbsp; **Shift** — run (stamina)
- **Drag** — look around &nbsp;·&nbsp; **Wheel** — camera zoom
- **E** — interact: light a lantern, talk, pick up grain, board the wind cart
  or the boat, wake the lamp, touch the ember stone
- **M** — vale map &nbsp;·&nbsp; **H** — help

The wind cart is fastest on the dirt roads and drags on grass; slopes pull at
it. The boat rows Mirror Lake and bumps gently off the shore.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to the output directory and writes `dossier.json` with the vendored
`vendor/makefun-game.ts`. Screenshot scenes are staged deterministically with
`?shot=cover|village|cart|dusk&seed=20261224` (see `shots.json`).

## Layout

- `game/index.html` — page, HUD and overlays
- `game/src/world.js` — heightfield, road loop, landmarks, seeded scatter
- `game/src/render.js` — software 3D renderer, sky and day cycle lighting
- `game/src/main.js` — keeper, quests, cart and boat, HUD, minimap, compass
- `game/src/audio.js` — procedural WebAudio (muted until first interaction)
- `main.ts` / `serve.ts` — hand-in program and local static server
- `screenshots/` — four real renders of the game (cover first)

MIT licensed; see `LICENSE`.
