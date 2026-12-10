# CLAUDE.md (models/production)

Generated game assets. The conventions and the asset list are in [`README.md`](README.md); the pipeline is in [`../README.md`](../README.md).

- **Never edit, re-export by hand or "fix" a `.glb` here.** Change the source `.blend` in `models/source/`, then rebuild headless with `Blender -b <source.blend> --python models/scripts/build_<asset>_game.py`. Blender 5.3 is at `/Applications/Blender 2.app/Contents/MacOS/Blender` on Émilien's Mac.
- **Never touch the Blender session Émilien has open** (check `bpy.data.is_dirty` through the MCP first). Use the headless command for builds and renders.
- **When loading in three.js:** 1 unit = 1 m, +Y up, the front faces +Z, the origin is at the centre of the footprint on the ground. There is one mesh with one material (a `MeshPhysicalMaterial`, because of the glTF clearcoat extension), its textures embedded. The plastic gloss (clearcoat strength, environment map) is set in code with debug GUI controls, never baked into the file: `PlasticLook` in `game/src/materials/plastic/` with a look file from the Plastic look tuner. The game imports the `.glb` from here with Vite `?url` (`game/src/common/sources.ts`). Place, rotate and scale it in code; don't bake transforms into the file.
- **Placement, scale in the world, collisions and behaviour are game decisions.** If the code needs one that isn't in `decision-log.md`, ask Émilien.
- **When you add or rebuild an asset:** run `gob_check` (in the build script) until PASS. Look at the re-imported `.glb` under a strong light, because the triangle count does not prove the shading. Update the table in `README.md`, and add a dated bullet to `decision-log.md`.
