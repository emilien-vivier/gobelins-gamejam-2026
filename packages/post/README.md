# @gob/post

The game's post-processing (off by default). The post tuner that saved its preset ran the earlier game scene and was removed with it (2026-12-16); tune it in the game's debug GUI, folder `post-processing`, and copy the values into `src/game.post.json`.

- `PostFx` (`@gob/post/PostFx`): bloom, then colour grading (exposure, white balance warmth and tint, contrast, saturation, shadow lift towards a colour), then a vignette, on a `RenderPipeline` of `WebGPURenderer`. While the preset's `enabled` is off, `render()` draws the scene straight to the canvas, as the game did before (no post-processing).
- `src/game.post.json`: the preset the game loads, edited by hand and committed like code. The dev-server save route `@gob/post/vite` is kept but no app uses it any more.
- `postGui.ts`: the sliders (rule C7), used by the game's debug panel.
- `preset.ts`: neutral values, file format, white balance maths (tested in `src/tests/`).

Grading works on the linear scene colours, before the sRGB output conversion; the renderer keeps no tone mapping, and the plastic materials keep their own AgX.
