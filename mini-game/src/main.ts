import GUI from 'lil-gui'
import { Audio } from './audio'
import { GameLog, type GameRecord } from './gameLog'
import { CFG } from './config'
import { Hud } from './hud'
import { Input } from './input'
import { bucketFill, createState, resetGame, update, type GameEvent } from './logic'
import Scene from './scene'

const canvas = document.getElementById('c') as HTMLCanvasElement
const scene = new Scene(canvas)
const audio = new Audio()
const hud = new Hud()
const S = createState()
const log = new GameLog('player')

// Every finished game is logged for the balance analysis (tests/mini-game/analyze.py, rule T2):
// the dev server writes it to tests/mini-game/logs/; a build keeps the last ones in the browser
// (GUI folder "game logs" downloads them).
const LOG_ROUTE = '/__game-log' // keep in sync with ROUTE in ../vite/gameLogPlugin.mjs
const STORE = 'mini-game-logs'
function saveGame(game: GameRecord) {
    hud.lastGame = `Last game: ${clock(game.survived)}, score ${game.score} · best ${S.best}`
    const kept = JSON.parse(localStorage.getItem(STORE) ?? '[]') as GameRecord[]
    localStorage.setItem(STORE, JSON.stringify([...kept, game].slice(-50)))
    if (!import.meta.env.DEV) return
    // Says where the log went, on the end screen and in the console, so it can be found.
    void fetch(LOG_ROUTE, { method: 'POST', body: JSON.stringify(game) })
        .then((r) => r.json() as Promise<{ file?: string; error?: string }>)
        .then((r) => {
            const note = r.file ? `log: ${r.file}` : `log not saved: ${r.error}`
            hud.lastGame += ` · ${note}`
            console.info(`[mini-game] ${note}`)
        })
        .catch((err) => { hud.lastGame += ` · log not saved: ${err}` })
}
function downloadLogs() {
    const kept = JSON.parse(localStorage.getItem(STORE) ?? '[]') as GameRecord[]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([kept.map((g) => JSON.stringify(g)).join('\n') + '\n'], { type: 'application/x-ndjson' }))
    a.download = `player-${new Date().toISOString().slice(0, 10)}.jsonl`
    a.click()
}

const input = new Input(canvas, () => scene.tubeScreenRange(), () => {
    audio.init() // the browser only allows sound after a press
})

/** A new game, at once: no title or end screen (Émilien, 2026-12-15). */
function newGame() {
    const ev = resetGame(S)
    log.record(S, ev)
    for (const e of ev) audio.play(e)
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// Debug panel (rule C7): dev, or `#debug` in a production build. `H` toggles it.
const gui = new GUI({ title: 'mini-game debug' })
gui.domElement.style.display = import.meta.env.DEV || location.hash.includes('debug') ? '' : 'none'
addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'h') gui.domElement.style.display = gui.domElement.style.display === 'none' ? '' : 'none'
})
function bind(folder: GUI, obj: Record<string, number>) {
    for (const k of Object.keys(obj)) folder.add(obj, k, 0, Math.max(1, Math.abs(obj[k]) * 4), 0.001)
}
for (const [name, group] of Object.entries(CFG)) bind(gui.addFolder('gameplay · ' + name).close(), group as Record<string, number>)
audio.streamVolume = 0.05
gui.addFolder('audio').add(audio, 'streamVolume', 0, 0.2, 0.001)
const logs = gui.addFolder('game logs').close()
logs.add({ download: downloadLogs }, 'download').name('Download kept logs (.jsonl)')
logs.add({ clear: () => localStorage.removeItem(STORE) }, 'clear').name('Clear kept logs')

addEventListener('resize', () => scene.resize())

let last = performance.now()
function frame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    const events: GameEvent[] = update(S, input.sample(), dt)
    for (const e of events) audio.play(e)
    log.record(S, events)
    if (events.some((e) => e.type === 'lose')) {
        // A game with no zone done was nobody playing (it restarts on its own): not logged.
        const game = log.finish(S)
        if (game.zones.some((z) => z.result === 'hit')) saveGame(game)
        newGame() // the last life is gone: log the game, start again straight away
    }
    audio.stream(S.flow > CFG.milk.flowVisible, bucketFill(S.milk))
    scene.update(S, dt, events)
    hud.update(S, scene)
    requestAnimationFrame(frame)
}

if (import.meta.env.DEV) Object.assign(window, { __mg: { scene, S } })

void scene.init().then(() => {
    scene.addGui(gui)
    newGame()
    requestAnimationFrame(frame)
})
