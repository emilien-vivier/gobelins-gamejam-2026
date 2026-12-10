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
