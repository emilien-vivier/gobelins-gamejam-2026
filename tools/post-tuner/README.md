# Post tuner

Dev tool to tune the game's final image: colour grading (warmth, tint, saturation, contrast, exposure, shadow lift), bloom and vignette. Workspace `@gob/post-tuner`.

```bash
pnpm start:tools-post-tuner    # from the repo root, then open http://localhost:5175/
```

It runs the game itself (`@gob/game`'s `Experience`), so the sliders act on the real scene with the game's own `PostFx` from [`@gob/post`](../../packages/post/README.md).

- **compare**: slide left to show the raw scene on the right of the line, the post-processed image on the left.
- **enabled (in game)**: whether the game draws through post-processing. The tuner always previews it.
- **save to repo** writes `packages/post/src/game.post.json`; the game (`pnpm start:game`) reloads with it. **revert to file**, **reset to neutral** and **copy JSON** help while tuning.
- The game's own debug panel is hidden here; **H** shows it.
