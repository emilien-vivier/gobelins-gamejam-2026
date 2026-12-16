# CLAUDE.md

Projet Gob: a three.js video game for an arcade cabinet ("borne d'arcade"), made for the Gobelins Game Jam 2026.
Read the rules before working; this file only points to them and lists the conventions that matter most.

## Read first

- [`rules/dev.md`](rules/dev.md): git, PRs, code, tests, agent workflow, docs (rules G1 to D3).
- [`rules/blender-models.md`](rules/blender-models.md): technical rules for every 3D model and its `.glb` export.
- [`rules/blender-visual.md`](rules/blender-visual.md): visual rules for the Blender source (proportions, shapes, materials). The technical file wins for game assets.
- [`decision-log.md`](decision-log.md): every project decision, dated. Check it before changing how something works.
- [`models/README.md`](models/README.md): how a Blender source becomes a game `.glb`; [`models/production/CLAUDE.md`](models/production/CLAUDE.md): how to use those assets.
- [`journey/`](journey/): what we did each day and how. [`README.md`](README.md): repo layout. [`apps/game/README.md`](apps/game/README.md): game code structure and commands; [`packages/plastic/README.md`](packages/plastic/README.md): the plastic look and its tuner.

## Repo layout

- pnpm monorepo (`pnpm-workspace.yaml`): run `pnpm install` once at the root, then `pnpm start:game`, `pnpm start:tools-<name>`, `pnpm test`, `pnpm build`
- `apps/game/` the game: the milking game (three.js, TypeScript, Vite); `pnpm start:storybook` opens its zone storybook
- `tools/<name>/` dev tools, one app each (e.g. `tools/plastic-tuner/`, `tools/glb-compress/`)
- `packages/<name>/` code shared by the game and the tools (e.g. `packages/plastic/`: plastic look and look files)
- `controller/` arcade controller code 
- `models/source/` `.blend` files 
- `models/production/` exported `.glb` the game loads 
- `tests/` Python bot playtests 
- `exploration/` prototypes 
- `rules/` the rules
- `journey/` daily history logs

## Key conventions

- **Never invent game behaviour.** If how the game should behave is unclear (rules, controls, scoring, difficulty, art style), ask Émilien instead of guessing.
- **Commit or push only when asked** in that message; the request covers that change only.
- **Agent threads:** pick the model and effort per task: lighter for simple edits and docs, strongest for code reviews and hard debugging or design (W3).
- **Branches:** Claude works on its `claude/…` branch; people use `feat/`, `fix/`, `art/`, `docs/`, `chore/`. Everything reaches `main` through a PR. No force-push or rebase on `main` or shared branches.
- **Conventional commits:** `type(scope): summary`, e.g. `feat(player): add dash`. Agent commits end with the human's trailer: `Co-authored-by: Émilien <72098290+emilien-vivier@users.noreply.github.com>`.
- **One feature per PR**, no extras; art and code in separate PRs. Bugs found but not fixed become an issue. PR body: What, Why, How I tested it, Screenshot or GIF.
- **English everywhere:** code, comments, docs, PRs and chat.
- **Code:** TypeScript strict; match the surrounding code; comments explain why. Ask before adding a dependency. Tuning values (speeds, timings, scores, controls) live in one config file.
- **Debug GUI (C7):** every tunable property (gameplay values, camera, lighting, materials, post-processing, audio) gets a control in the lil-gui panel (`apps/game/src/main.ts`), in a folder per group of values. A feature that adds a tunable value adds its GUI control in the same PR.
- **Tests:** Vitest on pure logic only, next to the code in its workspace (`apps/`, `tools/`, `packages/`; `pnpm test` at the root runs them all). Hand-written expected values.
- **Docs and decisions:** update docs in the same PR as the code, and add every new project decision to `decision-log.md` as a dated bullet.
- **Journey (W4):** a PR that changes behaviour, rules or workflow also appends to today's `journey/YYYY-MM-DD.md` (neutral observer narrative: what was done, how, problems and fixes) and updates the docs it affects.
