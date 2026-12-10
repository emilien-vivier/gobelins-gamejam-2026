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
                       the studio environment, and tractor.look.json (the Plastic look tuner's export)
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

Models from `models/production/` load with a `MeshPhysicalMaterial` and one 16x16 palette, one cell per part. `PlasticLook` reads a look file (`src/materials/plastic/tractor.look.json`, exported by the Plastic look tuner artifact) that maps palette cells to roles (red paint, rubber...) and bakes each role's roughness, metalness, clearcoat, specular and sheen into tiny data textures. Its `scene` block is the lighting the look was tuned under, built by `StudioLighting`.

- Tweak it live in the debug panel under **terrain > tractor** and **terrain > lights & environment**. **copy look JSON** copies the current values (and logs them); paste them into the look file to keep them.
- **Cheap mode** turns the clearcoat and sheen shader branches off, for a slow cabinet.
- The look's tone mapping (AgX in the file) and exposure apply to the plastic materials only, in their own output: the renderer itself still has no tone mapping.
- `.glb` files are imported with Vite `?url` from `models/production/` (see `common/sources.ts`), so they are never copied into `public/`.
