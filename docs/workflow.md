# How we work: humans + Claude agents

How Projet Gob goes from an idea to code on `main`. This page explains the flow; the rules themselves live in [`rules/`](../rules/) and are linked, not copied.

## The pieces

| Piece | What it is | Where |
|---|---|---|
| Project chat | Émilien talks to a **coordinator** Claude, which splits work into threads. | Claude project "Branle-bas de combat" |
| Threads | One Claude agent per task (rules, a feature, a doc). Each works on its own `claude/…` branch. | Claude project |
| Repo | Code, models, rules and the decision log. `main` only changes through PRs. | `emilien-vivier/gobelins-gamejam-2026` |
| Rules | How we write code, commit, open PRs, and build 3D models. | [`rules/dev.md`](../rules/dev.md), [`rules/blender-models.md`](../rules/blender-models.md) |
| Decision log | Every decision, dated, newest day at the bottom. Old bullets are never edited; a change is a new bullet. | [`decision-log.md`](../decision-log.md) |
| CLAUDE.md | Short entry point every agent reads first: points to the rules and lists the key conventions. | [`CLAUDE.md`](../CLAUDE.md) |
| Notion | Project tracking page "Projet Gob" (tasks, meetings, deliverables). | Notion |

## The loop, end to end

1. **Ask.** Émilien writes a request in the project chat ("add a debug GUI rule", "document our decisions").
2. **Split.** The coordinator opens a thread for it and picks the model and effort for the task: lighter for edits and docs, strongest for reviews, hard debugging and design ([W3](../rules/dev.md#agent-workflow)).
3. **Read first.** The thread agent reads `CLAUDE.md`, the rules and the decision log before touching anything.
4. **Ask, don't invent.** If game behaviour is unclear (rules, controls, scoring, art style), the agent asks Émilien instead of guessing ([D2](../rules/dev.md#docs)).
5. **Work on a branch.** Humans use `feat/`, `fix/`, `art/`, `docs/`, `chore/`; agents use `claude/…` ([G1](../rules/dev.md#git)). Commits follow `type(scope): summary` ([G2](../rules/dev.md#git)) and agent commits carry the human's `Co-authored-by` trailer ([G6](../rules/dev.md#git)).
6. **Commit only when asked.** An agent commits or pushes only when the request says so, and only that change ([G5](../rules/dev.md#git)).
7. **One feature per PR.** Art and code go in separate PRs. The PR says What, Why, How I tested it, and shows a screenshot or GIF for anything visible ([P1 to P3](../rules/dev.md#pull-requests)).
8. **Same-PR docs and decisions.** Docs change with the code ([D1](../rules/dev.md#docs)), any new decision is added to `decision-log.md`, and today's [`journey/`](../journey/) log gets what was done and how, all in the same PR ([W4](../rules/dev.md#agent-workflow)).
9. **Light review.** Code PRs get one light Claude review (`/code-review` at low effort, a few high-confidence findings); art and docs PRs skip it ([W1](../rules/dev.md#agent-workflow)).
10. **Merge.** The author merges their own PR once the game builds and runs; no approval needed ([G3](../rules/dev.md#git)). No force-push or rebase on shared branches ([G4](../rules/dev.md#git)).
11. **Report back.** The thread replies with the PR link; the coordinator summarises it in the project chat.

## 3D models with the Blender MCP

Models are made in Blender, driven by Claude through the Blender MCP, with one asset per `.blend` file and one request per asset. The loop: brief (prefixed name, category, size in metres, references) → blockout at scale and approve the silhouette → detail in small steps → UV and material → run the checker until PASS → export `.glb` to `models/production/<category>/`. Details in [§10 of the Blender rules](../rules/blender-models.md#10-making-models-efficiently-with-the-blender-mcp).

Game copies are built by a script (`models/scripts/gob_game_copy.py`), checked by `gob_check.py` and exported to `models/production/`. The Plastic look tuner (`pnpm start:tools-plastic-tuner`) then gives each `.glb` its plastic look file. Details: [`models/README.md`](../models/README.md).

## Running the project

The repo is a pnpm monorepo: `pnpm start:game`, `pnpm start:tools-plastic-tuner`, `pnpm test`, `pnpm build` from the root ([README](../README.md#getting-started)). A new tool gets its own folder in `tools/`.

## Several threads, one PR

Threads often stack: a thread branches from another thread's PR (the tuner on the tractor PR, the farmhouse on the tuner). When Émilien asks for one PR, the coordinator merges the stacked branches into one `claude/…` branch, resolves conflicts keeping both sides' log entries, and closes the other PRs in its favour. Their branches are kept. On 2026-12-10 PRs 14 to 17 became PR 18 this way.

## Tuning the game live

Every tunable value (gameplay, camera, lighting, materials, post-processing, audio) gets a control in the lil-gui debug panel, one folder per class, in the same PR that adds the value ([C7](../rules/dev.md#code)). Defaults stay in code or the config file; kept tweaks are copied back.

## Testing

- **Unit tests:** Vitest on pure logic only, next to the code in its workspace (`apps/`, `tools/`, `packages/`) ([T1](../rules/dev.md#tests)).
- **Bot playtests:** Python bots in `tests/` play the game and compare logs to check difficulty and balance without a person playing ([T2](../rules/dev.md#tests)).
