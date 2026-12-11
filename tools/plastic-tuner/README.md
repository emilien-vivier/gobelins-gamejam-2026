# Plastic look tuner

Dev tool to tune the plastic look of every `.glb` in `models/production/` and save its look file into the repo. Workspace `@gob/plastic-tuner`.

```bash
pnpm start:tools-plastic-tuner    # from the repo root, then open http://localhost:5174/
```

It uses the game's own `PlasticLook` and `StudioLighting` from [`@gob/plastic`](../../packages/plastic/README.md), so what you tune is what the game draws. **save to repo** writes `packages/plastic/src/looks/<AssetName>.look.json` through the dev-server route of `@gob/plastic/vite`. How to use it: [Tuning a look](../../packages/plastic/README.md#tuning-a-look-the-plastic-look-tuner).
