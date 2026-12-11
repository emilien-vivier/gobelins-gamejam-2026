import type { Plugin } from 'vite'

/** Dev-server route that writes the picked compressed .glb (see compressedFilesPlugin.mjs). */
export default function compressedFilesPlugin(): Plugin
