// @ts-check
// Vite dev server route that saves the log of each finished game for the balance analysis
// (rule T2, tests/mini-game/analyze.py):
//   POST /__game-log   body: one game as JSON -> appended to tests/mini-game/logs/player-YYYY-MM-DD.jsonl
// Dev only (`apply: 'serve'`): a production build keeps its logs in the browser instead (see src/worlds/GameWorld.ts).
// Plain JavaScript like @gob/plastic/vite: the workspace has no Node type definitions.
import { appendFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROUTE = '/__game-log' // keep in sync with LOG_ROUTE in ../src/worlds/GameWorld.ts
const HERE = path.dirname(fileURLToPath(import.meta.url))
const LOGS_DIR = path.resolve(HERE, '../../../tests/mini-game/logs')
const MAX_BYTES = 2 * 1024 * 1024

/** @returns {import('vite').Plugin} */
export default function gameLogPlugin() {
    return {
        name: 'mini-game-log',
        apply: 'serve',
        configureServer(server) {
            server.middlewares.use(ROUTE, (req, res) => {
                /** @param {number} status @param {unknown} body */
                const send = (status, body) => {
                    res.statusCode = status
                    res.setHeader('Content-Type', 'application/json')
                    res.end(JSON.stringify(body))
                }
                // Only pages served by this dev server may write.
                const origin = req.headers.origin
                if (origin && new URL(origin).host !== req.headers.host) return send(403, { error: 'cross-origin request refused' })
                if (req.method !== 'POST') return send(405, { error: 'POST only' })
                let text = ''
                req.on('data', (chunk) => {
                    text += chunk
                    if (text.length > MAX_BYTES) req.destroy()
                })
                req.on('end', async () => {
                    try {
                        const game = JSON.parse(text) // refuse anything that is not JSON
                        const file = path.join(LOGS_DIR, `player-${new Date().toISOString().slice(0, 10)}.jsonl`)
                        await mkdir(LOGS_DIR, { recursive: true })
                        await appendFile(file, JSON.stringify(game) + '\n')
                        send(200, { file: path.relative(path.resolve(HERE, '../../..'), file) })
                    } catch (err) {
                        send(400, { error: String(err) })
                    }
                })
            })
        },
    }
}
