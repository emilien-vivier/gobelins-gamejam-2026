import { defineConfig } from 'vite'
import lookFilesPlugin from './tools/plastic-tuner/lookFilesPlugin.mjs'

export default defineConfig({
    base: './',
    // Dev only: lets the Plastic look tuner (/tools/plastic-tuner/) save look files into the repo.
    plugins: [lookFilesPlugin('src/materials/plastic/looks')],
    server: {
        fs: {
            // The game loads its .glb files straight from the repo's models/production/.
            allow: ['.', '../models/production'],
        },
    },
})
