# Projet Gob: plastic toy style

Version 0.1, 2026-12-09. Taken from Émilien's `tracteur_plastique.blend` (scene `Tracteur_Plastique`, collection `Tracteur_Inspi`), which Émilien chose as the target tractor.
This is the **target look** for game objects. Where it differs from [`blender-visual.md`](blender-visual.md) (the realistic style), this file wins. The technical rules in [`blender-models.md`](blender-models.md) still win for the game export copy (§12: one baked material, coat baked as data for the game's code, budget).

## Proportions: a chunky toy built on a real layout

1. Keep the real machine's layout (a 1950s open tractor) and its part list, but make the masses **chunky**: big wheels, wide stance, tall soft hood. Do not hold ratios to 10% of the reference.
2. The tractor's key ratios (measured):

| Ratio | Plastic tractor | Real tractor (about) |
|---|---|---|
| Rear tyre diameter / front tyre diameter | 1.50 / 0.80 m = 1.9 | 1.6 to 1.8 |
| Tyre width / tyre diameter | 0.49 / 1.50 = 0.33 (front 0.26 / 0.80) | about 0.22 |
| Rear track / wheelbase | 1.64 / 1.73 = 0.95 | about 0.75 |
| Hood width / rear track | 0.64 / 1.64 = 0.39 | about 0.38 |
| Hood height / hood width | 0.65 / 0.64 = 1.0 | about 0.8 |
| Overall size (L × W × H to the steering wheel) | 3.16 × 2.23 × 1.67 m | 2.9 × 1.6 × 1.35 m |

3. Small parts are oversized so they read from far away: bolts and rivets 0.05 m, grille bars 0.03 m, steering column 0.06 m, spokes 0.04 m, fender side panels 0.035 m.
4. Round things are smooth: tyres, rims, lamps and the steering wheel use 32 or more sides.

## Shapes and details

- **Big soft bevels** on the body masses: 15 to 25% of the part's smallest dimension, 3 to 5 segments. For example, hood 0.095 m × 5, transmission 0.11 m × 4, dashboard 0.09 m × 5, chassis and bumper 0.035 to 0.05 m × 3. Small parts get 0.007 to 0.025 m × 2.
- Shading is smooth everywhere.
- The real structure is visible and attached: chassis rail, engine block with three cylinder caps a side, transmission, axle trumpets, front axle and pivot, footboards with steel tread strips, a front bumper with two bolts.
- **Readable functional details:**
  - rivets on the hood and fenders
  - five dark vent slots on each side of the hood
  - a radiator cap with a pin
  - two dash gauges with needles
  - a seat pan with a dark rim, a spring and four rivets
- Fenders have three parts: a curved band, a rolled hem along the edge and a flat side panel. They sit on a dark support with three rivets.
- Lamps have three parts: a shell, a steel ring and a glowing glass. Headlamps sit on dark stalks with a red shell. Tail lights have a dark shell on a small foot.
- **Exhaust:**
  - a dark flange on the hood and a dark lower pipe
  - a wider steel silencer with a soot core and dark collars and caps
  - a dark bend at the top, with a steel lip and a soot inside at the opening
- **Gear lever:** a dark base, a steel tube, a dark grip, and a steel trigger and its clip.
- Mud lugs are real geometry: 32 per rear tyre.
- Openings and insides (grille back, vents, exhaust core and opening) use the black soot role, so they read as depth.

## Buildings

Learned on the farmhouse `EN_House_A` (Émilien, 2026-12-10). A building is seen from above and from far away, next to the chunky tractor, so it follows the tractor's logic: few details, each one big.

- **Few, oversized details.** No small repeated parts the camera cannot read: big roof tiles (10 across a 5.4 m roof, not 40), a handful of large stones (big corner stones, a few loose ones under the windows) instead of hundreds of wall stones, a tall chimney with big pots. No flower boxes, ivy, lanterns, hinges or nails.
- **Middle level for joinery:** a square door of 3 vertical planks in one stone frame that goes all the way round; shutters as solid panels with 2 horizontal battens; windows keep their cross and the wooden lintel above.
- **Warped as a whole:** one lattice (`Lat_Maison`, first modifier on every part) bulges the walls, widens the base and sags the ridge. The lean stays mild: about 0.1 m at the eaves.
- **Nothing pokes through:** stones stay clear of windows, shutters and the door; the top tile rows stop under the ridge tiles.
- Steps are rectangular slabs with round corners in plan.

## Materials

The finish is glossy plastic: saturated clean colour, a strong clear coat and a slight translucency. There's no noise or texture on the object. Six roles plus two lamp colours. Colours are linear RGB.

| Role (name) | Colour | Roughness | Metallic | Coat | Variation | Used for |
|---|---|---|---|---|---|---|
| Main paint (`M_Rouge`) | 0.229, 0.003, 0.007 deep red | 0.28 | 0.29 | 0.75 | ±5% | hood, transmission, fenders, seat, hubs, lamp shells |
| Accent paint (`M_Creme`) | 0.72, 0.54, 0.30 cream | 0.30 | 0 | 0.65 | ±4% | rims, grille frame, gauge faces |
| Dark structure (`M_Ardoise`) | 0.055, 0.065, 0.085 slate | 0.28 | 0.15 | 0.60 | ±8% | chassis, axles, engine, bumper, steering wheel, supports |
| Bare metal (`M_Acier`) | 0.36, 0.33, 0.28 warm steel | 0.34 | 0.5 | 0.35 | ±6% | bolts, rivets, bars, silencer, gauge bezels, lever tube |
| Matte rubber (`M_Caoutchouc`) | 0.028, 0.026, 0.026 | 0.70 | 0 | 0 | ±10% | tyres and lugs |
| Soot (`M_Suie`) | 0.012, 0.010, 0.010 | 0.95 | 0 | 0 | none | vents, grille back, exhaust insides, needles |
| Headlamp glass (`M_Phare`) | emission 1.0, 0.72, 0.34 at 1.2 | 0.3 | 0 | 0 | none | headlamps |
| Tail lamp glass (`M_Feu`) | emission 0.85, 0.07, 0.03 at 0.8 | 0.3 | 0 | 0 | none | tail lights |

- **Painted and metal roles:**
  - coat roughness 0.08 and specular IOR level 0.6
  - subsurface weight 0.18, radius (0.45, 0.2, 0.12), scale 0.005
- **Rubber, soot and lamps:**
  - specular IOR level 0.3 and no subsurface
- **Variation:** Object Info Random → Map Range (1 ± variation) → Hue/Saturation/Value "Value" on the base colour.
- **Names:** the source file uses an `I_` prefix (`I_Rouge`…). Game files rename the materials to `M_Name` (technical §4).

## Scenery around the object

- **Glossy:** flowers, leaves and foliage.
  - roughness 0.42, coat 0.35 with coat roughness 0.12, specular 0.5, subsurface 0.12
  - variation ±10% (flowers and foliage), ±15% (leaves), ±18% (grass blades)
  - lupin colours: violet (0.42, 0.16, 0.62), lilac (0.62, 0.34, 0.78), blue (0.20, 0.36, 0.72), white (0.90, 0.88, 0.82), pink (0.78, 0.30, 0.52)
- **Matte:** ground, path, grass, rocks and bark.
  - roughness 0.95 to 0.97, no coat, specular 0.3
  - a fine noise bump: scale 60, strength 0.15 (grass) to 0.3 (rocks)

## Light and camera (renders)

- **Engine:** EEVEE, AgX "Medium High Contrast", exposure −0.1.
- **Lights:**
  - warm sun (1, 0.66, 0.34), strength 5.2, angle 5°
  - cool sky sun (0.62, 0.75, 1), strength 0.9, angle 30°
  - warm bounce area light (1, 0.72, 0.42), 55 W, size 6 m
  - light volume haze
- **World:** a gradient from warm horizon (0.95, 0.70, 0.42) to blue sky (0.40, 0.52, 0.70), strength 0.9.
- **Camera:** raised three-quarter view at 75 mm with depth of field.

## Game export copy

The look above is the Blender source. The game copy follows [`blender-models.md`](blender-models.md) §12: the roles are baked into palette textures (BaseColor, ORM, Coat, Emissive) on one material. The gloss itself is drawn by the game's code from the Coat texture; subsurface stays in Blender. The source tractor is about 87,000 triangles. The game copy must come down to the vehicle budget (8,000 to 10,000, hard max 15,000): fewer bevel segments and sides, and fewer lugs and rivets.
