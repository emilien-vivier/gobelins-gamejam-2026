# Dev rules — Projet Gob

Lighter version of the Adonis ecommerce template rules, picked one by one with Émilien (started 2026-12-09).
Status: agreed 2026-12-09. Every change to these rules is also recorded in [`decision-log.md`](../decision-log.md).

## Git

- **G1 Short branches, PR to main.** Every change goes on a short-lived branch named by type (`feat/`, `fix/`, `art/`, `docs/`, `chore/`) and reaches main through a PR. Claude sessions keep their `claude/…` branch; the PR title carries the type.
- **G2 Conventional commits.** `type(scope): summary`, e.g. `feat(player): add dash`, `fix(art): barrel scale`. A convention only; no hook blocks a commit.
- **G3 Main only through PRs, self-merge when it runs.** No direct push to main. The author merges their own PR once the game builds and runs; no approval needed.
- **G4 No rewriting shared history.** No force-push or rebase on main or on a branch someone else uses; your own unmerged branch is fine.
- **G5 Claude commits or pushes only when asked** in that message; the request covers that change only.
- **G6 Agent commits carry the human's trailer.** Every commit made with an agent ends with `Co-authored-by: <name> <id+login@users.noreply.github.com>` of the person running the session (for Émilien: `Co-authored-by: Émilien <72098290+emilien-vivier@users.noreply.github.com>`). Convention only, no hook.

## Pull requests

- **P1 Short PR template:** What, Why, How I tested it, Screenshot or GIF. A section that doesn't apply says "n/a".
- **P2 A screenshot or short GIF for anything visible on screen** (gameplay, UI, models); otherwise "No visible change".
- **P3 One feature per PR**, no extras; art and code changes go in separate PRs.
- **P4 Bugs found but not fixed become an issue**, never fixed silently in an unrelated PR.
- **P5 Write PRs for someone who wasn't there:** plain words, link the issue.

## Code

- **C1 TypeScript (strict), ESLint, Prettier, built with Vite.**
- **C2 Pre-commit hook** (Husky + lint-staged): formats and lints the staged files only, under 10 s.
- **C3 Match the surrounding code; comments explain why, not what.**
- **C4 Ask before adding a dependency.**
- **C5 No secrets in the repo.**
- **C6 One home for tuning values:** speeds, timings, scores and controls live in one config file, never hard-coded in game code. Visual values (camera, lights, materials) live in the class that owns them, as named properties, never as inline literals.
- **C7 Every tunable property is tweakable in the debug GUI.** Any value someone might want to adjust while playing is exposed in the lil-gui debug panel (`experience.helpers.GUI`, see `apps/game/src/utils/Helpers.ts`): gameplay values from C6, camera, lighting, materials and shaders, post-processing, particles, audio levels. Each class adds its own folder (e.g. `addFolder('camera')`) next to the code that owns the values.
  - A feature PR that adds a tunable value adds its GUI control in the same PR. A value missing from the GUI is a bug.
  - Defaults still come from code or the config file (C6); the GUI only changes them live. When a tweak is kept, copy the value back into the code.
  - The panel shows in dev (`pnpm start:game`), and in a production build only with `#debug` in the URL; hidden by default on the cabinet. `H` toggles it.

## Tests

- **T1 Test pure logic only** (scoring, collisions, timers) with Vitest, next to the code in its workspace (`apps/`, `tools/` or `packages/`); `pnpm test` at the root runs every workspace. Expected values written by hand, no coverage goal; a flaky test is fixed or deleted.
- **T2 Bot playtests in `tests/`:** Python scripts run bots that play the game, read the game's logs and compare runs, so difficulty and balance are checked without a person playing. The game writes structured logs the bots can read; a balance change comes with a bot run before and after.

## Agent workflow

- **W1 One light Claude review per code PR** (`/code-review low`: a few high-confidence findings only); art and docs PRs skip it.
- **W2 Script repetitive work and tests** instead of doing them by hand; reusable scripts live in the repo.
- **W3 Pick the model and effort per task** for each new agent thread: a lighter model for simple edits and docs, the strongest model for code reviews and hard debugging or design work.
- **W4 Keep the journey and docs current.** Every PR that changes game behaviour, rules or the workflow also, in the same PR: appends what was done and how to today's log in [`journey/`](../journey/) (`journey/YYYY-MM-DD.md`, created if missing), and updates the docs it makes out of date (`README.md`, `CLAUDE.md`, `docs/`, `apps/game/README.md`, `packages/plastic/README.md`). Claude writes the log as a neutral observer: facts, decisions and who made them, problems and fixes, PR numbers. Documents that explain how something was made go in `journey/sources/` as history, not as rules.

## Docs

- **D1 Docs are updated in the same PR as the code.**
- **D2 Short root CLAUDE.md**; unclear game behaviour becomes a question to Émilien, never invented.
- **D3 English everywhere:** code, docs, PRs and chat.
