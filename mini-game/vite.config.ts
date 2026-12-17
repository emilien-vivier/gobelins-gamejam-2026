import { defineConfig } from 'vite'
import gameLogPlugin from './vite/gameLogPlugin.mjs'

// Milking mini-game: `pnpm start:mini-game` from the repo root.
export default defineConfig({
    base: './',
    plugins: [gameLogPlugin()], // saves each finished game's log for tests/mini-game/analyze.py
    server: {
        // Its own port, next to the game (5173) and the tools (5174 to 5176).
        port: 5177,
        // The .glb files stay in the repo's models/production/, the shared code in packages/.
        fs: { allow: ['.', '../models/production', '../packages'] },
    },
})
