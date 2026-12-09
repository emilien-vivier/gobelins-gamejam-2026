# Tractor model: workflow and style guide (history)

> **History only.** This is the workflow and look Émilien used to make the tractor exploration models (`exploration/tractor/tracteur_plastique.blend`, `exploration/tractor/tracteur_realiste.blend`), shared on 2026-12-09 as a Claude Doc. It records how the tractor was made. It is **not** a project rule: the rules for game models are in [`rules/blender-models.md`](../../rules/blender-models.md), which this file does not change. Some points here differ from those rules (French names, file locations, budgets); the rules win.

Every Blender production follows one look: chunky, softly rounded, handmade-feeling objects with clean matte colour, lit by low golden sun and a shallow miniature-style depth of field, as in the Tiny Glade reference.

## Shapes and proportions
- Chunky and toylike: thick walls, oversized details (door hinges, rivets, lamps, chimney caps), wheels and roofs larger than real life.
- Every edge is softened. Bevel modifier (width 0.02 to 0.11 depending on part size, 2 to 3 segments, angle limit 40°).
- A little crooked, never broken: tilts under 5° and surface wobble under 0.015 m. Rounder and straighter is always safer.
- Handmade feel comes from variation, not noise: stones, tiles, planks and leaves each get their own random size, tilt and colour offset.
- Hide nothing behind a flat face: frame, ledge, lintel or sill around every opening.
- Real-world scale in metres: tractor about 2.9 m long, house about 5 m by 4 m, door about 2.3 m high.

## Materials
No painting effect: no blotchy noise textures, no rust spots, no outlines, no cel shading. Colour is clean and flat and only varies in three quiet ways:
1. Per object: random value offset of ±4 to 8% (Object Info Random output).
2. Per height: optional soft vertical gradient (about ±10%).
3. Ground only: one very large, low-contrast two-tone patch noise (scale 0.35, no detail).

All shaders Principled BSDF. Roughness 0.5 to 0.97, nothing glossy, specular IOR level 0.3. Metallic 0 except steel (0.5) and dark metal (0.15). Lamps and windows use emission only. Values are Blender linear RGB.

| Material | RGB | Roughness | Variation |
|---|---|---|---|
| Red paint (tractor body, hubs) | 0.50, 0.065, 0.035 | 0.62 | 5% + height gradient 10% |
| Cream (rims, grille frame) | 0.72, 0.54, 0.30 | 0.70 | 4% |
| Dark slate metal | 0.055, 0.065, 0.085 | 0.60 | 8%, metallic 0.15 |
| Steel | 0.36, 0.33, 0.28 | 0.50 | 6%, metallic 0.5 |
| Rubber | 0.028, 0.026, 0.026 | 0.92 | 10% |
| Headlight glass | 1.0, 0.72, 0.34 | 0.30 | emission 1.2 |
| Honey stone | 0.54, 0.36, 0.16 | 0.92 | 20%, light bump |
| Cream stone | 0.70, 0.57, 0.36 | 0.92 | 14%, light bump |
| Terracotta roof tile | 0.52, 0.13, 0.045 | 0.85 | 24% |
| Sage shutters | 0.26, 0.37, 0.23 | 0.80 | 14% |
| Slate-blue door | 0.085, 0.16, 0.25 | 0.78 | 12% |
| Grass | 0.20, 0.30, 0.075 | 0.95 | soft two-tone patches |
| Dirt path | 0.62, 0.34, 0.16 | 0.97 | light bump |
| Rock | 0.47, 0.40, 0.31 | 0.95 | 10%, bump |

Houses keep stone-to-stone and tile-to-tile variation (up to 24%), the signature of the reference. Vehicles and props stay tighter (4 to 8%).

## Lighting and atmosphere
EEVEE with ray tracing, shadows, fast GI and volumetric shadows on, AgX view transform, Medium High Contrast look.

| Light | Type | Strength | Colour (RGB) | Direction |
|---|---|---|---|---|
| Sun (key) | Sun, angle 5° to 7° | 5.0 to 5.5 | 1.0, 0.66, 0.34 | elevation about 25°, low and golden |
| Cool sky fill | Sun, angle 30° | 0.9 | 0.62, 0.75, 1.0 | opposite the key, higher |
| Warm bounce | Area, size 6 m | 30 to 70 W | 1.0, 0.72, 0.42 | low at ground level, aimed at the subject |
| Practical lamps | Point, radius 0.12 | 20 to 25 W | 1.0, 0.55, 0.20 | at lanterns and windows |

- Sky: world gradient from warm peach (0.95, 0.70, 0.42) at the horizon to soft blue (0.40, 0.52, 0.70) overhead, strength 0.8 to 0.9.
- Haze: large cube with Principled Volume, colour (1.0, 0.82, 0.60), density 0.004 to 0.006, anisotropy 0.5. Above 0.008 it washes out colours.
- Exposure: between −0.25 and 0. Shadows soft and coloured, never pure black.
- Direction: key light from the side or slightly behind the subject so edges catch gold and shadows fall toward the camera.

## Camera and depth of field
- Viewpoint: raised three-quarter view, about 35° to 40° above the ground, subject slightly off-centre.
- Lens: 65 to 85 mm on a 36 mm sensor (long lens flattens the scene, miniature look).
- Depth of field: on, aperture f/1.2 to f/1.4, focus on the main subject.
- Foreground: one blurred element (leaves, flowers, tree edge) near a corner.
- Distance: subject plus about the same amount of surrounding scenery, never a close-up.
- Render size: 1600 by 1000 for previews, EEVEE samples 96 to 128.
To reproduce the framing, aim the camera at the subject, then set `focus_distance` to the distance from camera to the front of the subject.

## Environment dressing
No subject sits on an empty plane. Always add:
- Ground: large plane in two-tone moss green with a winding dirt path (about 2.5 m wide) under or beside the subject.
- Grass: 1,000 to 2,200 small tufts of 14 blades each, three greens, off the path and away from the subject; about 1.5x denser near path edges.
- Flowers: clusters of 4 to 12 lupine spikes (purple, lilac, blue, white, a little pink), plus small flowers in window boxes and at bush bases.
- Rocks: 5 to 8 noise-displaced boulders in warm beige, scaled 0.45 to 1.2, partly sunk into the ground.
- Trees: faceted foliage clusters on thin trunks, 6.5 to 9 m high, behind and at the frame edge so depth of field blurs them.
- Small props: lanterns, flower boxes, ivy, stepping stones or a wooden bench, with a warm glow or colour accent.
Colour balance: about 50% green, 30% warm earth and stone, 15% subject colour, 5% flower accents.

## File and scene conventions
- Files: one `.blend` per asset in Documents, named `<asset>_<variant>.blend` (e.g. `tracteur_inspi.blend`, `maison_golden.blend`). Never overwrite an earlier variant: Save As, or add a new Scene in the same file.
- Scenes: one scene per look, named after the look (`Tracteur_Golden`, `Tracteur_Inspi`).
- Collections: the asset, `Decor_*` for dressing, `Lumiere_*` for lights, camera and haze. Keep the asset separate so it can be hidden or exported alone.
- Hierarchy: one root empty per asset. Moving parts (wheels, steering wheel, doors) get their own pivot empty at their axis.
- Names: French, `Pièce_Coté` style with `G` and `D` as seen from the driver or the door, e.g. `Roue_AV_G`.
- Materials: prefix by version, such as `I_` for the Inspi look, so looks never mix.
- Units: metres, scale 1.0, front of the object facing −Y in Blender.
- Saving: save before and after every big operation, keep the auto `.blend1` backup.
- Viewport: after a preview, restore Solid mode and overlays.

## Game export budget for three.js
The beauty scene is for renders. A game asset is a separate, lighter file.

| Asset | Triangles | Meshes | Materials |
|---|---|---|---|
| Vehicle | up to 15,000 | 6 (body, 4 wheels, steering wheel) | 2 |
| Character | about 10,000 | 1 | 1 |
| House | to be set (the beauty cottage is 215,000) | merge by moving part | 2 |

- Quads wherever possible, no n-gons, circles of 6 to 24 sides, bevels baked into geometry.
- Merge static parts into one mesh, one pivot per moving part.
- Bake colour variation into one 2048 px base-colour texture on a shared UV atlas. Roughness constant, metallic 0.
- Export GLB with `export_yup`, modifiers applied, no lights or cameras, 3 MB or less.
- Recreate the golden-hour light, haze and depth of field in three.js; they are not in the file.

## Checklist before calling a scene done
- Shapes rounded, chunky, almost straight, beveled edges.
- Materials clean and matte, no blotchy noise, no outlines.
- Colours from the palette table, with per-object variation.
- Golden low sun, cool fill, warm bounce and light haze set.
- Camera raised, 65 to 85 mm, f/1.2 to f/1.4, subject in focus.
- Ground, path, grass, flowers, rocks and trees around the subject.
- Collections, names and materials follow the conventions.
- File saved under a new name, viewport restored to Solid with overlays on.
- Game asset: triangle budget, one atlas texture, GLB tested.
