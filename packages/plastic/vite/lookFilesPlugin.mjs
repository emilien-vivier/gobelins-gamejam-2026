// @ts-check
// Vite dev server route that lets the Plastic look tuner (and the game's debug GUI) read
// and write look files in the repo, so a tuned look is saved where the game reads it:
//   GET /__plastic-look/          -> { names: [...] }  look files that exist
//   GET /__plastic-look/<Asset>   -> the file's text, or 404
//   PUT /__plastic-look/<Asset>   -> writes packages/plastic/src/looks/<Asset>.look.json
// Dev only (`apply: 'serve'`): a production build can't write files.
// Used by the game's and the tuner's vite.config.ts (`@gob/plastic/vite`): the look files
// live in this package, so whichever app saves, the file lands in the same place.
// Plain JavaScript because the workspaces have no Node type definitions (@types/node); this
// file runs in Node, inside Vite's config, never in the browser.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROUTE = '/__plastic-look' // keep in sync with LOOK_ROUTE in ../src/lookStore.ts
const HERE = path.dirname(fileURLToPath(import.meta.url)) // packages/plastic/vite
const LOOKS_DIR = path.resolve(HERE, '../src/looks')
const REPO_ROOT = path.resolve(HERE, '../../..')
const NAME = /^[A-Za-z0-9_-]+$/ // asset names: PREFIX_Name_Variant, so no path tricks
const MAX_BYTES = 512 * 1024

/**
 * @param {string} [looksDir] folder of the look files (default: this package's src/looks)
 * @returns {import('vite').Plugin}
 */
export default function lookFilesPlugin(looksDir = LOOKS_DIR) {
    return {
        name: 'plastic-look-files',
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

                try {
                    const name = decodeURIComponent((req.url ?? '/').split('?')[0].replace(/^\/+/, ''))
                    if (req.method === 'GET' && name === '') {
                        const files = await readdir(looksDir).catch(() => [])
                        const names = files.filter((f) => f.endsWith('.look.json')).map((f) => f.slice(0, -'.look.json'.length))
                        return send(200, { names: names.sort() })
                    }
                    if (!NAME.test(name)) return send(400, { error: `bad asset name "${name}"` })
                    const file = path.join(looksDir, `${name}.look.json`)

                    if (req.method === 'GET') {
                        const text = await readFile(file, 'utf8').catch(() => null)
                        if (text === null) return send(404, { error: `no look file for ${name}` })
                        res.setHeader('Content-Type', 'application/json')
                        return res.end(text)
                    }

                    if (req.method === 'PUT') {
                        let text = ''
                        for await (const chunk of req) {
                            text += chunk
                            if (text.length > MAX_BYTES) return send(413, { error: 'look file too large' })
                        }
                        const look = JSON.parse(text)
                        if (look?.version !== 1 || !look.palette?.roleGrid || !look.roles || !look.global || !look.scene) {
                            return send(400, { error: 'not a plastic look file (version 1)' })
                        }
                        await mkdir(looksDir, { recursive: true })
                        await writeFile(file, text.endsWith('\n') ? text : text + '\n')
                        return send(200, { path: path.relative(REPO_ROOT, file).split(path.sep).join('/') })
                    }

                    send(405, { error: `${req.method} not allowed` })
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
