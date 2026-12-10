# Presentation outline: how we built Projet Gob

Talking points for the jam presentation. Each point links to the page with the details.

1. **The project.** An arcade cabinet game in three.js, with models made in Blender. ([README](../README.md))
2. **Rules before code.** On day one we wrote the repo layout, the Blender model rules and the dev rules, before any gameplay. ([rules/](../rules/))
3. **One team of humans and Claude agents.** Émilien talks to a coordinator in a project chat; each task becomes a thread with its own agent, branch and PR. ([workflow](workflow.md#the-loop-end-to-end))
4. **Humans stay in control.** Agents commit only when asked, credit the human in every commit, and ask instead of inventing game behaviour. ([workflow](workflow.md))
5. **Every decision is written down.** A dated decision log that is never rewritten, so we can explain any choice afterwards. ([decision-log.md](../decision-log.md), [decisions](decisions.md)) The day-by-day story, narrated by Claude as an observer, is in the [journey](../journey/README.md).
6. **Consistent 3D models.** Shared units, orientation, budgets and naming; the Blender MCP loop from brief to `.glb`. ([decisions: art pipeline](decisions.md#blender-and-the-art-pipeline))
7. **Rules sized for a jam.** Borrowed from a stricter e-commerce setup, cherry-picked one by one, with heavy rules dropped on purpose. ([decisions: code quality](decisions.md#code-quality))
8. **A plastic material built in layers.** Blender bakes a palette and a coat texture, three.js draws the gloss, a JSON look file per model holds the tuning, and AgX applies to the tractor only. ([decisions: plastic material](decisions.md#the-plastic-material))
9. **Our own tools.** A pnpm monorepo (`apps/`, `tools/`, `packages/`) where the plastic look tuner loads every `.glb` and saves its look file into the repo, sharing code with the game. ([workflow: tools](workflow.md#tools-and-the-monorepo), [decisions](decisions.md#tools-and-monorepo))
10. **Tune while playing.** Every tunable value has a debug GUI control. ([C7](../rules/dev.md#code))
11. **Testing without a tester.** Unit tests on pure logic, and Python bots that play the game to check balance. ([T1, T2](../rules/dev.md#tests))
12. **Closing (suggested, adjust to taste).** One feature per PR, the decision log, and picking the right model for each agent task.
