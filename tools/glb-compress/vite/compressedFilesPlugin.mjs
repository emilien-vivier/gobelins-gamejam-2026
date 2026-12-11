// @ts-check
// Vite dev server route that lets the GLB compression tool write the version Émilien picks:
//   GET /__glb-compress/manifest       -> models/production/compression.json, or {}
//   PUT /__glb-compress/<dir>/<Name>.glb?version=<id>&settings=<json>
//       body: the compressed .glb. Replaces models/production/<dir>/<Name>.glb and records
//       the version and its settings in compression.json, so the same choice can be made
//       again after the next export from Blender.
// Nothing is compressed or written unless the tool's "use this version" button sends it:
// assets are never compressed automatically while they are being worked on.
// Dev only (`apply: 'serve'`). Plain JavaScript for the same reason as @gob/plastic/vite:
// the workspaces have no Node type definitions.
import { readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROUTE = '/__glb-compress' // keep in sync with ROUTE in ../store.ts
const HERE = path.dirname(fileURLToPath(import.meta.url)) // tools/glb-compress/vite
const PRODUCTION_DIR = path.resolve(HERE, '../../../models/production')
const MANIFEST = path.join(PRODUCTION_DIR, 'compression.json')
const FILE = /^[a-z0-9_-]+\/[A-Za-z0-9_-]+\.glb$/ // <category>/<AssetName>.glb, so no path tricks
const MAX_BYTES = 32 * 1024 * 1024
const GLB_MAGIC = 0x46546c67 // "glTF"

/** @returns {import('vite').Plugin} */
export default function compressedFilesPlugin() {
    return {
        name: 'glb-compress-files',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use(ROUTE, async (req, res) => {
                /** @param {number} status @param {unknown} body */
                const send = (status, body) => {
                    res.statusCode = status
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify(body))
                }
                const origin = req.headers.origin
                if (origin && !sameHost(origin, req.headers.host)) return send(403, { error: 'cross-origin request refused' })

                try {
                    const url = new URL(req.url ?? '/', 'http://local')
                    const name = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
                    if (req.method === 'GET' && name === 'manifest') return send(200, await readManifest())

                    if (req.method === 'PUT') {
                        if (!FILE.test(name)) return send(400, { error: `bad file "${name}"` })
                        const file = path.join(PRODUCTION_DIR, name)
                        const before = await stat(file).catch(() => null)
                        if (!before) return send(404, { error: `no models/production/${name} to replace` })

                        /** @type {Buffer[]} */
                        const chunks = []
                        let size = 0
                        for await (const chunk of req) {
                            size += chunk.length
                            if (size > MAX_BYTES) return send(413, { error: 'file too large' })
                            chunks.push(chunk)
                        }
                        const body = Buffer.concat(chunks)
                        if (body.length < 12 || body.readUInt32LE(0) !== GLB_MAGIC) return send(400, { error: 'not a .glb' })

                        const version = url.searchParams.get('version') ?? 'custom'
                        const settings = JSON.parse(url.searchParams.get('settings') ?? '{}')
                        await writeFile(file, body)

                        const manifest = await readManifest()
                        const asset = path.basename(name, '.glb')
                        manifest[asset] = {
                            file: name,
                            version,
                            settings,
                            bytesBefore: before.size,
                            bytes: body.length,
                            date: new Date().toISOString().slice(0, 10),
                        }
                        const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)))
                        await writeFile(MANIFEST, JSON.stringify(sorted, null, 2) + '\n')
                        return send(200, { path: `models/production/${name}`, entry: manifest[asset] })
                    }

                    send(405, { error: `${req.method} not allowed` })
                } catch (error) {
                    send(500, { error: String(error instanceof Error ? error.message : error) })
                }
            })
        },
    }
}

/** @returns {Promise<Record<string, any>>} */
async function readManifest() {
    const text = await readFile(MANIFEST, 'utf8').catch(() => null)
    return text ? JSON.parse(text) : {}
}

/** @param {string} origin @param {string | undefined} host */
function sameHost(origin, host) {
    try {
        return new URL(origin).host === host
    } catch {
        return false // e.g. "null" from a sandboxed or file:// page
    }
}
