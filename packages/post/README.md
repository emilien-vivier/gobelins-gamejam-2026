# @gob/post

The game's post-processing, shared by the game and the [post tuner](../../tools/post-tuner/README.md).

- `PostFx` (`@gob/post/PostFx`): bloom, then colour grading (exposure, white balance warmth and tint, contrast, saturation, shadow lift towards a colour), then a vignette, on a `RenderPipeline` of `WebGPURenderer`. While the preset's `enabled` is off, `render()` draws the scene straight to the canvas, as the game did before (no post-processing).
- `src/game.post.json`: the preset the game loads. Saved by the tuner or by **save preset to repo** in the game's debug GUI, through the dev-server route `@gob/post/vite`, then committed like code.
- `postGui.ts`: the sliders (rule C7), used by both the game's debug panel and the tuner.
- `preset.ts`: neutral values, file format, white balance maths (tested in `src/tests/`).

Grading works on the linear scene colours, before the sRGB output conversion; the renderer keeps no tone mapping, and the plastic materials keep their own AgX.
