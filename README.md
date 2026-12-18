# Projet Gob

Arcade cabinet ("borne d'arcade") video game made for the Gobelins Game Jam 2026.

- **Engine:** [three.js](https://threejs.org/) (runs in the browser on the cabinet)
- **3D models:** made in [Blender](https://www.blender.org/), driven through the Blender MCP, exported as glTF 2.0 binary (`.glb`)
- **Scale:** 1 Blender unit = 1 metre = 1 three.js unit

> Status: early setup. The repo holds the folder structure, the rules and the decision log; no code or models yet.

## Team

- Adrien Gasquet
- Ninon Loiseau
- Baptiste Gaudron
- Martin Cottrelle
- Adrien Levieux
- Émilien Vivier

## Getting started

The repo is a pnpm monorepo. From the root:

```bash
pnpm install                      # once, installs every workspace
pnpm start:game                   # the game (milking), http://localhost:5173/
pnpm start:storybook              # the game's zone storybook, http://localhost:5173/storybook
pnpm start:tools-plastic-tuner    # the Plastic look tuner, http://localhost:5174/
pnpm start:tools-glb-compress     # compare and pick a compressed .glb, http://localhost:5176/
pnpm test                         # Vitest in every workspace
pnpm build                        # production build of every app
```

A new tool goes in `tools/<name>/` with its own `package.json` (`"name": "@gob/<name>"`, a `dev` script) and a `start:tools-<name>` script in the root `package.json`. Code both the game and a tool need goes in `packages/`, never copied.

## Repository layout

```
rules/                  how we work (read these first)
  blender-models.md       technical rules for every 3D model and its game export
  blender-visual.md       visual rules: proportions, shapes, materials in Blender
  dev.md                  git, PRs, code, tests, agents
decision-log.md         every project decision, dated (game, code, 3D models)
docs/                   presentation-friendly docs: workflow, key decisions, talk outline
journey/                one log per day: what we did and how (Claude as observer)
  sources/                how-it-was-made documents kept as history, not rules
models/                 3D assets
  source/                 .blend files and source textures, one asset per file
  production/             exported .glb files the game loads (generated, never edited)
  scripts/                build, check and export the game copies
apps/
  game/                   the game, the milking game (three.js), `pnpm start:game`
tools/                  dev tools, each its own app, `pnpm start:tools-<name>`
  plastic-tuner/          Plastic look tuner, `pnpm start:tools-plastic-tuner`
  glb-compress/           GLB compression: compare versions, pick one, `pnpm start:tools-glb-compress`
packages/               code shared by the game and the tools
  plastic/                PlasticLook, StudioLighting, look files (looks/<Asset>.look.json)
  post/                   PostFx (bloom, colour grading, vignette) and its preset (game.post.json)
pnpm-workspace.yaml     the pnpm workspaces and the shared dependency versions (catalog)
controller/             arcade controller source code
tests/                  Python scripts that play the game with bots and compare logs,
                        to test it autonomously (difficulty, balance): tests/mini-game/
exploration/            prototypes and experiments
```

Asset subfolders in `models/source/` and `models/production/`: `characters/ props/ environment/ weapons/ fx/ vehicles/`.

## 3D models: the short version

The full rules are in [`rules/blender-models.md`](rules/blender-models.md). The essentials:

| Topic | Rule |
|---|---|
| Units | Metric, Unit Scale 1.0. Reference: player is 1.8 m tall. |
| Orientation | Model with Z up and the front facing −Y. Export with **+Y Up**; the model then faces +Z in three.js. |
| Transforms | Apply all transforms before export: scale (1, 1, 1), rotation (0, 0, 0), object at world origin. |
| Origin | Bottom centre for characters and props, hinge or axis for moving parts, grip for weapons. |
| Naming | `PREFIX_Name_Variant` in PascalCase ASCII. Prefixes: `CH_` `PR_` `VH_` `EN_` `WP_` `FX_` `UI_` `COL_` `REF_`. Object, mesh and file share the name. |
| Polycount | e.g. player 3,000 tris, enemy 1,500, medium prop 800, vehicle 8,000 to 10,000. Whole scene under 150,000 tris and 150 draw calls. |
| Materials | Principled BSDF only. Five material roles in the Blender source, baked into one palette `BaseColor` + `ORM` texture and one material per model for the game. Power-of-two PNG textures, no alpha blend. |
| UVs | Exactly one UV map, named `UVMap`. |
| Export | `.glb`, selected objects or the `EXPORT` collection only, modifiers applied, no cameras or lights. No compression in Blender or while the asset is being worked on: a finished asset is compressed on request with `pnpm start:tools-glb-compress` (pick one of several versions). |

The visual rules (proportions, shapes, materials) are in [`rules/blender-visual.md`](rules/blender-visual.md). They describe the Blender source; the game gets a lighter export copy (section 12 of [the Blender rules](rules/blender-models.md)). Camera view and screen orientation are still to come.

### Checking and exporting a model

Each model has a game copy built from its Blender source by a script, which also checks it and exports the `.glb`. How it works, how to rerun it and how to make one for a new asset: [`models/README.md`](models/README.md). How the game loads the exported files: [`models/production/README.md`](models/production/README.md).

### Working with the Blender MCP

One asset per `.blend` file and one request per asset. A good request gives the prefixed name, category, size in metres, references and colours, for example:

> Make `PR_Barrel_A`: medium prop, 1.0 m tall, 0.6 m wide, wooden staves with two metal rings. Follow rules/blender-models.md.

Then: blockout at scale and approve the silhouette, detail in small steps, UV and material, run `gob_check.py` until PASS, export. See section 10 of [the Blender rules](rules/blender-models.md) for the full loop.

## How we work

- Git, pull request, code and test rules: [`rules/dev.md`](rules/dev.md).
- Any decision about the game, the code or the models goes in [`decision-log.md`](decision-log.md) as a dated bullet.
- For the presentation: [`docs/workflow.md`](docs/workflow.md) (how humans and Claude agents work together), [`docs/decisions.md`](docs/decisions.md) (key decisions and why), [`docs/presentation-outline.md`](docs/presentation-outline.md) (talking points), [`docs/architecture.md`](docs/architecture.md) (code and project architecture, the plastic material, the udder, the optimisations, with diagrams; in French).
- The project history, day by day, is in [`journey/`](journey/README.md). Every PR that changes behaviour, rules or workflow adds to today's log and updates the docs it affects ([W4](rules/dev.md#agent-workflow)).
