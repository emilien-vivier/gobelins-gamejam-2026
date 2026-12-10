import { defineConfig } from 'vite'

export default defineConfig({
    base: './',
    server: {
        fs: {
            // The game loads its .glb files straight from the repo's models/production/.
            allow: ['.', '../models/production'],
        },
    },
})
