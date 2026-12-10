# Key decisions and why

A presentation-friendly summary of [`decision-log.md`](../decision-log.md), grouped by topic. The log stays the source of truth; this page only adds the "why" where it was stated when we decided.

## The game

- **An arcade cabinet game in three.js.** It runs in the browser on the cabinet, built with TypeScript and Vite ([C1](../rules/dev.md#code)). The scaffold uses `WebGPURenderer` with a WebGL2 fallback ([`apps/game/README.md`](../apps/game/README.md)).
- **Every decision is logged, dated, and never rewritten.** A change is a new bullet, so the history of how we got here stays readable.

## Blender and the art pipeline

Rules: [`rules/blender-models.md`](../rules/blender-models.md).

- **Models made in Blender through the Blender MCP, following shared rules.** Several people and agents make models; shared rules keep them consistent.
- **glTF binary (`.glb`), +Y up, 1 Blender unit = 1 metre = 1 three.js unit.** The format three.js loads natively; the same scale everywhere means no resizing in code.
- **Model with Z up and the front facing −Y; the exporter converts it.** No hand rotations, so every model faces +Z in the game.
- **Polycount and draw-call budgets** (e.g. player 3,000 tris, scene under 150,000 tris and 150 draw calls). Arcade hardware is fixed, so we budget for the weakest target; draw calls matter more than triangles, hence one material per model.
- **Technical rules first, design rules later.** Art style, colours, camera view and screen orientation will come from Émilien; rules that depend on them are marked ⚠.
- **A checker script (`gob_check.py`)** checks scale, transforms, origin, budget, naming, UVs and materials, then exports. It is planned at `models/scripts/`, not in the repo yet.
- **Sources and exports apart:** `.blend` files in `models/source/<category>/`, exported `.glb` in `models/production/<category>/`.

## Plastic look and materials

Details: [`decision-log.md`](../decision-log.md#2026-12-10), [`packages/plastic/README.md`](../packages/plastic/README.md).

- **The `.glb` stays simple, the gloss is drawn in three.js.** One material, a palette texture for colour and a baked coat map. *Why:* the code needs to know which parts are glossy, and the values can then be tuned live without re-exporting any model.
- **Clearcoat is in the material, not in post-processing.** Post-processing was removed the day before; AgX tone mapping applies to the plastic materials only, so grass and ground keep their colours.
- **Colours are baked, roles are tuned.** The game copy bakes colour (with a small per-object shift); a look file per asset maps palette cells to roles and holds the tuned values.
- **A Plastic look tuner in the repo** (`tools/plastic-tuner/`) reads every `.glb` in `models/production/` and saves the look file straight into the repo. It reuses the game's own code, so what is tuned is what the game draws.
- **Hero assets.** The tractor (14,330 triangles) and the farmhouse (14,229) go over their budgets on purpose, with Émilien's agreement; fences stay at about 400.

## Repo structure

- **pnpm monorepo:** `apps/game`, `tools/<name>`, `packages/<name>`. Each app starts alone from the root (`pnpm start:game`, `pnpm start:tools-plastic-tuner`). *Why:* the tuner and the game share code without copying it, and one lockfile and one catalog keep the same three.js everywhere.
- **One PR for a day of connected work** when Émilien asks for it: PRs 14 to 17 became PR 18.

## Code quality

Rules: [`rules/dev.md`](../rules/dev.md). They are a lighter version of an existing e-commerce template's rules, cherry-picked one by one for a game jam.

- **TypeScript strict, ESLint, Prettier, a fast pre-commit hook** (under 10 s, staged files only) (C1, C2).
- **Match the surrounding code; comments explain why** (C3). **Ask before adding a dependency** (C4). **No secrets in the repo** (C5).
- **One home for tuning values** (C6): gameplay values in one config file, visual values as named properties in the class that owns them.
- **Every tunable property in the debug GUI** (C7): so values can be tweaked live while playing; a missing control counts as a bug. Hidden on the cabinet unless `#debug` is in the URL.
- **Tests on pure logic only, with hand-written expected values, no coverage goal** (T1). **Bot playtests** to check difficulty and balance autonomously (T2).
- **Dropped on purpose:** "free tools only", "draft PRs until ready", "print only failing tests". Too heavy for a jam.

## Git and pull requests

- **Short branches named by type, `main` only through PRs** (G1, G3). The author self-merges once the game builds and runs: no approval step, to keep the jam fast.
- **Conventional commits as a convention, not a hook** (G2, G6).
- **No force-push or rebase on shared branches** (G4).
- **One feature per PR, art and code apart, short template, screenshot for anything visible** (P1 to P3). Bugs found but not fixed become an issue (P4).

## Agent workflow

- **Claude commits or pushes only when asked** (G5): the human stays in control of what reaches the repo.
- **Agent commits credit the human** with a `Co-authored-by` trailer (G6).
- **One light review per code PR** (W1): `/code-review` at low effort, a few high-confidence findings, so reviews stay quick.
- **Script repetitive work** (W2).
- **Pick the model and effort per task** (W3): lighter for edits and docs, strongest for reviews and hard debugging or design.
- **Keep the journey and docs current** (W4): every PR that changes behaviour, rules or workflow adds to today's [`journey/`](../journey/) log and updates the docs it affects. *Why:* the presentation needs the full story, and writing it as we go is cheaper than reconstructing it at the end.
- **Short root `CLAUDE.md`** (D2) pointing to the rules; unclear game behaviour becomes a question to Émilien, never invented.
- **English everywhere** (D3).
