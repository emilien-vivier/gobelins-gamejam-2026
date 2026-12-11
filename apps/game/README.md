# Three.js Boilerplate

Minimal [Three.js](https://threejs.org/) (r186) + TypeScript + Vite starter, rendering a single cube.

It uses `WebGPURenderer` (with automatic WebGL2 fallback), so materials can be written with [TSL](https://threejs.org/docs/TSL.html) node materials.

## Getting started

The game is the `@gob/game` workspace of the repo's pnpm monorepo. From the repo root:

```bash
pnpm install         # once, for every workspace
pnpm start:game      # start the dev server (http://localhost:5173/)
pnpm build:game      # production build
pnpm preview:game    # preview the production build
pnpm test            # Vitest in every workspace
```

Inside `apps/game/`, `pnpm dev`, `pnpm build`, `pnpm preview` and `pnpm test` do the same for the game alone.

The [lil-gui](https://lil-gui.georgealways.com/) panel is always shown with `pnpm start:game`; in a production build add `#debug` to the URL. Press **H** to show / hide it.

## Structure

```
src/
  main.ts              entry point
  Experience.ts        wires everything together, owns the scene and the loop
  classes/World.ts     base class for worlds
  worlds/CubeWorld.ts  starter scene: floor + a cube
  worlds/TerrainWorld.ts  the terrain map's ground, with grass on the plain and short grass on the red area, blue zones covered with short grass and used as slots: a fenced paddock, the tractor (front towards the camera, at a slant) and the farmhouse (the world Experience loads)
  objects/
    tractor/           Tractor: the plastic tractor .glb with its plastic look and debug GUI
    grass/             painterly instanced grass (TSL port of exploration/grass): GrassField, scatter, atlas, noise nodes, palettes
    cow/               Cows: the cows in the paddock, idle and walking to random points (herd.ts is the pure logic)
    paddock/           Paddocks: a fence paddock, the tractor and the house in three random blue-zone slots, from a seed drawn at start (layout.ts is the pure layout)
    terrain/           TerrainMask: which map pixels match a colour, as a texture + CPU lookup + its patches (regions)
  common/terrainConfig.ts  terrain size and map legend (plain and short-grass colours, tolerances)
  common/cowConfig.ts  cow tuning: count, speeds, idle times, spacing, fence margin
  common/paddockConfig.ts  paddock tuning: blue zone colour, tractor angle, fence measurements, seed
  common/sources.ts    assets to preload (textures from /public, .glb straight from models/production/)
  utils/
    Camera.ts          perspective camera + OrbitControls (+ free-fly debug camera)
    Renderer.ts        WebGPURenderer setup, no tone mapping, MSAA on; draws through PostFx (@gob/post), which renders the scene directly while the preset is off
    Ressources.ts      asset loader, emits 'ready'
    Sizes.ts           viewport size, emits 'resize'
    Time.ts            rAF loop, emits 'tick'
    Helpers.ts         lil-gui debug panel
    Keyboard.ts        held keys tracker
    EventEmitter.ts    tiny event emitter
```

Shared code comes from the monorepo's packages, never copied here: `@gob/plastic` ([`packages/plastic/`](../../packages/plastic/README.md)) has `PlasticLook`, `StudioLighting` (env map, sun, sky fill, bounce and shadow catcher the plastic look was tuned under) and the look files. `vite.config.ts` adds its dev-server route, so "save look to repo" in the debug GUI writes the look file. `@gob/post` ([`packages/post/`](../../packages/post/README.md)) has `PostFx` and the post-processing preset; its route lets "save preset to repo" (debug GUI, `post-processing` folder) write it. The package exports `Experience` so the post tuner can run the game itself.

## Plastic look

See [`packages/plastic/README.md`](../../packages/plastic/README.md). In the game, the look values are live in the debug panel under **terrain > tractor** (with **save look to repo** in dev) and **terrain > lights & environment**.
