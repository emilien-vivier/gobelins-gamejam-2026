# Production models

The `.glb` files the game loads. They are **generated**: never edit them, and never fix a model here. Change the Blender source in `models/source/` and rebuild with its script (see [`models/README.md`](../README.md)).

## Assets

| File | What | Triangles | Front | Size (m, W x L x H) |
|---|---|---|---|---|
| `vehicles/VH_Tractor_A.glb` | Old red plastic tractor, no cab | 14,330 | +Z | 2.23 x 3.16 x 2.47 |

Add a row for every new asset.

## What every file looks like

- **Units:** 1 unit = 1 metre.
- **Axes:** +Y up. The model's front faces **+Z** (it was modelled facing -Y in Blender, and the export turns Z up into Y up).
- **Origin:** centre of the footprint, on the ground. The lowest point is at y = 0, so placing the model at y = 0 puts it on the ground.
- **Transforms:** none. One node, named like the file, at the origin with no rotation or scale.
- **One mesh, one material** `M_<Name>`, standard glTF metallic-roughness plus clearcoat.
- **Textures:** 256 px PNG palettes embedded in the file: base colour, metallic-roughness (`ORM`: green roughness, blue metallic), coat (glTF `KHR_materials_clearcoat`: red weight, green roughness) and emissive (only if something glows). Each part is one flat 16 px square, sampled with nearest filtering.
- **Plastic gloss is the game's job:** because of the clearcoat extension, `GLTFLoader` returns a `MeshPhysicalMaterial`. The game adds an environment map and tunes the gloss in code (and may swap to `MeshStandardMaterial` if the cabinet is slow).
- **Single-sided:** back faces are culled.
- **No** cameras, lights, animations or collision meshes yet.

## Loading one in the game

The game preloads assets listed in `game/src/common/sources.ts`. A `.glb` is imported straight from this folder with Vite's `?url` suffix, so it is never copied into `game/public/` (Vite serves it in dev and copies it into the build):

```ts
import tractorUrl from '../../../models/production/vehicles/VH_Tractor_A.glb?url'
{ name: 'tractor', type: 'GLTFModel', path: [tractorUrl] }
```

Once loaded, the model is in `ressources.items.tractor.scene`. Add it to the scene, then set its position and rotation (around Y) there, never by changing the file. For the plastic gloss, apply a `PlasticLook` (`game/src/materials/plastic/`) with the asset's look file, `lookFor('<AssetName>')`; see `game/src/objects/tractor/Tractor.ts`. Look files live in `game/src/materials/plastic/looks/<AssetName>.look.json`, not here (this folder is generated only). Make or tune one with the Plastic look tuner (`pnpm dev` in `game/`, then `/tools/plastic-tuner/`; see `game/README.md`): it lists every `.glb` of this folder.
