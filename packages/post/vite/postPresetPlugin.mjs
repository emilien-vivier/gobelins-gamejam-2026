// @ts-check
// Vite dev server route that lets the post tuner (and the game's debug GUI) save the
// post-processing preset where the game reads it:
//   PUT /__post-preset -> writes packages/post/src/game.post.json
// Dev only (`apply: 'serve'`): a production build can't write files. Plain JavaScript for the
// same reason as @gob/plastic/vite: it runs in Node and the workspaces have no @types/node.
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROUTE = '/__post-preset' // keep in sync with PRESET_ROUTE in ../src/presetStore.ts
const HERE = path.dirname(fileURLToPath(import.meta.url)) // packages/post/vite
const FILE = path.resolve(HERE, '../src/game.post.json')
const REPO_ROOT = path.resolve(HERE, '../../..')
const MAX_BYTES = 64 * 1024

/** @returns {import('vite').Plugin} */
export default function postPresetPlugin() {
    return {
        name: 'post-preset-file',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use(ROUTE, async (req, res) => {
                /** @param {number} status @param {unknown} body */
                const send = (status, body) => {
                    res.statusCode = status
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify(body))
                }
                // Only pages served by this dev server may write (not another site open in the browser).
                const origin = req.headers.origin
                if (origin && !sameHost(origin, req.headers.host)) return send(403, { error: 'cross-origin request refused' })
                if (req.method !== 'PUT') return send(405, { error: `${req.method} not allowed` })

                try {
                    let text = ''
                    for await (const chunk of req) {
                        text += chunk
                        if (text.length > MAX_BYTES) return send(413, { error: 'preset too large' })
                    }
                    const preset = JSON.parse(text)
                    if (preset?.version !== 1 || typeof preset.enabled !== 'boolean' || !preset.grade || !preset.bloom || !preset.vignette) {
                        return send(400, { error: 'not a post-processing preset (version 1)' })
                    }
                    await writeFile(FILE, text.endsWith('\n') ? text : text + '\n')
                    send(200, { path: path.relative(REPO_ROOT, FILE).split(path.sep).join('/') })
                } catch (error) {
                    send(500, { error: String(error instanceof Error ? error.message : error) })
                }
            })
        },
    }
}

/** @param {string} origin @param {string | undefined} host */
function sameHost(origin, host) {
    try {
        return new URL(origin).host === host
    } catch {
        return false // e.g. "null" from a sandboxed or file:// page
    }
}
