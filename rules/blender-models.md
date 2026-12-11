# Projet Gob: Blender model rules

Version 0.2, 2026-12-09. Target: game in **three.js**, running on an arcade cabinet.
§1 to §10 are the **technical** (realtime) rules. Émilien's **design** rules, how a model looks in the Blender source, are in [`blender-visual.md`](blender-visual.md) (§11 points to it). §12 says how the two meet: the Blender source follows the visual rules, the game export copy follows §1 to §8. Lines marked ⚠ depend on design choices still open (camera view, screen orientation, gameplay grid).

---

## 1. Scale and units

- Scene units: **Metric, Unit Scale 1.0, 1 Blender unit = 1 metre**. three.js uses the same scale, so a 1.8 m character is 1.8 in the game.
- Reference sizes (keep a `REF_scale` collection in the template file, never exported):
  - Player character: 1.8 m tall
  - Door: 1 × 2.1 m
  - Gameplay grid tile: 1 × 1 m ⚠ (if the game uses a grid)
- **Apply all transforms before export** (Ctrl+A → All Transforms). Object scale must be (1, 1, 1) and rotation (0, 0, 0).
- Blender is Z-up, three.js is Y-up. Do **not** rotate by hand: model with Z up and **−Y as the front** (Blender "Front" view looks at the front of the model). The glTF exporter's "+Y Up" option converts it, and the model then faces **+Z** in three.js.

## 2. Polycount budgets (triangles, per model, LOD0)

Arcade hardware is fixed, so we budget for the weakest target. Counts are triangles after triangulation.

| Category | Budget | Hard max |
|---|---|---|
| Player character | 3,000 | 5,000 |
| Enemy / NPC | 1,500 | 3,000 |
| Boss | 5,000 | 8,000 |
| Vehicle (e.g. the tractor) | 8,000 to 10,000 | 15,000 |
| Weapon / pickup / small prop | 300 | 800 |
| Medium prop (crate, barrel, tree) | 800 | 1,500 |
| Large prop / building | 2,000 | 4,000 |
| Hero building (e.g. the farmhouse) | 10,000 | 15,000 |
| Environment tile / modular piece | 500 | 1,500 |
| Whole visible scene | 150,000 | 250,000 |

- Draw calls matter more than triangles in three.js: aim for **under 150 draw calls per frame**. One mesh + one material = one draw call, so prefer **one material per model**.
- No LODs at first (fixed camera distance). Add `_LOD1` only if profiling asks for it.
- Budgets apply to the **game export copy** (§12), not to the Blender source, which may be heavier.

## 3. Topology

- Quads while modelling, triangles are fine in the final mesh. No n-gons with more than 4 sides on deforming parts.
- No hidden faces, no internal faces, no faces that are never seen by the fixed camera ⚠ (e.g. bottoms of static props sitting on the ground: delete them).
- No non-manifold geometry, no loose vertices, no zero-area faces, no doubled vertices (Merge by Distance 0.0001).
- Normals point outward (Recalculate Outside). Use **Shade Auto Smooth** with the Bevel modifier's harden normals ([visual rules](blender-visual.md)), and mark hard edges as sharp, not by splitting the mesh. No flat-shaded style.
- Characters that animate: edge loops at elbows, knees, shoulders, hips, mouth (3 loops per bending joint).
- Modifiers (Mirror, Bevel, Array…) are allowed while working, but **applied** in the export copy (the exporter can apply them; see §8).

## 4. Naming

Pattern: `PREFIX_Name_Variant`, PascalCase, ASCII only, no spaces, no accents.

| Prefix | Use |
|---|---|
| `CH_` | Characters (player, enemies, bosses) |
| `PR_` | Props |
| `VH_` | Vehicles (tractor, carts) |
| `EN_` | Environment / modular pieces |
| `WP_` | Weapons |
| `FX_` | Meshes used by effects |
| `UI_` | 3D objects used in menus / attract mode |
| `COL_` | Simplified collision mesh (not rendered) |
| `REF_` | Reference objects, never exported |

- Object, mesh data and file share the same name: object `PR_Barrel_A`, mesh `PR_Barrel_A`, file `PR_Barrel_A.blend` / `PR_Barrel_A.glb`.
- Materials: `M_Name` (e.g. `M_Palette`, `M_Glow_Red`, `M_Rouge`). No version prefix such as `I_`: one look per model, so looks can't mix. Textures: `T_Name_Type.png`, types: `BaseColor`, `Normal`, `ORM` (occlusion-roughness-metallic packed), `Emissive`.
- Bones: `DEF-` prefix for deform bones, `.L` / `.R` suffix for sides (Blender mirror convention).
- Animations (actions): `CH_Name@Idle`, `CH_Name@Run`, `CH_Name@Attack01`.

## 5. Materials and textures

- Only **Principled BSDF** (it exports to three.js `MeshStandardMaterial`). No procedural nodes in the export: they don't export. Bake them to textures (§12). The Blender source may use them for the look ([visual rules](blender-visual.md)).
- **One material per model** when possible (two at most, e.g. a second emissive one), to keep draw calls low.
- Texture sizes are powers of two. Max: 1024 for characters and bosses, 512 for props, 256 for small items.
- Textures are saved as PNG in source; compression to KTX2 happens at build time, not in Blender.
- Pack occlusion, roughness and metallic into one `ORM` texture (R = occlusion, G = roughness, B = metallic), as glTF expects.
- Transparency: avoid. If needed, use Alpha Clip (cutout), not Alpha Blend.
- Every model bakes its material roles ([visual rules](blender-visual.md)) into **one palette/atlas `BaseColor` texture plus one `ORM` texture** (§12). Shared textures across models are allowed and encouraged: models sharing a material can be batched.

## 6. UVs

- Every exported mesh has **exactly one UV map** named `UVMap` (a second one, `UVMap_Lightmap`, only if we later bake lightmaps).
- No overlapping UVs except on purpose (mirrored parts, palette cells).
- Models using a shared palette/atlas: UV islands may be scaled down inside their colour cell (overlap allowed there).
- Textured models: 4 px padding at 512, 8 px at 1024; consistent texel density across models of the same category.

## 7. Origins and pivots

- Characters, props, buildings: origin at **bottom centre** (on the floor, at the centre of the footprint).
- Modular environment pieces: origin at a **grid corner** ⚠, so they snap.
- Doors, levers, rotating parts: origin on the **hinge / axis**.
- Weapons: origin at the **grip**.
- The object sits at world origin (0, 0, 0) in its own file before export.

## 8. Export (glTF 2.0 binary)

File → Export → glTF 2.0, preset saved as **"Gob_GLB"**:
- Format: **glTF Binary (.glb)**
- Include: Selected Objects only (or the `EXPORT` collection); no cameras, no lights
- Transform: **+Y Up** ✔
- Data: Apply Modifiers ✔, UVs ✔, Normals ✔, Vertex Colours only if used, Materials: Export
- Images: Automatic (PNG); compression is done in the build pipeline (KTX2 for textures, Meshopt or Draco for geometry with `gltf-transform`), not in Blender
- Animation: actions exported as separate clips, "Always sample" off, NLA strips off unless needed
- Collision meshes (`COL_`) are exported in the same file but hidden in game (three.js code finds them by prefix).

## 9. Folder structure

```
rules/
  blender-models.md           ← this file
models/
  scripts/
    gob_check.py              ← validation + export script (see §10, to be added)
  templates/
    Gob_Template.blend        ← units, collections, REF_ scale guides, export preset (to be added)
  source/                     ← .blend files (one asset per file) and source PNG textures
    characters/  props/  environment/  weapons/  fx/
  production/                 ← exported .glb (what three.js loads), same subfolders
```

The game loads models from `models/production/`; nothing in `production/` is edited by hand, it is always re-exported from `source/`.

Inside every .blend: a collection `EXPORT` (what goes to the game) and a collection `WIP` (references, booleans, high-poly sources, never exported).

## 10. Making models efficiently with the Blender MCP

The Blender MCP lets Claude run Python in your open Blender (`execute_blender_code`), read the scene (`get_objects_summary`) and look at it (`get_screenshot_of_window_as_image`, `render_thumbnail_to_path`). What makes it fast and consistent is giving it the same starting point and the same checks every time.

**Setup once**
1. Build `Gob_Template.blend` (Claude can generate it through the MCP): metric units, `EXPORT` / `WIP` / `REF` collections, the 1.8 m scale dummy, the export preset.
2. Put `gob_check.py` in `models/scripts/` (not in the repo yet). It checks a model against these rules and exports it.
3. Keep this file in the repo so every Claude session reads it first.

**Per model (loop of ~5 to 15 minutes)**
1. **Brief**: one short request with: name with prefix, category (for the budget), size in metres, 1 to 3 reference images or a sketch, colours or materials to use.
   Example: *"Make `PR_Barrel_A`: medium prop, 1.0 m tall, 0.6 m wide, wooden staves with two metal rings. Follow rules/blender-models.md."*
2. **Blockout**: Claude builds primitive shapes at the right scale next to the `REF` dummy, then sends a screenshot from the game camera angle ⚠. You approve the silhouette before any detail: this is the cheapest moment to change things.
3. **Detail**: Claude refines in small steps (one Python call per part, named parts), screenshotting after each big step. Ask for changes in plain words ("rings thicker, barrel more bulgy").
4. **UV + material**: Claude unwraps and assigns the material, following §5, §6 and the design rules.
5. **Check**: run `gob_check.py`. It reports scale, transforms, origin, triangle count against the budget, naming, UV map, material, non-manifold geometry. Fix until it says PASS.
6. **Export**: the script exports the `.glb` to `models/production/<category>/`, then Claude renders a thumbnail for the asset list.

**Tips**
- One asset per .blend file, one request per asset: long sessions with many objects confuse the scene state.
- Ask Claude to work in **small Python calls** (one part per call) instead of one huge script: errors are easier to fix and you can stop it early.
- Give dimensions in metres, not "small" or "big".
- For a family of assets (barrels A/B/C, enemy variants), make A first, approve it, then ask for variants by duplication and edits: much more consistent than starting over.
- Always review from the **game camera angle** ⚠: details the camera never sees are wasted budget.
- Keep a `models/assets.md` list (name, status, tris, who approved) so nothing gets lost.

## 11. Design rules

The target look is the plastic toy style in [`blender-visual-plastic.md`](blender-visual-plastic.md), which overrides [`blender-visual.md`](blender-visual.md) where they differ. The visual rules (proportions, shapes and details, materials in Blender) are in [`blender-visual.md`](blender-visual.md). They describe the Blender source; §12 says how the game export copy differs. For game assets, this file wins where the two conflict.

## 12. Blender source versus game export

The Blender source follows the visual rules ([`blender-visual.md`](blender-visual.md)) for the look. The game gets a **separate export copy** (in the `EXPORT` collection or its own file) that follows §1 to §8. Decided by Émilien, 2026-12-09.

| Topic | Blender source ([visual rules](blender-visual.md)) | Game export copy |
|---|---|---|
| Materials | Five roles, one material each | **One material per model** (two at most, e.g. a second emissive one): the roles are baked into one palette/atlas `T_Name_BaseColor` texture plus one packed `T_Name_ORM` texture |
| Colour variation | Object Info Random node, 4 to 8% (24% on natural surfaces) | Baked into the `BaseColor` texture. No procedural nodes in the export |
| Coat | Per role (visual rules table) | **Baked as data, drawn in code** (Émilien, 2026-12-10): each part's coat weight and coat roughness go into a `T_Name_Coat` palette (R = weight, G = roughness), exported as the glTF clearcoat extension on the same single material. The `.glb` stays simple. three.js applies the plastic gloss in code (clearcoat, environment map, live tweaks in the debug GUI) and can drop the clearcoat if the cabinet is slow |
| Subsurface | Weight 0.18 on painted and metal roles | **Blender only**: it doesn't export to glTF. The game fakes the slight translucency in code if needed |
| Specular IOR level | 0.6 | Not exported; default specular in three.js |
| Emission (lamps, glass) | Emission 1.0 to 1.2 | Kept, as an `Emissive` texture or the second (emissive) material |
| Bevels | 1 to 3 segments | **1 segment**, applied |
| Round parts | 16 to 32 sides | 16 to 32 sides only on round parts the camera sees (wheels, lamps, tanks); **rods 8 sides** |
| Triangles | No limit | §2 budget for its category (vehicles: 8,000 to 10,000, hard max 15,000) |

Workflow: finish and approve the look in the source, then make the export copy, lower bevels and sides, bake colour, roughness/metallic and coat to the palette textures, assign the single `M_Name` material, run `gob_check.py` on the copy and export.

Reducing triangles in the export copy (learned on `VH_Tractor_A`, 2026-12-10):
- Never decimate big smooth panels (hoods, fenders, bodies): a collapse decimate crumples their shading. Lower their bevel segments instead.
- Boxy parts: a planar dissolve placed **before** the bevel, so the bevel and its hardened normals stay clean.
- Round parts built as grids (tyres, rims, rings, pipes): Decimate Un-Subdivide, 1 or 2 iterations. Not on parts that aren't grids (lugs, domes, perforated parts): they turn spiky or serrated.
- Collapse decimate only on small or dark parts the camera barely reads, and drop their custom normals.
- Check the result by re-importing the `.glb` and looking at it under a strong light, not only by the triangle count.

Learned on `EN_House_A` (2026-12-10), a source of 2,400 small parts:
- Many small identical parts (stones, tiles): remove their bevel, then collapse them. A collapse keeps the outline, not the roundness: rounded tile tips become pointed.
- More parts than the 256 palette cells: parts of the same material share cells, with the colour variation rounded to 4 shades per material.
- Delete the faces a camera above the ground never sees (§3): undersides of roof tiles, backs of wall stones.
- Thin out foliage (keep one leaf in three) and leave the garden (grass, ground flowers, bushes, path) to the game.

## 13. Compression: when and how

Decided by Émilien, 2026-12-11.

- **Never compress automatically while an asset is being worked on.** No decimate, dissolve, bevel reduction or other triangle cut runs on `.blend` source files during modelling or look work. The source stays full quality until the asset is approved.
- **Compression happens at export, on request only.** When Émilien asks for a game copy, the export copy (§12) is made from the approved source. The source file itself is never reduced.
- **Several versions to choose from.** Each compression produces a few levels (for example light, medium, heavy), each with its triangle count and a `.glb` file. Émilien picks one. The levels are previewed quickly in the GLB viewer tool (built in another thread, not yet in the repo), so the choice is made by looking at the result, not by the triangle count alone.
- The chosen level is the one exported to `models/production/<category>/`. The other levels are not kept in the repo.
