# Milking mini-game (3D)

The 2D canvas prototype "Traite – proto mini-jeu anneau" remade in three.js. Standalone: it has its own Vite app and does not touch `apps/game`.

```bash
pnpm start:mini-game   # http://localhost:5177
pnpm --filter @gob/mini-game test
pnpm --filter @gob/mini-game build
```

## How it plays

- **Ring position** = mouse height (the screen height of the teat is mapped onto 0..1). **Pressure** = held click or Space.
- A target box appears on the teat. Reach it before it fills: **squeeze going down, release going up**. A clean pass builds a combo (x0.25 per step, up to 6).
- Milk only flows when you squeeze while the ring goes down. Squeezing on the way up makes the cow nervous; too nervous and she throws a tantrum (you lose part of the milk).
- A flashing "!" means a hoof is coming: be released when it lands, or lose 25% of the milk and the combo.
- Fill the bucket before the timer ends. Three lives; each won round is shorter and needs more milk.
- The udder squashes and wobbles (damped springs) on every validated box, while milk flows, and when the cow is hurt. The farmer's hand follows the ring and its fingers close when you squeeze.
- A real controller connects through Web Serial (115200 baud, lines of numbers); the panel at the bottom left picks the channels and range. Same behaviour as the prototype.

## Art direction

It draws like the game (`apps/game`): the plastic look and look files (`@gob/plastic`), the studio lighting of the tractor's look, the post preset (`@gob/post`, off by default as in the game), the WebGPU renderer, the real `CH_Cow_A` (idle clip, its rear left leg kicks), `PR_Fence_A` and `EN_House_A` behind, a 35 degree raised camera, the meadow green as ground. "Nervous": short transitions, fast input smoothing, camera shake and field-of-view punch on hits.

## Code

- `src/config.ts`: every gameplay tuning value (rule C6).
- `src/logic.ts`: pure rules, no DOM or three.js; `src/logic.test.ts` covers them (Vitest).
- `src/input.ts`: mouse, keyboard and Web Serial. `src/audio.ts`: synth sounds. `src/hud.ts`: DOM overlay.
- `src/scene.ts`: loads the models, deforms the teat under the ring, moves the hand and the cow's leg, milk, jet and drops. `src/udder.ts`: the bounce springs.
- Debug GUI (rule C7): shown in dev, `#debug` in a build, `H` toggles; one folder per group of values (gameplay, scene, camera, cow kick, udder bounce, lights, plastic looks, post-processing).

## Assets

The milking pieces come from `models/source/props/PR_Milking_A.blend`, rebuilt headless by `models/scripts/build_pr_milking_game.py` (see `models/README.md`): `PR_Udder_A`, `PR_Teat_A`, `PR_MilkRing_A`, `PR_MilkBucket_A`, `CH_FarmerHand_A`, `CH_FarmerFingers_A` in `models/production/`, with their look files in `packages/plastic/src/looks/`. They are not compressed or simplified (Émilien: simplest path). The teat has 30 height rings so it can be pinched under the ring every frame.

```bash
"/Applications/Blender 2.app/Contents/MacOS/Blender" -b --python models/scripts/build_pr_milking_game.py
```
