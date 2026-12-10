# Presentation outline: how we built Projet Gob

Talking points for the jam presentation. Each point links to the page with the details.

1. **The project.** An arcade cabinet game in three.js, with models made in Blender. ([README](../README.md))
2. **Rules before code.** On day one we wrote the repo layout, the Blender model rules and the dev rules, before any gameplay. ([rules/](../rules/))
3. **One team of humans and Claude agents.** Émilien talks to a coordinator in a project chat; each task becomes a thread with its own agent, branch and PR. ([workflow](workflow.md#the-loop-end-to-end))
4. **Humans stay in control.** Agents commit only when asked, credit the human in every commit, and ask instead of inventing game behaviour. ([workflow](workflow.md))
5. **Every decision is written down.** A dated decision log that is never rewritten, so we can explain any choice afterwards. ([decision-log.md](../decision-log.md), [decisions](decisions.md)) The day-by-day story, narrated by Claude as an observer, is in the [journey](../journey/README.md).
6. **Consistent 3D models.** Shared units, orientation, budgets and naming; the Blender MCP loop from brief to `.glb`. ([decisions: art pipeline](decisions.md#blender-and-the-art-pipeline))
7. **Rules sized for a jam.** Borrowed from a stricter e-commerce setup, cherry-picked one by one, with heavy rules dropped on purpose. ([decisions: code quality](decisions.md#code-quality))
8. **Tune while playing.** Every tunable value has a debug GUI control. ([C7](../rules/dev.md#code))
9. **Testing without a tester.** Unit tests on pure logic, and Python bots that play the game to check balance. ([T1, T2](../rules/dev.md#tests))
10. **From a toy tractor to a plastic look.** A tractor game copy that keeps its shading, the look drawn in three.js (clearcoat, AgX) and a tuner tool that saves into the repo; the problems and fixes are in the [2026-12-10 journey](../journey/2026-12-10.md). ([decisions: plastic look](decisions.md#plastic-look-and-materials))
11. **A hero farmhouse in 14k triangles.** 165,000 triangles cut to 14,229 by sharing palette cells and deleting faces the camera never sees; builds went from 5 minutes to 1. ([journey](../journey/2026-12-10.md#farmhouse-and-fences-for-production-stacked-on-pr-14))
12. **A monorepo for games and tools.** `pnpm start:game` and `pnpm start:tools-plastic-tuner`, one shared package, one PR for the day. ([decisions: repo structure](decisions.md#repo-structure))
13. **Closing (suggested, adjust to taste).** One feature per PR, the decision log, and picking the right model for each agent task.
