import { defineConfig } from 'vite'
import lookFilesPlugin from '@gob/plastic/vite'
import postPresetPlugin from '@gob/post/vite'

// Post tuner: `pnpm start:tools-post-tuner` from the repo root. It runs the game itself
// (@gob/game's Experience), so the sliders act on the real game scene.
export default defineConfig({
    base: './',
    // The game's textures live in its public folder.
    publicDir: '../../apps/game/public',
    // Dev only: "save to repo" writes packages/post/src/game.post.json. The plastic route is
    // there because the game's own debug panel can save look files too.
    plugins: [postPresetPlugin(), lookFilesPlugin()],
    server: {
        // Its own port, so the tuner, the game (5173) and the plastic tuner (5174) run side by side.
        port: 5175,
        fs: {
            allow: ['.', '../../apps/game', '../../models/production', '../../packages'],
        },
        // Saving rewrites the preset this page imports: don't reload the page (and lose the view) for it.
        watch: { ignored: ['**/game.post.json'] },
    },
})
