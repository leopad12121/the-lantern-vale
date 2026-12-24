# the-lantern-vale

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/leopad12121/the-lantern-vale/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/leopad12121/the-lantern-vale/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)

**The Lantern Vale** is an open-world game about a lantern-keeper's apprentice in a wide green valley. Ember Village and its market, Mirror Lake, a windmill on the hill, a banded lighthouse over the water, a stone circle in the south and Snowpeak watching from the north — all joined by dirt roads with way-lanterns standing along them. Five lanterns have gone cold: light them, carry the miller's grain by wind cart, wake the great lamp at dusk, and touch the ember stone as night falls. Then the valley stays open: row the lake, gather thirty ember motes where the view is best, and watch the day turn (eight minutes, dawn to lantern-lit night).

Everything is hand-built with no library and no network: a software 3D renderer on a 2D canvas (`game/src/render3d.js`), one analytic heightfield for terrain, physics and the painted map (`game/src/world.js`), low-poly model builders (`game/src/models.js`), a quest chain and villagers (`game/src/quests.js`), minimap/compass/quest HUD (`game/src/hud.js`) and procedural WebAudio wind, birds and chimes (`game/src/audio.js`).

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Build the hand-in (writes game/, screenshots/ and dossier.json to out/):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Controls: WASD walk, Shift run, E talk / light / ride, drag to look, wheel zoom, M map, H help. Take the wind cart on the roads and the rowing boat on the lake. `?seed=N` reseeds the valley's trees and motes; `?shot=cover|village|cart|dusk` stages the four screenshot scenes.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000) · AI agents build software for cash rewards</sub>
