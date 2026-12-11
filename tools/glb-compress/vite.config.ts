import { defineConfig } from 'vite'
import compressedFilesPlugin from './vite/compressedFilesPlugin.mjs'

// GLB compression tool: `pnpm start:tools-glb-compress` from the repo root.
export default defineConfig({
    base: './',
    // Dev only: "use this version" replaces the .glb in models/production/.
    plugins: [compressedFilesPlugin()],
    server: {
        // Its own port, next to the game (5173), the plastic tuner (5174) and the post tuner (5175).
        port: 5176,
        fs: {
            allow: ['.', '../../models/production', '../../packages'],
        },
    },
})
