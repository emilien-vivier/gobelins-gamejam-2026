# 3D models: from Blender to the game

This guide is for anyone on the team. It explains how a model goes from its Blender file to the `.glb` file the game loads. The full rules are in [`rules/blender-models.md`](../rules/blender-models.md) (technical) and [`rules/blender-visual-plastic.md`](../rules/blender-visual-plastic.md) (the plastic toy look).

## The idea in one paragraph

Each model exists twice. The **source** is the nice Blender version: soft rounded edges, glossy plastic, many small parts, as many triangles as the look needs. The **game copy** is a lighter version made from the source by a script: fewer triangles, one mesh, one material, small colour textures. Only the game copy goes into the game. You never edit the game copy by hand. You change the source, then run the script again.

## Folders

```
models/
  source/<category>/      .blend files (source + game copy) and the game copy's textures
  production/<category>/  exported .glb files the game loads
  scripts/                Python scripts that build, check and export game copies
```

Categories: `characters/ props/ environment/ weapons/ fx/ vehicles/`.

Inside a `.blend` file, the source parts are in the `SOURCE` collection, and the game copy is in `EXPORT`.

## The scripts

| Script | What it does |
|---|---|
| `scripts/build_<asset>_game.py` | The asset's settings: which parts get which reduction. One per asset or family (today: `build_vh_tractor_a_game.py`, `build_en_house_a_game.py`, `build_pr_fence_game.py` for the three fences, which reads the asset name from the file name, and `build_ch_cow_a_game.py` for the cow, which keeps its painted spots and its rig, see below). This is the one you run. |
| `scripts/gob_game_copy.py` | Builds the game copy: copies the parts, reduces them, makes the colour textures, joins everything into one mesh with one material, puts the model on the ground. |
| `scripts/gob_check.py` | Checks the game copy against the rules (units, name, triangle budget, geometry, UVs, textures), then exports the `.glb`. |

## Rebuilding a game copy

Run it from a terminal (examples: `models/source/environment/EN_House_A.blend` with `build_en_house_a_game.py`, `models/source/props/PR_Fence_B.blend` with `build_pr_fence_game.py`). It works in the background, so it never touches the file you have open in Blender:

```bash
"/Applications/Blender 2.app/Contents/MacOS/Blender" -b models/source/vehicles/VH_Tractor_A.blend --python models/scripts/build_vh_tractor_a_game.py
```

Use Blender 5.3, the version the source files are saved with. The path above is Émilien's Mac, where `Blender.app` is an older 4.5. The terminal prints the triangle count, a list of the heaviest parts, and the check result (`PASS` or `FAIL`, with `WARN` lines worth a look). The script saves the `.blend`, writes the textures next to it, and exports the `.glb` to `models/production/`.

The house script builds three compression levels to choose from: add `GOB_LEVEL=light` (the default, Émilien's pick), `medium` or `heavy` in front of the command. With `GOB_OUT=/path/to/file.glb` the level is exported there for review and nothing is saved; without it, it goes to `models/production/` like the others.

Then **look at it**: open the `.glb` in Blender (File, Import, glTF) or any glTF viewer, under a strong light. A good triangle count does not prove good shading.

## Compressing a finished asset

The export is never compressed, so a model being worked on stays easy to inspect and re-export. Once an asset is finished, run `pnpm start:tools-glb-compress` at the repo root: it makes several compressed versions in memory (quantized, Meshopt, Meshopt plus simplification, or your own settings), lets you flick between them with the plastic look, and writes the one you pick over the `.glb` in `models/production/`. The choice is saved in `models/production/compression.json`; after a new export from Blender, compress again. See [`tools/glb-compress/README.md`](../tools/glb-compress/README.md).

## Making a game copy for a new asset

1. Finish the source and get it approved. All its parts go in a `SOURCE` collection, with role materials (`M_Rouge`, `M_Creme`, …).
2. Copy `build_vh_tractor_a_game.py` to `build_<asset>_game.py`. Change the asset name (`VH_Tractor_A` becomes for example `PR_Fence_A`), the texture label and the export path.
3. Fill the reduction lists with the asset's part names (see below), run it, and read the heaviest-parts list.
4. Adjust until it is under the budget and looks right.

## How to reduce triangles without breaking the look

What the tractor taught us:

- **Big smooth panels** (hood, fenders, a roof): don't reduce them. Reducing them crumples the shading. Give their rounded edges fewer segments instead.
- **Boxy parts** (frames, axles, steps): `("pre_planar", 3)`. It removes useless cuts on flat faces but keeps the rounded edges clean.
- **Round parts built as rings** (tyres, rims, pipes, rings): `("unsub", 1)` or `("unsub", 2)`. It removes every other ring.
- **Small or dark things the camera barely reads** (tyre lugs, rivets, hub caps, a perforated muffler): a number such as `0.3`, which keeps 30 % of the triangles. It is rough, so only use it where nobody looks closely.
- **Details that are only colour** (vents, strips, rivets, holes): the next step is to paint them into the texture instead of modelling them.

What the first house added (hundreds of small parts: 346 stones, 508 tiles, about 750 ivy leaves; the house was reworked on 2026-12-10 with far fewer, bigger parts, see [Buildings](../rules/blender-visual-plastic.md#buildings)):

- **Many small identical parts** (stones, tiles): a collapse number, and remove their bevel first (`bevel_keep` of `0`), or the bevel alone costs more than the part.
- **More parts than palette cells** (256): `share_cells=True`. Parts with the same material and shade share a cell; each material gets `shades` (4) shades of its colour variation.
- **Faces nobody sees**: `cull_faces` removes faces that point down (tile undersides) or towards the middle of the asset (backs of wall stones). `cull_hidden` removes faces with another surface a few centimetres in front of them. Only for a camera above the ground.
- **Leaves, grass, flowers**: keep one in two or three (the build script's `THIN`), and collapse flowers hard.
- **Small trims** (frames, shutters, arch stones with 5 to 15 mm bevels): drop the bevel. The game camera does not see it.

## Triangle budgets (game copy)

| Prefix | Kind | Target | Hard max |
|---|---|---|---|
| `CH_` | character | 3,000 | 5,000 |
| `VH_` | vehicle | 10,000 | 15,000 |
| `PR_` | prop | 800 | 1,500 |
| `EN_` | environment piece | 500 | 1,500 |
| `WP_` | weapon | 300 | 800 |

Buildings have no prefix of their own: rules §2 gives a large prop or building 2,000 (max 4,000). The farmhouse `EN_House_A` is a hero piece like the tractor, so its build script checks it against the vehicle budget (10,000, max 15,000) (Émilien, 2026-12-10).

The whole scene should stay under 150,000 triangles. With about 25 assets planned, only the hero pieces (like the tractor, 14,330) should get near their hard max.

## What the colour textures are

The game copy has one material, `M_<Name>`, with small 256 px textures. Each part gets one 16 px square:

- `T_<Name>_BaseColor`: the part's colour.
- `T_<Name>_ORM`: roughness (green) and metalness (blue). It looks pink as an image; that is normal. Skin assets have a baked one instead (see [Skin ORM](#skin-orm-baked-ambient-occlusion-for-the-skin-look)).
- `T_<Name>_Coat`: how much clear varnish each part has (red channel) and how sharp it is (green). Made when something is varnished.
- `T_<Name>_Emissive`: what glows (headlights). Only made when something glows.

The glossy plastic look is drawn by the game's code, not baked into the colours: three.js reads the Coat texture and adds the varnish and reflections. The slight translucency of the Blender render stays in Blender. Each `.glb` gets its gloss values in a look file, made and saved with the Plastic look tuner (`pnpm start:tools-plastic-tuner` at the repo root; see [`packages/plastic/README.md`](../packages/plastic/README.md#tuning-a-look-the-plastic-look-tuner)).

## Skin ORM: baked ambient occlusion for the skin look

The cow and the rigged udder (`PR_Udder_B`) are drawn with the skin look (`packages/plastic/src/SkinLook.ts`, after the characters of no.merci-michel.com), which needs ambient occlusion that changes across a part. A palette cell can't hold that, so their build scripts call `scripts/gob_skin_bake.py`:

- a second UV map, `UVMap_Lightmap` (Smart UV Project, no overlaps); `UVMap` stays first and keeps the palette;
- `T_<Name>_ORM` baked on it with Cycles: **R** ambient occlusion (rest pose, only the asset itself occludes: no `REF_` ground), **G** roughness and **B** metalness copied from the palette values. It replaces the palette ORM of that asset;
- the material reads it through `UVMap_Lightmap` and sends R into a "glTF Material Output" group, so the `.glb` has an occlusion texture on `TEXCOORD_1` (three.js `aoMap`).

Each script sets the texture size and the AO ray length (`SKIN_SIZE`, `SKIN_AO`): the udder 512 px and 0.12 m, the cow 1024 px and 0.25 m. The ray length is about the size of the creases that should darken. The bake takes a few seconds. The cow's `.glb` grows from 0.36 to 1.2 MB with it; compress it once the look is approved.

## The cow: a textured, animated asset

`CH_Cow_A` doesn't fit the palette script: its black spots are painted into a texture, and it has a rig with two animations. `scripts/build_ch_cow_a_game.py` makes its game copy instead:

- **One material** `M_Cow_A`. `T_Cow_A_BaseColor` (1024 px) holds the white coat with its spots in its bottom-left 7/8, and one 128 px cell per other colour (pink, horns, hooves, collar, bell, nostrils) along the top. `T_Cow_A_Coat` (256 px) uses the same layout. `T_Cow_A_ORM` (1024 px) is the skin ORM below.
- **Triangles:** the body, head, muzzle and legs are never reduced. Each small part (ears, eyes, horns, hooves, bell, udder, collar) is collapsed on its own with its own ratio. That gives 5,560 triangles (Émilien's pick) instead of 10,604, and it looks almost the same.
- **Rig and animations** are exported with the mesh: the `CH_Cow_A_Rig` armature, and the actions `CH_Cow_A@Idle` and `CH_Cow_A@Walk`.

```bash
"/Applications/Blender 2.app/Contents/MacOS/Blender" -b models/source/characters/CH_Cow_A.blend --python models/scripts/build_ch_cow_a_game.py
```

This exports `models/production/characters/CH_Cow_A.glb` and doesn't save the `.blend`, so the source stays as you left it. To compare levels first, add `-- <folder> 10k 5k`: both levels are exported there with renders, and production is left alone.
