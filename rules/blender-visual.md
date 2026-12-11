# Projet Gob: Blender visual rules

Version 1.0, 2026-12-09, by Émilien. How a model **looks** in the Blender source: proportions, shapes and materials.
The technical and realtime rules (scale, budgets, naming, UVs, export) are in [`blender-models.md`](blender-models.md). Its §12 says what the game export copy does where these rules can't run in three.js; for game assets, the technical file wins where the two conflict. Camera view and screen orientation are still to be decided.

**Target look:** the plastic toy style in [`blender-visual-plastic.md`](blender-visual-plastic.md) (Émilien, 2026-12-09). Where the two files differ (proportions, bevels, materials), the plastic file wins; this file stays the base for anything it doesn't cover.

## Proportions

1. Start from one real reference of the object and note its real dimensions in metres. Model at scale 1.0, front facing −Y, up is +Z, origin on the ground at the centre ([technical §1, §7](blender-models.md)).
2. Keep every main ratio within 10% of the reference (length to height, big part to small part, thickness to width). Exaggerate at most one or two signature details, by up to 20%.
3. Name the 3 to 5 proportions that make the object recognisable (for a tractor: rear wheel to front wheel, hood width, wheelbase) and check them before adding detail.
4. Thin things stay thin: sheet metal, panels and rims are 0.02 to 0.03 m thick, rods 0.01 to 0.03 m. Never thicken a part to hide a modelling error.
5. Round things are round: wheels, lamps and tanks use 16 to 32 sides (the game export may lower this, §12).

## Shapes and details

- Show the real structure: frame, supports, axles, hinges, bolts and brackets are visible and attached to something. Nothing floats.
- Every opening or panel gets a frame, ledge or lip.
- Bevel width is 2 to 5% of a part's smallest dimension, between 0.004 and 0.07 m, 1 to 3 segments, angle limit 40°, harden normals on. Large soft shapes (tanks, hulls) take the top of that range.
- Straight by default. Any tilt is under 2°, and surfaces are flat, never wobbly. The crooked look belongs to the older toy versions only. Exception: buildings may be warped as a whole (bulging walls, a slight lean, a sagging ridge), see the plastic style's [Buildings](blender-visual-plastic.md#buildings) (Émilien, 2026-12-10).
- Repeated parts (lugs, slats, bolts, tiles) are real geometry, spaced evenly, with small random size or colour offsets.
- Functional detail beats decoration: one believable control, gauge or latch is worth more than ten random greebles.

## Materials

The finish is plastic: clean colour under a soft coat. No painterly noise, no watercolour, no rust spots, no outlines, no cel shading. Each object uses these five roles, whatever its colours:

| Role | Roughness | Coat | Examples |
|---|---|---|---|
| Main paint | 0.26 | 0.75 | body, walls, hull |
| Accent paint | 0.30 | 0.65 | rims, trim, doors |
| Dark structure | 0.28 | 0.60 | frame, seat, roof beams |
| Bare metal | 0.34 | 0.35 | rods, slats, handles, exhaust |
| Matte soft | 0.70 | 0 | rubber, rope, fabric, wood |

- On every painted or metal role: coat roughness 0.08, specular IOR level 0.6, subsurface weight 0.18 with radius (0.45, 0.2, 0.12).
- Matte soft keeps subsurface 0. Glass and lamps use emission only (1.0 to 1.2), warm amber for lamps, red for tail lights.
- Colour variation is one per-object random value offset of 4 to 8% (Object Info Random). Large natural surfaces (stone, tiles, grass) may go up to 24%.
- Pick colours from the palette of the style guide (warm, natural, one strong accent; see the tractor history in `journey/sources/`). The main paint is saturated; if it reads brown, raise the value, not the roughness.
- In the Blender source each role is its own material, named `M_Name` ([technical §4](blender-models.md#4-naming)), e.g. `M_Rouge`. The game export bakes them into one material ([technical §12](blender-models.md#12-blender-source-versus-game-export)).
