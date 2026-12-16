# @gob/plastic

The plastic look shared by the game (`apps/game`) and the Plastic look tuner (`tools/plastic-tuner`), so both draw with the same code:

```
src/
  PlasticLook.ts       glossy toy plastic for palette-textured .glb (MeshPhysicalMaterial + baked role textures)
  SkinLook.ts          soft skin for the cow and the udder (baked AO tinted red, blue rim, soft coat)
  bake.ts              its pure bake logic (unit tested)
  StudioLighting.ts    env map, sun, sky fill, bounce and shadow catcher a look was tuned under
  studioEnv.ts         the soft studio environment
  lookGui.ts           lil-gui controls of a look, used by the game's debug GUI and the tuner
  lookFile.ts          look file format, starter look (unit tested)
  looks.ts             lookFor('<AssetName>'): reads looks/*.look.json
  lookStore.ts         dev only: reads and saves look files through the dev-server route
  looks/<AssetName>.look.json   one look file per .glb
  tests/               Vitest
vite/lookFilesPlugin.mjs        the dev-server route (`@gob/plastic/vite`), added by each app's vite.config.ts
```

Import a file by its name: `import PlasticLook from '@gob/plastic/PlasticLook'`, `import { lookFor } from '@gob/plastic/looks'`. The package is TypeScript source (no build step): the apps' Vite compiles it. `pnpm test` in this folder runs its tests.

## Plastic look

Models from `models/production/` load with a `MeshPhysicalMaterial` and one 16x16 palette, one cell per part. `PlasticLook` reads the asset's look file, `packages/plastic/src/looks/<AssetName>.look.json` (named like the `.glb`, e.g. `VH_Tractor_A.look.json`), that maps palette cells to roles (red paint, rubber...) and bakes each role's roughness, metalness, clearcoat, specular and sheen into tiny data textures. Get one with `lookFor('VH_Tractor_A')` from `@gob/plastic/looks`. Its `scene` block is the lighting the look was tuned under, built by `StudioLighting`.

- **Cheap mode** turns the clearcoat and sheen shader branches off, for a slow cabinet.
- The look's tone mapping (AgX in the file) and exposure apply to the plastic materials only, in their own output: the renderer itself still has no tone mapping.
- `.glb` files are imported with Vite `?url` from `models/production/` (see `apps/game/src/common/sources.ts` and the tuner's `main.ts`), so they are never copied into a `public/` folder.

## Skin look

`SkinLook` (Émilien, 2026-12-16) redraws the cow and the rigged udder like the characters of no.merci-michel.com, read from that site's shaders: one flat skin colour (no albedo texture), ambient occlusion and roughness baked in Blender into the asset's ORM texture on its second UV map (`models/scripts/gob_skin_bake.py`), a `MeshPhysicalNodeMaterial` with roughness = 0.8 × ORM.g and a soft coat (0.5, coat roughness 0.9), creases screened towards red then multiplied by the AO (light under the skin), a blue rim `#3FA4FF` at 0.61 × (1 − view · normal), and no normal map. The site injects it with `onBeforeCompile`; WebGPU has no such hook, so the same maths is TSL nodes (`colorNode`, `roughnessNode`, `aoNode`, `emissiveNode`). `skinShade` is the crease formula in plain TypeScript, tested.

```ts
const skin = new SkinLook({ color: '#f2a7b4' })   // or { useTexture: true } to keep the model's colours (the cow's spots)
skin.apply(object)                                  // after PlasticLook, if any: "off" brings that material back
skin.addGui(folder)                                 // every value, and "skin look (off = plastic)" to compare
```

Every value is a uniform, so the GUI changes it live. Used by the mini-game (GUI folder "skin look": udder, cow) and the game's cows (GUI "cows > skin look").

### Tuning a look: the Plastic look tuner

1. `pnpm start:tools-plastic-tuner` at the repo root, then open [`http://localhost:5174/`](http://localhost:5174/). It can run next to `pnpm start:game` (port 5173).
2. Pick an asset in **asset**: every `.glb` in `models/production/` is listed. (A `.glb` added while the server runs shows after restarting the tuner.)
3. Click a part of the model to open its sliders under **parts**. Global gloss, tone mapping and lights are in their folders. **C** toggles cheap mode. The status box says when there are unsaved changes.
4. **save to repo** writes `packages/plastic/src/looks/<AssetName>.look.json`. The game reads it from there (an open game tab reloads). Commit the file like any code change.

An asset with no look file opens with a **starter look**: parts of near colour and gloss in its palette become one role each (named after their colour, e.g. `c_b8322a`), starting from the `.glb`'s own roughness, metalness and coat, with the global gloss and lights of an existing look. If parts are merged or split wrongly, change the tolerances under **starter look** and rebuild it. Role names can be renamed by hand in the file (keep `roleKeys` and `roles` in step).

The tuner is a dev tool only: saving goes through a dev-server route (`vite/lookFilesPlugin.mjs`) that a production build doesn't have. In the game, the same values are live in the debug panel under **terrain > tractor** (with **save look to repo** in dev) and **terrain > lights & environment**.
