# Decision log

Every project decision (game, code, 3D models, workflow) goes here as a dated bullet, newest day at the bottom. When a decision changes, add a new bullet that says so; don't edit the old one.

## 2026-12-08

### Project
- Projet Gob is a video game for an arcade cabinet ("borne d'arcade").
- Project tracking lives in a Notion page "Projet Gob", made from the "Project Template".
- Every project decision is recorded in this log.

### 3D models
- The game is built in three.js.
- 3D models are made in Blender, driven through the Blender MCP, following shared modelling rules for consistency.
- Models are exported as glTF 2.0 binary (`.glb`), +Y up, 1 Blender unit = 1 metre.
- Blender model rules v0.1 written ([`rules/blender-models.md`](rules/blender-models.md)), with a checker and export script `gob_check.py` (to be added to `models/scripts/`).
- The Blender rules cover technical aspects only for now. Émilien will provide the design rules (art style, colours, camera view, screen orientation) later.

## 2026-12-09

### Repository
- Structure: `models/` (`source/`, `production/`), `game/` (game code), `controller/` (controller code), `tests/` (Python bot playtests), `exploration/`. Folder names are lowercase.
- All md rules live in `rules/`: [`rules/blender-models.md`](rules/blender-models.md) and [`rules/dev.md`](rules/dev.md). Decisions are logged in this file.
- Blender files and source textures go in `models/source/<category>/`; exported `.glb` go in `models/production/<category>/`, which the game loads.
- The README lists the team (names only): Adrien Gasquet, Ninon Loiseau, Baptiste Gaudron, Martin Cottrelle, Adrien Levieux, Émilien Vivier (Émilien, 2026-12-09).

### Dev rules ([`rules/dev.md`](rules/dev.md))
A lighter version of the Adonis ecommerce template rules, picked one by one.

- G1: short-lived branches named by type (`feat/`, `fix/`, `art/`, `docs/`, `chore/`), merged into main by PR. Claude keeps its `claude/` branches.
- G2: conventional commit messages (`type(scope): summary`), a convention only, no commitlint hook.
- G3: no direct push to main; authors merge their own PR once the game builds and runs, no approval needed.
- G4: no force-push or rebase on main or on shared branches.
- G5: Claude commits or pushes only when asked in that message.
- G6: agent commits carry the responsible person's `Co-authored-by` trailer (GitHub no-reply address), convention only.
- P1: short PR template (What, Why, How I tested it, Screenshot or GIF).
- P2: screenshot or GIF in the PR for anything visible on screen.
- P3: one feature per PR, no extras; art and code in separate PRs. "Draft until ready" dropped.
- P4: bugs found but not fixed become an issue.
- P5: PRs in plain words, linked to their issue.
- C1: TypeScript strict, ESLint, Prettier, Vite.
- C2: Husky + lint-staged pre-commit hook, formats and lints staged files only, under 10 s.
- C3: match the surrounding code; comments explain why.
- C4: ask before adding a dependency.
- C5: no secrets in the repo.
- C6: all tuning values (speeds, timings, scores, controls) in one config file.
- C7: in-game debug GUI to tweak the tuning values live, hidden in the cabinet build. "Free tools only" left out.
- T1: Vitest on pure logic only (scoring, collisions, timers), next to the code in `game/`, hand-written expected values, no coverage goal. "Print only failing tests" dropped.
- T2: bot playtests in `tests/`: Python bots play the game and compare logs to check difficulty and balance autonomously.
- W1: one light Claude review per code PR (`/code-review` at low effort, a few high-confidence findings); art and docs PRs skip it.
- W2: script repetitive work and tests.
- D1: docs updated in the same PR as the code.
- D2: short root CLAUDE.md; unclear game behaviour becomes a question to Émilien.
- D3: English everywhere.
- D2 applied: root [`CLAUDE.md`](CLAUDE.md) added. It points to the rules files instead of copying them and lists only the key conventions.
- C7 strengthened (Émilien): every tunable property (gameplay values, camera, lighting, materials and shaders, post-processing, particles, audio) must be tweakable in the lil-gui debug panel, one folder per class. A feature that adds a tunable value adds its GUI control in the same PR; a missing control counts as a bug. Defaults stay in code or the config file; kept tweaks are copied back. C6 extended: visual values live as named properties in the class that owns them, never inline literals.
- W3 (Émilien, 2026-12-09): pick the model and effort per task for each new agent thread: a lighter model for simple edits and docs, the strongest model for code reviews and hard debugging or design work.

### Terrain and grass
- The terrain is drawn from a map image (`game/public/ressources/utils/terrain.jpg`); tiles painted `#00ff00` are the grassy plain (colour and tolerance in `TERRAIN_CONFIG`).
- Grass is the `exploration/grass` look ported to TSL for `WebGPURenderer` (its GLSL `RawShaderMaterial` can't run there), kept visually identical: same value noise, same sRGB shading maths, same painted ground under the blades.
- Grass and the painted ground are unlit, like the exploration: their shading is painted in. Scene lights stay for future lit objects. To confirm with Émilien.
- Grass clumps are only placed where the terrain mask allows them (CPU), so the GPU never draws clumps that can't grow.
- The post-processing panel gets a `scene` view (no post, no tone mapping) to compare raw colours with the final image.
- Post-processing removed (Émilien): the renderer draws the scene directly, with no tone mapping, only the sRGB output conversion, so the game looks like the exploration (the old `scene` view). AO, bloom, shadow tint, saturation, vignette, SMAA and film grain are gone; the renderer's MSAA now anti-aliases the scene.

### Docs and journey
- Docs for the presentation (Émilien, 2026-12-09): decisions and workflows are explained in `docs/` ([`workflow.md`](docs/workflow.md), [`decisions.md`](docs/decisions.md), [`presentation-outline.md`](docs/presentation-outline.md)). They summarise and link to `rules/` and this log, which stay the source of truth.
- W4 (Émilien, 2026-12-09): the docs, workflow and history are kept up to date automatically. A [`journey/`](journey/) folder holds one log per day (what we did and how), written by Claude as a neutral observer. Every PR that changes behaviour, rules or workflow appends to today's log and updates the docs it affects.
- Tractor workflow (Émilien, 2026-12-09): the Blender workflow and style guide used to make the tractor exploration models is kept as history in [`journey/sources/tractor-workflow.md`](journey/sources/tractor-workflow.md). It is not merged into `rules/blender-models.md`.

### 3D models: visual rules
- Émilien's visual rules (proportions, shapes and details, materials) are the standard for the Blender source, in their own file [`rules/blender-visual.md`](rules/blender-visual.md). [`rules/blender-models.md`](rules/blender-models.md) stays the technical and game-export file and wins for game assets where they conflict (Émilien, 2026-12-09).
- Game assets come from a separate, lighter export copy of the Blender source (section 12 of the technical rules).
- Materials: the five roles (main paint, accent paint, dark structure, bare metal, matte soft) stay in Blender for the look; the game export bakes colour, including the per-object random variation, into one palette/atlas `BaseColor` texture plus a packed `ORM` texture, one material per model (two at most), no procedural nodes (Émilien, 2026-12-09).
- Coat is dropped in the game export (it needs `MeshPhysicalMaterial` and a second material); subsurface and specular IOR level are Blender only, as they don't export.
- Game export copy: 1 bevel segment, rods 8 sides, 16 to 32 sides only on round parts the camera sees. New Vehicle budget: 8,000 to 10,000 triangles, hard max 15,000, prefix `VH_` (Émilien accepted the budget, 2026-12-09; the `VH_` prefix is Claude's proposal).
- Material names stay `M_Name`, no `I_` version prefix (Émilien, 2026-12-09).
- Shading is smooth (Auto Smooth with beveled, hardened normals), not flat.

### 3D models: tractor `VH_Tractor_A`
- Reference: Ferguson TE20 (approximate published figures): wheelbase 1.78 m, rear tyres 1.28 m across, front 0.72 m, top of the steering wheel 1.34 m. The kept proportions are rear to front wheel 1.78, wheelbase to length 0.61, hood width to rear track 0.38. Émilien approved the blockout silhouette (2026-12-09).
- Spec from Émilien: no cab; seat, steering wheel, a rudimentary gear lever (a grip along a rod); small front tyres and wide rear tyres, both with mud lugs; fenders; front and rear lights; a vertical exhaust at the front that bends at its top, with a wider perforated section below the bend (2026-12-09).
- Colours (Claude's choice, to confirm with Émilien): red main paint, cream accent on the rims and oil filter, graphite structure, steel bare metal, black rubber, amber headlamps, red tail lights.
- Game copy of the realistic version: 12,400 triangles, over the 10,000 target but under the 15,000 hard max. It has fewer muffler holes (32 instead of 60) and 18 lugs per row on the rear tyres instead of 22. Bevels smaller than 8 mm are skipped. One material `M_Tractor_A` with 256 px `T_Tractor_A_BaseColor`, `T_Tractor_A_ORM` and `T_Tractor_A_Emissive` palette textures (16 px cells, one per part).
- `models/scripts/gob_check.py` added: it checks a game copy against the technical rules (units, transforms, naming, triangle budget, topology, origin, UVs, materials, textures) and exports it with the Gob_GLB settings. Vehicle `.blend` and `.glb` files go in a `vehicles/` subfolder.
- Émilien chose the plastic tractor in `tracteur_plastique.blend` (collection `Tracteur_Inspi`) as the tractor we want (2026-12-09). Its rules are in [`rules/blender-visual-plastic.md`](rules/blender-visual-plastic.md): chunky toy proportions, big soft bevels, glossy plastic roles plus a soot role. That file is now the target look and wins over `blender-visual.md` where they differ.
- `VH_Tractor_A` is now the plastic tractor (2026-12-09, Émilien's request). `models/source/vehicles/VH_Tractor_A.blend` holds the 180 plastic parts in `SOURCE` (about 87,000 triangles) and the game copy in `EXPORT`: 11,251 triangles, made with `models/scripts/gob_game_copy.py` (bevels cut to 1 segment, per-part Decimate, one `M_Tractor_A` material with 256 px palette textures). It passes `gob_check` with warnings: over the 10,000 target and 21 non-manifold edges. The realistic version is replaced.
- Game copy redone (2026-12-10) after Émilien found crumpled shading on the hood and fenders: decimating smooth panels broke their hardened normals. Now 14,330 triangles, `gob_check` PASS. Panels are no longer decimated. Boxy parts get a planar dissolve before their bevel, round grid parts (tyres, rims, rings, pipes) are un-subdivided, and only lugs, hub caps, the muffler and rivets get a collapse. Settings are in `models/scripts/build_vh_tractor_a_game.py`, which runs headless (`Blender -b <blend> --python <script>`). With about 25 assets planned, the hero tractor stays near 14k; the next cut is baking the muffler holes, vents, strips and rivets (about 2,000 triangles).
- Model pipeline documented (Émilien's request, 2026-12-10): [`models/README.md`](models/README.md) for people, [`models/production/README.md`](models/production/README.md) and [`models/production/CLAUDE.md`](models/production/CLAUDE.md) for using the `.glb` files. Production `.glb` files are generated only, never edited by hand. Still open: how `models/production/` reaches `game/public/` (copy, symlink or build step).
- Plastic gloss in the game (Émilien agreed, 2026-12-10): the `.glb` keeps one simple material, and three.js draws the plastic look in code (clearcoat on the glossy parts, a soft environment map, values in the debug GUI, a cheaper fallback without clearcoat if the cabinet is slow). So the code knows which parts are glossy, each game copy now also bakes `T_<Name>_Coat` (R = coat weight, G = coat roughness), exported as the glTF clearcoat extension. `VH_Tractor_A.glb` re-exported with it (same 14,330 triangles). This replaces the earlier rule that dropped the coat.
- Plastic look in the game (Émilien's request, 2026-12-10): `PlasticLook` (`game/src/materials/plastic/`) is a port of the Plastic look tuner artifact (claude.ai/artifact/FZMAAtZskXhpnHJaBD9BGB). It maps each palette cell to a role and bakes the roles' values into 16x16 data textures. Émilien's tuned values are kept exactly in `tractor.look.json`, including `cheap: true` and `clearcoatMultiplier: 0` (no clearcoat or sheen shader branch), and every value is in the debug GUI.
- The look file's `scene` block (studio environment map, sun, sky fill, bounce, shadow) is now the scene lighting, through `StudioLighting`. It replaces the terrain's placeholder ambient and sun, which lit nothing (grass and ground are unlit). The tuner's background colour is not applied; the clear colour stays the renderer's (Claude's choice, 2026-12-10, to confirm).
- Tone mapping conflict: the look file says AgX (exposure 0.93), but the renderer has no tone mapping. AgX and exposure are applied to the plastic materials only, in their own output, so the grass and ground keep their colours (Claude's choice, 2026-12-10, to confirm with Émilien).
- `.glb` files reach the game through a Vite `?url` import straight from `models/production/` (Vite copies them into the build), instead of a copy or symlink in `game/public/`. This closes the open point above (Claude's choice, 2026-12-10, to confirm).
- The tractor stands at the centre of the terrain for now, so the look can be seen in the game. Where it goes is a game decision still open.
- Later, once the models are approved: bake the small tractor details the camera barely sees (hood vents, footboard strips) into the textures to save triangles (Émilien, 2026-12-09).

### 3D models: farm set (exploration)
- Émilien asked for a set of farm models coherent with the plastic tractor (2026-12-09): a farmhouse with stone walls, a tiled roof, cross-framed wood windows, a chimney and a wooden door; a cow; a carrot field; a carrot whose leafy top detaches from the root; three rustic, cute wooden fences. All together on a basic ground plane, with no other decor. Files are in `exploration/farm/`, built by the scripts in `exploration/farm/scripts/`.
- New material roles for the farm (Claude's choices, to confirm with Émilien): `M_Pierre` stone and `M_Tuile` roof tile (each stone or tile gets its own small colour shift), `M_Bois` dark wood, `M_BoisClair` light wood, `M_Vitre` glass, `M_VacheBlanc`, `M_VacheNoir`, `M_VacheRose`, `M_Carotte`, `M_Fane` carrot leaves, `M_Terre` field soil, `M_Sol` ground. Values are in `exploration/farm/scripts/farm_lib.py`.
- The carrot `PR_Carrot_A` is two objects, `_Root` and `_Top`, sharing one origin at the crown, so the game can pull the top off. The field reuses it (24 carrots, linked meshes).
- Sizes are real-world: house 6 x 4.6 m, ridge about 5 m; cow about 2.4 m long; fences 2 m long and about 1 m tall; carrot 0.3 m root.
- These are source models only. Game copies (triangle budget, palette textures, `.glb`) come after Émilien approves them.
- The terrain plane is now 96 x 60 m (was 16 x 10) for a big zoom-out feel; default camera moved to (18, 14, 24), far plane 400, grass default 12 clumps per m² at clump size 0.8 so the count stays reasonable. Size lives in `TERRAIN_CONFIG`; grass, mask, ground and shadow catcher all follow it (Émilien's request, 2026-12-10).

## 2026-12-10

### Plastic look tuner in the repo
- The Plastic look tuner artifact is now a dev tool in the repo, `game/tools/plastic-tuner/` (Émilien's request). It runs in the game's dev server (`pnpm dev`, then `/tools/plastic-tuner/`) with the game's own `PlasticLook` and `StudioLighting` on `WebGPURenderer`, so the tuned look is what the game draws. It lists every `.glb` in `models/production/`.
- One look file per asset, named like its `.glb`: `game/src/materials/plastic/looks/<AssetName>.look.json` (e.g. `VH_Tractor_A.look.json`, the former `tractor.look.json`, values unchanged). They live with the game code, not next to the `.glb`, because `models/production/` holds generated files only (Claude's choice, to confirm with Émilien). The game reads them with `lookFor('<AssetName>')` (`materials/plastic/looks.ts`).
- "Save to repo" in the tuner, and "save look to repo" in the game's debug GUI, write the look file through a small dev-server route (`game/tools/plastic-tuner/lookFilesPlugin.mjs`): no copy and paste. Dev only; a production build can't write files. The route refuses other sites and asset names that are not `PREFIX_Name_Variant`-like.
- An asset with no look file gets a starter look: used palette cells with a near colour and gloss become one role (colour tolerance 0.12, gloss 0.05, both in the tuner GUI), named after the colour (`c_b8322a`), starting from the `.glb`'s own roughness, metalness and coat; global gloss and lighting are copied from an existing look. On the tractor this finds the same 8 parts as the hand-made grid (Claude's choice, to confirm).
- The route is plain JavaScript (`.mjs`) because the game has no Node type definitions; adding `@types/node` would let it be TypeScript (dependency, so Émilien's call, rule C4).
- Dropped from the artifact: the clearcoat vs cheap benchmark (it relied on WebGL `readPixels`; the C key still toggles cheap mode). The look's `scene` block (lighting) stays per asset in the file, but the game still lights the whole scene with the tractor's; how several assets share lighting is open.
### 3D models: farmhouse and fences game copies
- Émilien asked to prepare the house and the three fences for production like the tractor (2026-12-10). Sources copied from `exploration/` (untouched) to `models/source/environment/EN_House_A.blend` and `models/source/props/PR_Fence_A.blend`, `_B`, `_C`; the source collection is renamed `SOURCE`.
- Names (Claude's choices, to confirm): the house is `EN_House_A` in `environment/` (a building, not a modular piece, so its origin is at the bottom centre per §7); the fences are `PR_Fence_A`, `_B`, `_C` in `props/`, as the models README already suggested.
- House budget (Claude's choice, to confirm with Émilien): rules §2 gives a building 2,000 (max 4,000), but the source is 165,000 triangles in 2,400 parts and 4,000 would mean dropping the modelled stones and tiles. The game copy is 14,229 triangles and checked against the vehicle budget (10,000, max 15,000), as a hero piece like the tractor.
- Émilien confirmed (2026-12-10): the house keeps its 14,229 triangles as a hero piece, checked against the vehicle budget (10,000, max 15,000).
- The house game copy is the building only: the garden (grass, ground flowers, bushes, the path slabs) stays out; the game places its own scenery. The window-box flowers and a third of the ivy stay.
- Fences: nothing reduced (376 to 392 triangles, under the prop target of 800); their 6 mm bevels stay at one segment.
- `gob_game_copy.py` gains `share_cells` and `shades` (parts of one material share palette cells, 4 shades of variation per material), one cell per material slot (multi-material parts such as flowers), colours read from noise colour ramps, `cull_faces` and `cull_hidden` (delete faces a camera above the ground never sees), and evaluates the scene once instead of once per part. The tractor rebuilds to the same 14,330 triangles and byte-identical textures.

### pnpm monorepo, one PR for the day's work
- Émilien asked (2026-12-10) for the repo to become a pnpm monorepo where each app starts on its own from the root: `pnpm start:game`, `pnpm start:tools-<name>` (e.g. `pnpm start:tools-plastic-tuner`). Root `package.json` holds those scripts plus `pnpm test` and `pnpm build` (every workspace), `build:game`, `preview:game`.
- Workspaces (`pnpm-workspace.yaml`): `apps/game` (`@gob/game`, was `game/`), `tools/<name>` (`tools/plastic-tuner`, `@gob/plastic-tuner`, was `game/tools/plastic-tuner/`), `packages/<name>` for shared code. `models/`, `rules/`, `exploration/`, `controller/`, `tests/`, `journey/`, `docs/` stay at the root (Claude's choices for names and the `@gob/` scope).
- Shared package `@gob/plastic` (`packages/plastic/`): `PlasticLook`, its bake, `StudioLighting` (moved from the game's `objects/lighting/`, because the tuner uses it too), the look GUI, file format and store, the look files (`packages/plastic/src/looks/<AssetName>.look.json`, was `game/src/materials/plastic/looks/`) and the dev-server route (`@gob/plastic/vite`). It ships TypeScript source with no build step; the apps' Vite compiles it. Imports are by file: `@gob/plastic/PlasticLook`.
- The look files route now resolves the looks folder from its own location, so the game and the tuner (two dev servers) save to the same files. The tuner runs on port 5174 so it can run next to the game (5173); it is no longer a page of the game's server (`/tools/plastic-tuner/`).
- Shared dependency versions (three, @types/three, lil-gui, vite, vitest, typescript) live once in the pnpm catalog of `pnpm-workspace.yaml`, so the game and the tools always use the same three.js. One lockfile at the root; resolved versions unchanged. No new dependency.
- Tests stay next to the code, in each workspace (T1 updated); the plastic tests moved with the plastic code.
- Émilien asked (2026-12-10) for one PR with everything: PR 14 (tractor, pipeline, docs, terrain scale), PR 15 (plastic look, already merged into PR 14's branch), PR 16 (plastic tuner), PR 17 (farmhouse and fences) and the monorepo are combined in one PR from Claude's branch; PRs 14, 16 and 17 are closed in its favour, their branches kept.

## 2026-12-11

### 3D models: farmhouse rework `EN_House_A`
- Émilien asked (2026-12-10) for the house to match the tractor: fewer details but exaggerated ones, and warped walls. Reviewed in Blender over seven passes that evening. The rules for it are in [`rules/blender-visual-plastic.md`](rules/blender-visual-plastic.md#buildings) (Buildings), and the "straight by default" rule of [`rules/blender-visual.md`](rules/blender-visual.md) gets an exception for buildings.
- Kept (Émilien's picks): big tiles (10 across), the top rows under the ridge; big corner stones, short on the front and back so the shutters clear them; stones under the windows; window crosses and wooden lintels; square door with 3 vertical planks in a full stone frame; solid shutters with 2 horizontal battens; rectangular steps with round corners; a mild lean.
- Removed: the 346 small wall stones, the ivy, flower boxes, lantern, door hinges and nails, and the 17 arch stones around the door.
- Émilien removed one front window by hand, so the front has one window and the door; his hand edits in the review file are the source. The source is now about 40,000 triangles in about 800 parts (was 165,000 in 2,400).
- Émilien asked (2026-12-11) to prepare it for realtime. Following the compression rule (PR 21: compress only on request, several levels to choose from), three levels are built from the same source with `GOB_LEVEL` (light, medium, heavy) in `build_en_house_a_game.py`; Émilien picked light (14,268 triangles, under the 15,000 hard max; medium 10,600, heavy 9,262), so light is the script's default and the exported `.glb`.


### Short grass on the red map area
- Émilien asked (2026-12-11) for the same grass on the terrain map's red area (`#ff0000`), with lower blades. One `GrassField` grows on the plain and the red area together (a second `TerrainMask`), so the grass is continuous across their border; only the blade height drops on red, to 45% by default (`short grass height` in the grass GUI, `short grass colour tolerance` in the terrain GUI). Width and density stay the same (Claude's choice: shrinking the whole clump would thin the field). The ground under it is painted like the plain.

### Tractor and fence paddocks in the blue zones
- Émilien asked (2026-12-11) to spawn the tractor and the fences as paddocks ("parc"), at random, in the terrain map's blue zones (the cyan `#00ffff` tiles of `terrain.jpg`, five of them).
- Émilien then specified (2026-12-11): "1 slot barrière, 1 slot tracteur" that change at random. The blue zones are slots: one, picked at random, gets one rectangular paddock; another, also at random, gets the tractor at a random spot and heading (Claude's reading of "slot", to confirm).
- Émilien then asked (2026-12-11): the paddock fills its whole zone, the panels follow each other perfectly, no broken fence (`PR_Fence_C` is no longer loaded), and the blue zones are covered with the same short grass as the red area. Each side holds a whole number of `PR_Fence_A`/`_B` panels (picked at random, half each), stretched slightly along their width to fill it exactly; the left and right sides run between the front and back panels on the line of their corner posts, so the corners close.
- Émilien (2026-12-11): every element always appears (a short-lived 1-in-2 spawn chance was dropped), and the tractor stands at a slant with its front towards the camera at generation: it faces the camera's position, turned 20 to 45 degrees to a random side (`tractorAngleMin`, `tractorAngleMax`; the range is Claude's choice).
- A new random seed is drawn at every start (`randomSeedOnStart`), so the slots change each game. The layout comes from that seed (`apps/game/src/common/paddockConfig.ts`), shown in the debug GUI (`terrain > paddocks`, with **randomize seed**); set `randomSeedOnStart: false` and copy a seed back to keep a layout.
- The blue zone tolerance is wide (200) so the JPEG's blended border pixels around each zone also get grass instead of showing as bright seams. At that tolerance the bottom row of `terrain.jpg` also reads as cyan, so slots thinner than 4 map pixels either way are ignored (it had become a sixth slot, and the tractor sometimes spawned on the map's bottom edge, reported by Émilien).
- Émilien (2026-12-11): the farmhouse `EN_House_A` also goes in a random blue slot, a third one, distinct from the paddock's and the tractor's. Its door faces the camera, turned at most 0.25 rad to a random side (Claude's choice), and its whole turned footprint (5.90 x 5.24 m) stays inside the slot. It is drawn after the paddock and tractor, so a seed keeps their places. It uses its plastic look file `EN_House_A.look.json` (saved from the Plastic look tuner) when there is one, otherwise its `.glb` material.
- Émilien (2026-12-11): 3 cows (`CH_Cow_A`) in the paddock. Each alternates between its idle and walk clips; to walk it picks a random point inside the paddock and goes there, then idles again. Claude's choices: idle 2 to 7 s, walk 0.7 m/s with the walk clip played at that speed, turns up to 1.8 rad/s (slowing down while facing away), new targets kept 2.2 m from the other cows and their targets when possible, cow centres 1.3 m from the fences' inner faces, 0.35 s crossfade. Values in `apps/game/src/common/cowConfig.ts`, GUI `terrain > paddocks > cows`. The cows respawn with each paddock layout, seeded by its seed.
- The fences have no look file yet, so they keep the `.glb`'s own material; once one is saved in the Plastic look tuner, the game applies it with no code change. The lighting stays the tractor's, aimed at the tractor wherever it lands.

### CH_Cow_A: rigged, animated plastic cow
- Émilien asked (2026-12-11) for a cow: white with black spots, the spots in the texture (not geometry), rigged, animated (idle, walk), in the house's style: plastic, minimalist, with one or two exaggerated details.
- Name `CH_Cow_A` (Claude's choice): the rules have no animal prefix, and `CH_` covers characters, enemies and NPCs (budget 1,500, hard max 3,000 for the game copy). Source at `models/source/characters/CH_Cow_A.blend`, about 10,600 triangles before the export copy. No export, no compression until Émilien asks.
- The two exaggerated details (Claude's choice, to confirm): an oversized pink muzzle and a big brass bell on a red collar (the tractor's red). The rest stays simple: rounded-block body and head, round legs with dark hooves, short cream horns, ears, udder, tail with a dark tuft.
- Spots: painted into `T_Cow_A_Robe_BaseColor.png` (1024 px) on the white role `M_VacheRobe`, from eight hand-placed blobs warped by noise, placed so the back reads from above (a big patch on the back, the rump, the shoulder, one eye, one ear, one back leg). Other roles: `M_VacheRose`, `M_Creme` (horns), `M_Ardoise` (hooves, eyes), `M_Rouge` (collar), `M_Laiton` (bell), `M_Suie`.
- Rig: one mesh, rigid skinning (each part follows one bone, toy-like), 12 bones: `root`, `DEF-Body`, `DEF-Head`, `DEF-Ear.L/.R`, `DEF-Bell`, `DEF-Tail.01/.02`, `DEF-LegFront.L/.R`, `DEF-LegBack.L/.R`. Legs hang from `root` so the body can bob without lifting the hooves.
- Actions: `CH_Cow_A@Idle` (96 frames at 24 fps: breathing, slow head turn, a look down, ear flicks, tail swish, bell sway) and `CH_Cow_A@Walk` (24 frames: diagonal leg pairs, body bob and roll, head nod, swinging bell and tail). Both loop: the last frame equals the first.
- Game copy of `CH_Cow_A` (Émilien, 2026-12-11): ready for realtime with light compression. Claude made two levels, 10,604 triangles (the source as it is) and 5,560 (small parts collapsed one by one, big smooth shapes untouched), and Émilien picked **5k** after comparing them. That is above the `CH_` budget in the rules (3,000 to 5,000), which he accepted for the cow.
- The cow's game copy has its own script, `models/scripts/build_ch_cow_a_game.py`, because the palette script (`gob_game_copy.py`) gives each part one flat colour and can't keep painted spots. One material `M_Cow_A`: a 1024 px base colour (spots in 7/8 of it, colour cells along the top) plus 256 px ORM and Coat with the same layout (Claude's choices). The `.glb` carries the skinned mesh, the armature and the two actions. No PR for the cow (Émilien); committed on the current branch.
- Cow animations exported sampled (Émilien's bug report, 2026-12-11): with Bezier keys, the glTF export gave some keys huge cubic tangents, and in three.js the head flicked up for one frame in both clips. The script now exports with `export_force_sampling` (one key per frame, linear), against the rules' "Always sample off" for this asset. Fixed on branch `claude/cow-anim-fix`, in a separate worktree so Émilien's checkout stays free.

### GLB compression tool
- Émilien (2026-12-11): Blender assets are never compressed automatically while they are being worked on. Compression happens only on request, once an asset is finished. This replaces the earlier rule that compression (KTX2, Meshopt or Draco) happens in the build.
- Émilien (2026-12-11): compressing proposes several versions, in a tool that shows the `.glb` rendering quickly, so he can pick one. The tool is `tools/glb-compress/` (`@gob/glb-compress`, `pnpm start:tools-glb-compress`, port 5176).
- The versions (Claude's choices, to confirm): original, quantized (`KHR_mesh_quantization`), Meshopt, Meshopt high, Meshopt high plus simplification to 75% and to 50%, and a custom version tuned in the GUI. All are made in the browser with `gltf-transform` and `meshoptimizer` and stay in memory; every version first runs the lossless `dedup`, `prune`, `weld`. Draco is left out: Meshopt is as small here and its decoder ships with three.js, with no wasm files to serve.
- "use this version" replaces the `.glb` in `models/production/` and records the version and its settings in `models/production/compression.json`, so the same choice can be made again after the next export (Claude's choice, to confirm: the plain export is then only in git history and in Blender).
- Textures are not compressed: the palettes are 256 px PNG of a few KB, and lossy compression (WebP, KTX2) would blur the 16 px cells.
- How it fits the Blender rule of PR 21 (§13, several levels at export): that rule is about the game copy's triangles in Blender; this tool works on the exported `.glb` (file compression, optional simplification) and is the quick GLB viewer it mentions. Whether "compression" means one, the other or both is Émilien's call.
- Émilien (2026-12-11): the tool shows a `.glb`'s animations in its GUI (for the rigged cow). An "animation" folder lists the clips, with play or pause, speed and a time slider; the clip plays on every version at the same time so switching keeps the pose. Compressed and simplified versions keep the skin and every clip. "open a .glb file…" also compares a file that is not in `models/production/` yet, download only (Claude's addition, to confirm).
- New dependencies (rule C4, in the tool only): `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, `meshoptimizer`. The project's Blender rules already named `gltf-transform` for compression.
- The game's `GLTFLoader` (and the plastic tuner's) gets three.js's `MeshoptDecoder`, so a compressed file loads like a plain one. A quantized file has a scale and offset on its node; the game places models through `gltf.scene`, so nothing else changes.

### Post-processing tuner
- Émilien asked (2026-12-11) for a tool to rebalance the colours and add bloom and other effects that suit a cosy game. It is `tools/post-tuner` (`pnpm start:tools-post-tuner`, port 5175): it runs the game scene itself, with sliders and a raw / post split view, and saves one preset, `packages/post/src/game.post.json`, which the game loads. The code lives in the shared package `@gob/post` (`PostFx`, preset, GUI, dev-server save route).
- Effects (Claude's choices, to confirm): bloom, exposure, white balance (warmth, tint), contrast around mid grey, saturation, shadow lift towards a colour, vignette with a colour. All in the game's debug GUI too (C7), folder `post-processing`.
- The preset has an `enabled` switch, saved **off** for now: the game keeps drawing its scene directly, as decided on 2026-12-09, until Émilien turns it on (he confirmed on 2026-12-11: keep it off by default). Bloom is also saved off by default (Émilien, 2026-12-11); its strength, radius and threshold keep starter values for when it is turned on. The other starter values (warm, slightly saturated, plum shadows, brown vignette) are Claude's.
- The plastic varnish stays in the three.js materials, not in post-processing (earlier decision); grading runs after them, on linear colours, with the renderer still without tone mapping.
- `@gob/game` exports its `Experience` so a tool can run the game itself.

## 2026-12-13

### Milking mini-game
- Émilien asked for the 2D milking prototype ("Traite – proto mini-jeu anneau") remade in 3D in a new folder, `mini-game/`, as its own pnpm workspace (`pnpm start:mini-game`, port 5177), separate from `apps/game`.
- Émilien: do not optimise or compress the assets, export the `.glb` straight from Blender, simplest path. Émilien also allowed headless Blender scripts instead of the Blender MCP when that suits better (the MCP was used here).
- Émilien: the udder bounces a little when milked, and the farmer's hand shows on the ring, following it and squeezing when pressed.
- Gameplay is kept as in the prototype (ring position from mouse height, held click as pressure, squeeze down and release up through target boxes, combo, hoof kicks, nervous cow, bucket, timer, lives, Web Serial controller).
- Claude's choices, to confirm: in-game text is in English (rule D3; the prototype was in French); the udder bounce is two damped springs (squash and sway) kicked by events and driven by the milk flow.
- Émilien (2026-12-13), after the first version: redo it respecting the art direction of the existing assets and of the whole game, and make it "nervous". So the mini-game now draws like the game: `PlasticLook` and look files, `StudioLighting` (the tractor look's lighting), the `@gob/post` preset, WebGPU renderer, the real `CH_Cow_A` with its idle clip, `PR_Fence_A` and `EN_House_A` behind, a 35 degree raised camera, the meadow green as ground. The first version's plain assets were dropped.
- The milking pieces follow the pipeline (Claude's choices, to confirm): one headless script, `models/scripts/build_pr_milking_game.py`, builds the source `models/source/props/PR_Milking_A.blend` with the project's role materials (plus the cow's pink and a skin role), makes the game copies and `.glb` files (`PR_Udder_A`, `PR_Teat_A`, `PR_MilkRing_A`, `PR_MilkBucket_A`, `CH_FarmerHand_A`, `CH_FarmerFingers_A`) and writes their look files (tractor gloss and lighting, one role per material), so the Plastic look tuner can refine them. The first rule ("no optimisation") is kept: nothing is compressed, no decimation.
- The cow is scaled 2.2 in the mini-game so its belly clears a bucket; the pieces are scaled 0.85 and hang under its belly. The cow's own small udder stays visible above the bouncing pink one (it is part of the cow's single mesh and cannot bounce on its own). The cow's rear left leg lifts then kicks (bone rotation after its idle clip), replacing the first version's separate leg.
- "Nervous" (Claude's choices, to confirm): shorter transitions (intro 0.6 s, result 0.9 s, rest 1.6 s), faster controller smoothing (position 45, press 34 and 24 per second), a box validated after 0.06 s, a field-of-view punch and camera shake on every hit, bigger udder kicks. Round difficulty and scoring are unchanged.
- No new dependency: `three`, `lil-gui`, `vite`, `vitest`, `typescript` from the workspace catalog.

## 2026-12-14

### Rigged udder in the milking mini-game
- Émilien asked to test a rigged udder, `PR_Udder_B`, that bounces in real time, in five steps validated one by one: export, display, continuous spring bounce, bounce driven by precision, pink studio background.
- Émilien: in the exported copy, fix the origin (bottom centre), the UV map and the palette material; keep 2,400 triangles (over the prop budget, so it bends smoothly), the source size and the bone names (no `DEF-` prefix).
- Claude's choices, to confirm: with the rigged udder the cow's own modelled udder is hidden, because it covered the new one.
- Émilien: show the udder on the pink gradient as in Blender, without the scene around it. So step 5 (pink studio background) was done before step 3. It is a GUI switch, on by default (the default is Claude's choice, to confirm); off, the farm scene renders exactly as before.
- Émilien: the player milks and shakes one of the udder's own teats, instead of a separate one in the middle. Claude's choices, to confirm: the front right teat (`teat_F_R`), because it faces the camera and the hand reaches it without crossing another teat; udder scale 0.55 and ring and hand 1.25 times bigger to fit it; that teat hangs straight down and is longer than the others so the ring keeps its run; the export remakes its lower part as clean round rings so it stays smooth when pinched (2,934 triangles instead of 2,400). The first udder keeps its middle teat.
- Émilien: turn the udder 45° so the milked teat faces the player, centre the udder on screen, remove the bucket. Claude's reading: the turn applies everywhere; the centring (a separate camera) and the bucket removal apply to the pink background only, and the farm scene keeps its camera and bucket.
- Émilien: a camera closer to the action, and the player's right arm in first person, a little see-through at the shoulder and elbow. Claude's choices, to confirm: the arm and the close camera are for the pink background only; the zone's label moves to the left so the arm does not cover it. A first generated hand, with an arm drawn in code, was replaced by Émilien's own (below).
- The look file of `PR_Udder_B` now holds the glossy, not tone-mapped look Émilien saw and approved. The running dev server had never loaded that file, so the tractor-style values in it (a browner udder) had not been seen.
- Émilien: the view is 5 degrees lower (camera 9 degrees above the teat instead of 14, Claude's reading).
- Émilien: his rigged hand `CH_Hand_A` replaces the farmer's hand and fist in the milking mini-game, framed as in `exploration/hand/main_autour_du_pis_fps.blend`. Its `.blend` is retouched by hand: it is exported from a copy and never regenerated.
- Claude's choices, to confirm: the milking ring is hidden (the hand holds the teat itself); the pink background's camera is closer and wider (1.2 m, 51 degrees), still 9 degrees above the teat; the udder is raised so the hand fits under it; the arm fades to 65% opacity instead of 35%; the same hand is used in the farm view.
- Émilien: the hand must really grip the teat, as in his Blender scene. Claude's choices, to confirm: the milked teat is wider (1 instead of 0.8) and less conical, the arm is bigger (1.25), and the hand is resized to the teat's thickness, so the Blender contact holds at every height.
- Émilien: round target zones, everywhere. The rules only use their height, so this alone did not change them.
- Émilien: four kinds of target zone in the milking mini-game (his sketch): click (as today), slide (press at the start, let go at another point), double (two linked click zones that only count once both are validated), hold (stay pressed for a given time, to pass from one difficulty to the next).
- Claude's choices, to confirm: the hold zone replaces the pause after a won round (1.2 s, no time limit, progress drains when let go); slides and doubles always go down the teat; the double is done top then bottom; a slide pays 1.5 times a click and a double 2 times; odds 2 click, 1 slide, 1 double from round 1; no hoof during a slide.
- Émilien, after trying the zones: too much on screen. They are plain cylinders with straight sides instead of rounded cushions, and the next zone is fainter.
- Émilien: the player no longer presses while going down; pressing is only needed inside the zone to validate. So a click zone (and each half of a double) is validated by a new press inside it, in either direction. Claude's consequences, to confirm: going down pressed gives no milk except during a slide, pressing while going up no longer makes the cow nervous, pressing outside a zone costs nothing.
- Émilien: a storybook-like page to try each zone on its own, at `/storybook` or with `pnpm start:storybook`. Both exist: the page lives in the mini-game's dev server, so it needs no new dependency or app.
- Émilien (2026-12-15): the target zones become clean 2D icons from his sheet (click: disc in a ring; slide: disc with a tail; double: big and small disc joined; hold: rounded hexagon), in his two pinks. Claude's choices, to confirm: `#FFB2C2` is the zone to do and `#FFCCDD` the next one; the icons are drawn over everything, the arm included; the ring's radius matches the zone's height that counts; the time fill, the full first point and a thicker ring when the hand is in replace the old orange, red and green colours; the slide's progress bar is gone.
- Émilien (2026-12-15), after seeing the icons: the middle circle grows, it is the time to reach the spot. The centre dot of the point to reach now grows until it fills its disc, instead of a fill rising from below.
- Émilien (2026-12-15): for a click, one indicator only, so the next zone is no longer previewed (GUI switch, off).
- Émilien (2026-12-15): the variants combine, from his image: click, slide click, hold, double click-hold, double click-click, double hold-click, slide hold. Each point is a click or a hold. Claude's choices, to confirm: a hold point needs a new press inside it, then 0.6 s pressed there (draining when let go, like the hold between rounds); that time is added to the zone's time; a point is a hold with odds 0.3; no double of two holds; no hoof while a hold point is filling; rewards do not change with hold points; the hold between rounds stays as it was.
- Émilien (2026-12-15): the double click-hold is not a click then a hold: it is a slide that ends in a hold, even though its first icon is a click. So after the first press you stay pressed, slide down and hold at the second point; no new press. Letting go on the way down fails it (Émilien, below).
- Émilien (2026-12-15): a double click-click is a slide click, its first disc the start; when a point is combined at the start there is no letting go. So every linked zone is played in one press, from the first point down to the second, and letting go on the way (or before a hold is done) fails it. Claude's choice, to confirm: a double click-click ends by letting go inside the bottom disc (its normal tolerance, not the wider end of a slide's tail).
- Émilien (2026-12-15): once a hold is pressed, its disappearing timer stops and only the hold timer is left (this replaces Claude's choice of adding the hold time to the zone's time). The hold's timer is a hexagon growing inside it, and the hold time is its ring (stroke) disappearing.
- Émilien (2026-12-15): an eighth variant, hold to hold (his SVG): a hexagon, a neck and a smaller hexagon. Two holds can now be linked. The second hexagon is 0.73 times the first, as in his SVG.
- Émilien (2026-12-15) reported a small delay between pressing a hold and its timer starting. Cause: "pressed" was read from the smoothed pressure, so it came a few frames after the press. It now follows the controller's own value (same thresholds), so every press, click or hold, counts on its first frame; the smoothed pressure still drives the milk and the hand.
- Émilien (2026-12-15), with a screen recording: the delay was still there. Cause found in the drawing, not the rules: the ring was dashed in two units at once (a non-scaling stroke with a `pathLength`), so it stayed whole for most of the hold and vanished at the end. The ring now disappears evenly over the whole hold.
- Émilien (2026-12-15): for double click-click and double hold-click, you click again at the end. So after the run down, still pressed, you let go inside the bottom disc and press again to validate it (this replaces "let go inside the bottom disc"). Claude's reading, to confirm: letting go outside the bottom disc still fails the zone, since there is no letting go on the way.
- Émilien (2026-12-15): every zone that disappears on an error shakes (error shake). Claude's choice, to confirm: on a miss or a failed slide the zone shakes sideways for 0.4 s while it fades out; a validated zone still disappears at once.
- Émilien (2026-12-15): the storybook's "between rounds" entry was an old version of the hold. It is removed, and the game's hold between rounds now looks like a hold (static timer, ring disappearing as it is held).
- Émilien (2026-12-15): the player has a set time to reach the point; time up is a miss and the next zone comes, reached in time is a success. The dot grows with that time: it is the time indicator. The game already did this; the storybook's time limit is now on by default so the dot grows there too.
