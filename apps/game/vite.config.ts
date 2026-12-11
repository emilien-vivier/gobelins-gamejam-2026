import { defineConfig } from 'vite'
import lookFilesPlugin from '@gob/plastic/vite'
import postPresetPlugin from '@gob/post/vite'

export default defineConfig({
    base: './',
    // Dev only: lets the game's debug GUI ("save look to repo", "save preset to repo") write
    // look files into packages/plastic/src/looks/ and the post preset into packages/post/src/,
    // the same routes the Plastic look tuner and the post tuner use.
    plugins: [lookFilesPlugin(), postPresetPlugin()],
    server: {
        fs: {
            // The game loads its .glb files straight from the repo's models/production/, and the
            // shared code from packages/ (pnpm links it, Vite follows the link to the real path).
            allow: ['.', '../../models/production', '../../packages'],
        },
    },
})
