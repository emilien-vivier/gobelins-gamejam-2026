import { defineConfig } from 'vite'
import gameLogPlugin from './vite/gameLogPlugin.mjs'

// The game (the milking game): `pnpm start:game` from the repo root, `pnpm start:storybook` for the zone storybook.
export default defineConfig({
    base: './',
    plugins: [gameLogPlugin()], // saves each finished game's log for tests/mini-game/analyze.py
    server: {
        // The game's port; the tools use 5174 and 5176.
        port: 5173,
        // The .glb files stay in the repo's models/production/, the shared code in packages/.
        fs: { allow: ['.', '../../models/production', '../../packages'] },
    },
})
