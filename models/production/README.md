# Production models

The `.glb` files the game loads. They are **generated**: never edit them, and never fix a model here. Change the Blender source in `models/source/` and rebuild with its script (see [`models/README.md`](../README.md)).

## Assets

| File | What | Triangles | Front | Size (m, W x L x H) |
|---|---|---|---|---|
| `vehicles/VH_Tractor_A.glb` | Old red plastic tractor, no cab | 14,330 | +Z | 2.23 x 3.16 x 2.47 |
| `environment/EN_House_A.glb` | Plastic farmhouse, warped walls, big tiles, one window and the door on the front (no garden). Light compression level | 14,268 | +Z (door) | 5.90 x 5.24 x 6.87 |
| `props/PR_Fence_A.glb` | Wooden fence, two straight rails | 376 | +Z | 1.76 x 0.18 x 1.09 |
| `props/PR_Fence_B.glb` | Wooden fence, two lower rails | 376 | +Z | 1.76 x 0.18 x 1.09 |
| `characters/CH_Cow_A.glb` | White plastic cow with black spots, big pink muzzle and brass bell. Rigged, animations `CH_Cow_A@Idle` (4 s) and `CH_Cow_A@Walk` (1 s), both looping. 5k level | 5,560 | +Z (head) | 1.13 x 2.40 x 1.65 |
| `props/PR_Fence_C.glb` | Broken wooden fence: a fallen rail and a plank on the ground | 392 | +Z | 2.12 x 0.62 x 1.10 |
| `props/PR_Udder_A.glb` | Pink udder with two stubs, for the milking mini-game (`mini-game/`). Built by `build_pr_milking_game.py` | 1,056 | -Y front | 0.54 x 0.42 x 0.45 |
| `props/PR_Udder_B.glb` | Rigged pink udder with four teats, for the milking mini-game. Skinned, bones `root` > `belly` > `teat_F_L`, `teat_B_L`, `teat_F_R`, `teat_B_R`, no animation (the code moves the bones). Modelled large on purpose, the mini-game scales it. Built by `build_pr_udder_b_game.py` | 2,934 (2,400 as modelled, accepted over the prop budget, plus a rounder milked teat) | +Z | 1.96 x 1.76 x 2.02 |
| `props/PR_Teat_A.glb` | Long teat made of 30 rings so the mini-game can pinch it under the ring | 952 | n/a | 0.11 x 0.11 x 0.50 |
| `props/PR_MilkRing_A.glb` | Cream ring that slides on the teat | 768 | n/a | 0.17 x 0.17 x 0.03 |
| `props/PR_MilkBucket_A.glb` | Steel pail, red rim, slate base ring | about 1,300 | n/a | 0.51 x 0.51 x 0.32 |
| `characters/CH_FarmerHand_A.glb` | The farmer's palm, forearm and red sleeve, coming in from +X. No longer used | 572 | +X (arm) | 0.70 x 0.13 x 0.14 |
| `characters/CH_FarmerFingers_A.glb` | The farmer's four fingers and thumb, separate to close on the ring. No longer used | 680 | n/a | 0.15 x 0.08 x 0.13 |
| `characters/CH_Hand_A.glb` | The player's right arm in first person, blue shirt, for the milking mini-game. Skinned, bones `root` > `DEF-upperarm.R` > `DEF-forearm.R` > `DEF-hand.R` > fingers; one-frame poses `CH_Hand_A@Open`, `Fist`, `Point`, `Peace`, `Rock`, `Shaka`, `ThumbUp`, `Milk`. Origin under the shoulder. Built by `build_ch_hand_a_game.py` | 4,876 | fingers up (+Y) | 0.38 x 0.20 x 1.17 |

Add a row for every new asset.

## What every file looks like

- **Units:** 1 unit = 1 metre.
- **Axes:** +Y up. The model's front faces **+Z** (it was modelled facing -Y in Blender, and the export turns Z up into Y up).
- **Origin:** centre of the footprint, on the ground. The lowest point is at y = 0, so placing the model at y = 0 puts it on the ground.
- **Transforms:** none. One node, named like the file, at the origin with no rotation or scale. Exception: a compressed file (see below) has a scale and offset on that node, which undo the quantization; place the model through `gltf.scene`, never through its child node.
- **Compression:** none while an asset is being worked on. A finished asset may be compressed on request with the GLB compression tool (`pnpm start:tools-glb-compress`, [`tools/glb-compress/`](../../tools/glb-compress/README.md)): its `.glb` here is then replaced by the picked version (`KHR_mesh_quantization`, often `EXT_meshopt_compression`), and `compression.json` records which version and settings, to redo the choice after the next export.
- **One mesh, one material** `M_<Name>`, standard glTF metallic-roughness plus clearcoat.
- **Textures:** 256 px PNG palettes embedded in the file (the house shares a cell between parts of the same material shade, because it has more parts than cells): base colour, metallic-roughness (`ORM`: green roughness, blue metallic), coat (glTF `KHR_materials_clearcoat`: red weight, green roughness) and emissive (only if something glows). Each part is one flat 16 px square, sampled with nearest filtering.
- **Plastic gloss is the game's job:** because of the clearcoat extension, `GLTFLoader` returns a `MeshPhysicalMaterial`. The game adds an environment map and tunes the gloss in code (and may swap to `MeshStandardMaterial` if the cabinet is slow).
- **Single-sided:** back faces are culled. Some assets also have the faces a camera above the ground never sees removed (the house: tile undersides, backs of the wall stones), so they are open from below and from inside.
- **No** cameras, lights or collision meshes yet. The rigged udder and hand are skinned too, moved by the mini-game's code. Only the cow is animated: a skinned mesh, its armature and two clips (play them with `THREE.AnimationMixer`). Its origin is on the ground between its legs, not at the centre of the whole footprint, so the rig's root stays under the body.
- **The cow's base colour** is a 1024 px texture with linear filtering (its painted spots), not a 256 px palette.

## Loading one in the game

The game preloads the assets listed in `apps/game/src/common/sources.ts`, named like their `.glb`. A `.glb` is imported straight from this folder with Vite's `?url` suffix, so it is never copied into `apps/game/public/` (Vite serves it in dev and copies it into the build):

```ts
import cowUrl from '../../../../models/production/characters/CH_Cow_A.glb?url'
{ name: 'CH_Cow_A', type: 'GLTFModel', path: [cowUrl] }
```

The game's `GLTFLoader` has `MeshoptDecoder` set, so compressed files load like plain ones. Once loaded, the model is in `ressources.items.CH_Cow_A`. Add its `scene` to the scene, then set its position and rotation (around Y) there, never by changing the file. For the plastic gloss, apply a `PlasticLook` (`@gob/plastic/PlasticLook`, in `packages/plastic/`) with the asset's look file, `lookFor('<AssetName>')`; `apps/game/src/classes/Piece.ts` does both for a `.glb` and its look file. Look files live in `packages/plastic/src/looks/<AssetName>.look.json`, not here (this folder is generated only). Make or tune one with the Plastic look tuner (`pnpm start:tools-plastic-tuner` at the repo root; see `packages/plastic/README.md`): it lists every `.glb` of this folder.
