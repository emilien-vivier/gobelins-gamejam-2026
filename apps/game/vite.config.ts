import { defineConfig } from 'vite'
import lookFilesPlugin from '@gob/plastic/vite'

export default defineConfig({
    base: './',
    // Dev only: lets the game's debug GUI ("save look to repo") write look files into
    // packages/plastic/src/looks/, the same route the Plastic look tuner uses.
    plugins: [lookFilesPlugin()],
    server: {
        fs: {
            // The game loads its .glb files straight from the repo's models/production/, and the
            // shared code from packages/ (pnpm links it, Vite follows the link to the real path).
            allow: ['.', '../../models/production', '../../packages'],
        },
    },
})
