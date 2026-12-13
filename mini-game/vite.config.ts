import { defineConfig } from 'vite'

// Milking mini-game: `pnpm start:mini-game` from the repo root.
export default defineConfig({
    base: './',
    // Its own port, next to the game (5173) and the tools (5174 to 5176).
    server: { port: 5177 },
})
