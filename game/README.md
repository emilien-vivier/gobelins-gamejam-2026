# Three.js Boilerplate

Minimal [Three.js](https://threejs.org/) (r186) + TypeScript + Vite starter, rendering a single cube.

It uses `WebGPURenderer` (with automatic WebGL2 fallback), so materials can be written with [TSL](https://threejs.org/docs/TSL.html) node materials.

## Getting started

```bash
pnpm install
pnpm dev       # start the dev server
pnpm build     # type-check + production build
pnpm preview   # preview the production build
```

The [lil-gui](https://lil-gui.georgealways.com/) panel is always shown with `pnpm dev`; in a production build add `#debug` to the URL. Press **H** to show / hide it.

## Structure

```
tools/
  plastic-tuner/       Plastic look tuner (dev only, /tools/plastic-tuner/) and the dev-server route that saves look files
src/
  main.ts              entry point
  Experience.ts        wires everything together, owns the scene and the loop
  classes/World.ts     base class for worlds
  worlds/CubeWorld.ts  starter scene: floor + a cube
  worlds/TerrainWorld.ts  the terrain map's ground, with grass on the plain (the world Experience loads)
  objects/
    tractor/           Tractor: the plastic tractor .glb with its plastic look and debug GUI
    lighting/          StudioLighting: env map, sun, sky fill, bounce and shadow catcher the plastic look was tuned under
    grass/             painterly instanced grass (TSL port of exploration/grass): GrassField, scatter, atlas, noise nodes, palettes
    terrain/           TerrainMask: which map pixels match a colour, as a texture + CPU lookup
  common/terrainConfig.ts  terrain size and map legend (plain colour, tolerance)
  materials/
    plastic/           PlasticLook (glossy toy plastic for palette-textured .glb), its pure bake logic,
                       the studio environment, its GUI (lookGui), and looks/<AssetName>.look.json,
                       one look file per .glb (looks.ts reads them, lookStore.ts saves them in dev)
  common/sources.ts    assets to preload (textures from /public, .glb straight from models/production/)
  utils/
    Camera.ts          perspective camera + OrbitControls (+ free-fly debug camera)
    Renderer.ts        WebGPURenderer setup; renders the scene directly (no post-processing, no tone mapping, MSAA on)
    Ressources.ts      asset loader, emits 'ready'
    Sizes.ts           viewport size, emits 'resize'
    Time.ts            rAF loop, emits 'tick'
    Helpers.ts         lil-gui debug panel
    Keyboard.ts        held keys tracker
    EventEmitter.ts    tiny event emitter
```

## Plastic look

Models from `models/production/` load with a `MeshPhysicalMaterial` and one 16x16 palette, one cell per part. `PlasticLook` reads the asset's look file, `src/materials/plastic/looks/<AssetName>.look.json` (named like the `.glb`, e.g. `VH_Tractor_A.look.json`), that maps palette cells to roles (red paint, rubber...) and bakes each role's roughness, metalness, clearcoat, specular and sheen into tiny data textures. Get one with `lookFor('VH_Tractor_A')` from `materials/plastic/looks.ts`. Its `scene` block is the lighting the look was tuned under, built by `StudioLighting`.

- **Cheap mode** turns the clearcoat and sheen shader branches off, for a slow cabinet.
- The look's tone mapping (AgX in the file) and exposure apply to the plastic materials only, in their own output: the renderer itself still has no tone mapping.
- `.glb` files are imported with Vite `?url` from `models/production/` (see `common/sources.ts`), so they are never copied into `public/`.

### Tuning a look: the Plastic look tuner

1. `pnpm dev`, then open [`http://localhost:5173/tools/plastic-tuner/`](http://localhost:5173/tools/plastic-tuner/).
2. Pick an asset in **asset**: every `.glb` in `models/production/` is listed. (A `.glb` added while the server runs shows after restarting `pnpm dev`.)
3. Click a part of the model to open its sliders under **parts**. Global gloss, tone mapping and lights are in their folders. **C** toggles cheap mode. The status box says when there are unsaved changes.
4. **save to repo** writes `src/materials/plastic/looks/<AssetName>.look.json`. The game reads it from there (an open game tab reloads). Commit the file like any code change.

An asset with no look file opens with a **starter look**: parts of near colour and gloss in its palette become one role each (named after their colour, e.g. `c_b8322a`), starting from the `.glb`'s own roughness, metalness and coat, with the global gloss and lights of an existing look. If parts are merged or split wrongly, change the tolerances under **starter look** and rebuild it. Role names can be renamed by hand in the file (keep `roleKeys` and `roles` in step).

The tuner is a dev tool only: saving goes through a dev-server route (`tools/plastic-tuner/lookFilesPlugin.mjs`) that a production build doesn't have. In the game, the same values are live in the debug panel under **terrain > tractor** (with **save look to repo** in dev) and **terrain > lights & environment**.
