# GLB compression

Dev tool to compress a `.glb` of `models/production/` on request: it makes several versions, shows them on the same camera with the game's plastic look, and writes the one you pick. Workspace `@gob/glb-compress`.

```bash
pnpm start:tools-glb-compress    # from the repo root, then open http://localhost:5176/
```

## When to use it

Only when an asset is finished. **Never compress an asset that is still being worked on**: keep its plain export from Blender until it is approved, then compress it here. Nothing compresses automatically, not the export, not the build.

## How it works

1. Pick an asset. The tool reads the `.glb` and makes every version in memory (nothing is written):

   | Key | Version | What it does |
   |---|---|---|
   | 1 | original | the file as it is |
   | 2 | quantized | smaller vertex data (`KHR_mesh_quantization`), read by three.js with no decoder |
   | 3 | meshopt | quantized, then `EXT_meshopt_compression` |
   | 4 | meshopt high | meshopt with filters on normals and UVs: smaller, a bit more lossy |
   | 5 | meshopt high + simplify 75% | also removes triangles (keeps up to 75% of the vertices) |
   | 6 | meshopt high + simplify 50% | keeps up to 50% |
   | 7 | custom | settings from the GUI's **custom version** folder (bits, level, simplify), **remake custom version** to apply |

   Every version first runs the lossless clean-up (`dedup`, `prune`, `weld`). The table shows size, share of the original, triangles, animation clips and time. The presets live in [`presets.ts`](presets.ts).
2. Compare: **1-9** switch version, hold **Space** to see the original, **W** toggles wireframe. The camera stays put, so flicking between versions shows what changed. **plastic look** applies the asset's look file (if it has one); lighting comes from its look, or the first look in the repo.
3. **use this version** replaces `models/production/<dir>/<Asset>.glb` with the selected version, and records the version and its settings in `models/production/compression.json`, so the same choice can be made again after the next export from Blender. **download this version** saves it without touching the repo.

### Animated models

For a `.glb` with animations (a rigged character), the **animation** folder lists its clips (e.g. `Idle`, `Walk`): pick one, play or pause (**P**), change the speed, or drag **time** to stop on a pose. The clip plays on every version at the same time, so switching version keeps the pose and shows what compression did to the skinning. Every version keeps the skin and all the clips (a unit test checks it, simplified versions included); a version missing a clip is reported in the status line. `(rest pose)` stops the animation.

### A file not in the repo yet

**open a .glb file…** loads a `.glb` from your disk (for example a character still in review) with the same versions and animation controls. It can only be downloaded, not written to the repo.

A file that is already compressed shows a warning: versions then start from the compressed file. Export again from Blender to start from the plain file.

Textures are not compressed: the palettes are 256 px PNG, a few KB each, and lossy compression would blur the 16 px cells.

## Loading a compressed .glb

`EXT_meshopt_compression` needs `MeshoptDecoder` on the `GLTFLoader` (three.js ships it, no extra dependency). The game (`apps/game/src/utils/Ressources.ts`), the plastic tuner and this tool set it. Quantized files also carry a scale and offset on their node (how glTF undoes the quantization): place the model through `gltf.scene`, never through its child node.

## Files

```
main.ts                         the viewer
compress.ts                     compression with gltf-transform and meshoptimizer (runs in the browser)
presets.ts                      the versions offered (tuning values)
store.ts                        client side of the dev-server route
vite/compressedFilesPlugin.mjs  dev-server route that writes the picked .glb and compression.json
tests/                          Vitest
```
