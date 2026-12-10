import type { Plugin } from 'vite'

/** Dev-server route that reads and writes look files (see lookFilesPlugin.mjs). */
export default function lookFilesPlugin(looksDir?: string): Plugin
