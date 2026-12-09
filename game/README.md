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
  worlds/CubeWorld.ts  the scene: floor + a cube — start here, swap in your own world
  objects/             your own object classes go here
  materials/           your own TSL/node materials go here
  common/sources.ts    assets to preload (textures, GLTF models) from /public
  utils/
    Camera.ts          perspective camera + OrbitControls (+ free-fly debug camera)
    Renderer.ts        WebGPURenderer setup, TSL post-processing pipeline (AO, bloom, vignette, grain, SMAA)
    Ressources.ts      asset loader, emits 'ready'
    Sizes.ts           viewport size, emits 'resize'
    Time.ts            rAF loop, emits 'tick'
    Helpers.ts         lil-gui debug panel
    Keyboard.ts        held keys tracker
    EventEmitter.ts    tiny event emitter
```
