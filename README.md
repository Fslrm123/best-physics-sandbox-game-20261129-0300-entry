# Gravity Atelier — Physics Construction Studio

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Fslrm123/best-physics-sandbox-game-20261129-0300-entry/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Fslrm123/best-physics-sandbox-game-20261129-0300-entry/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

A complete 2D physics sandbox game built with a custom Verlet engine on Canvas 2D — no libraries, no network requests, plays offline in a desktop browser.

**Build** contraptions from balls, crates, planks, ramps, spring pads, seesaws, fans, magnets, gravity wells, TNT barrels and ropes. **Play** with gravity from Moon to Jupiter (or zero-G), wind, slow motion and single-stepping. **Compete** in five scored challenges — Golden Delivery, Demolition Crew, Bridge the Gap, Through the Ring and Balance Act — with timers and star ratings. Load preset scenes (Domino Run, Marble Machine, Tower Collapse, Catapult), save your own creations, and export/import them as JSON.

Every sound is synthesized with WebAudio; every texture is drawn procedurally. The simulation uses particle-and-constraint rigid bodies with friction, restitution, sleeping and stable stacking.

Entered in the make.fun bounty *Make the best physics sandbox game* (best-physics-sandbox-game-20261129-0300): https://make.fun/bounty/best-physics-sandbox-game-20261129-0300

Join make.fun with my referral: https://make.fun/r/3v2j7j85

## Run it

```
node serve.ts
```

then open http://localhost:8080. To hand the entry in, `node main.ts` copies `game/` and `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes `dossier.json`.

## Layout

- `game/src/physics.js` — the Verlet engine: bodies, constraints, collisions, fields
- `game/src/scenes.js` — part definitions, preset scenes, save/load serialization
- `game/src/challenges.js` — the five challenges and their win checks
- `game/src/render.js` — materials, shadows, particles, force-field art
- `game/src/tools.js` — camera, placement, spring-grab dragging, ropes, undo
- `game/src/ui.js` — toolbox, transport bar, challenge panel
- `game/src/audio.js` — WebAudio synth sound effects
- `game/src/shots.js` — deterministic screenshot staging (`?shot=cover` etc.)
- `game/src/main.js` — game loop and mode management

License: MIT.
