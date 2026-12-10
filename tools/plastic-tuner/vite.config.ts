import { defineConfig } from 'vite'
import lookFilesPlugin from '@gob/plastic/vite'

// Plastic look tuner: `pnpm start:tools-plastic-tuner` from the repo root.
export default defineConfig({
    base: './',
    // Dev only: "save to repo" writes packages/plastic/src/looks/<Asset>.look.json.
    plugins: [lookFilesPlugin()],
    server: {
        // Its own port, so the tuner and the game (5173) can run side by side.
        port: 5174,
        fs: {
            // Every .glb comes straight from models/production/, the shared code from packages/.
            allow: ['.', '../../models/production', '../../packages'],
        },
    },
})
