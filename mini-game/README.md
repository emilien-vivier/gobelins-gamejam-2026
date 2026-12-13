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

## Code

- `src/config.ts`: every gameplay tuning value (rule C6).
- `src/logic.ts`: pure rules, no DOM or three.js; `src/logic.test.ts` covers them (Vitest).
- `src/input.ts`: mouse, keyboard and Web Serial. `src/audio.ts`: synth sounds. `src/hud.ts`: DOM overlay.
- `src/scene.ts`: loads the models, deforms the teat under the ring, moves the hand and hoof, milk, jet and drops. `src/udder.ts`: the bounce springs.
- Debug GUI (rule C7): shown in dev, `#debug` in a build, `H` toggles; one folder per group of values, including `udder bounce`.

## Assets

`assets/milking.blend` is the Blender source. `public/models/*.glb` are plain exports (belly, udder, teat, ring, bucket, leg, hand), **not compressed or optimised on purpose**: the goal is the simplest path. Compress later with `tools/glb-compress` if needed. The teat has 36 height rings so the game can pinch it under the ring every frame.
