import GUI from 'lil-gui'
import { Audio, type AudioSet, type SquirtChoice } from './audio'
import { GameLog, type GameRecord } from './gameLog'
import { CFG } from './config'
import { Hud } from './hud'
import { Input } from './input'
import { JUICY } from './juicy'
import { TITLE_LOOK, TitleCards } from './titles'
import { createState, resetGame, startTutorial, update, type GameEvent } from './logic'
import Scene from './scene'

const canvas = document.getElementById('c') as HTMLCanvasElement
const scene = new Scene(canvas)
const audio = new Audio()
const hud = new Hud()
// Émilien's title cards between modes: back layer behind the udder, front layer in the HUD.
const titles = new TitleCards(scene.backdrops, document.getElementById('juicy') as HTMLElement)
const S = createState()
const log = new GameLog('player')
let wasFlowing = false // milk coming out last frame, for the squirt
let prevHeld = 0 // the hold point's progress last frame, for the hold sound
// Who is playing, so each tester's games can be analysed apart: ?player=name in the URL, or the
// debug panel's "game logs" folder; kept in the browser between games.
const who = { name: new URLSearchParams(location.search).get('player') ?? localStorage.getItem('mini-game-player') ?? '' }
localStorage.setItem('mini-game-player', who.name)
log.player = who.name || undefined

// Every finished game is logged for the balance analysis (tests/mini-game/analyze.py, rule T2):
// the dev server writes it to tests/mini-game/logs/; a build keeps the last ones in the browser
// (GUI folder "game logs" downloads them).
const LOG_ROUTE = '/__game-log' // keep in sync with ROUTE in ../vite/gameLogPlugin.mjs
const STORE = 'mini-game-logs'
function saveGame(game: GameRecord) {
    const kept = JSON.parse(localStorage.getItem(STORE) ?? '[]') as GameRecord[]
    localStorage.setItem(STORE, JSON.stringify([...kept, game].slice(-50)))
    if (!import.meta.env.DEV) return
    // Says in the console where the log went, so it can be found.
    void fetch(LOG_ROUTE, { method: 'POST', body: JSON.stringify(game) })
        .then((r) => r.json() as Promise<{ file?: string; error?: string }>)
        .then((r) => {
            const note = r.file ? `log: ${r.file}` : `log not saved: ${r.error}`
            console.info(`[mini-game] game ${clock(game.survived)}, score ${game.score} · ${note}`)
        })
        .catch((err) => console.warn(`[mini-game] log not saved: ${err}`))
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
    if (!pause.on) audio.click() // a metal click on each press (Émilien's sounds)
})

/** A new game, at once: no title or end screen (Émilien, 2026-12-15). */
function newGame() {
    const ev = resetGame(S)
    hud.reset()
    titles.reset()
    log.record(S, ev)
    for (const e of ev) audio.play(e)
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// Debug panel (rule C7): dev, or `#debug` in a production build. `H` toggles it.
// The controller bar shows with it: it is a dev tool, not part of the game's screen.
const gui = new GUI({ title: 'mini-game debug' })
const controllerBar = document.getElementById('ui') as HTMLElement
function showDebug(on: boolean) {
    gui.domElement.style.display = on ? '' : 'none'
    controllerBar.hidden = !on
}
showDebug(import.meta.env.DEV || location.hash.includes('debug'))
addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'h') showDebug(gui.domElement.style.display === 'none')
})
function bind(folder: GUI, obj: Record<string, number>) {
    for (const k of Object.keys(obj)) folder.add(obj, k, 0, Math.max(1, Math.abs(obj[k]) * 4), 0.001)
}
for (const [name, group] of Object.entries(CFG)) bind(gui.addFolder('gameplay · ' + name).close(), group as Record<string, number>)
const audioGui = gui.addFolder('audio')
audioGui.add(audio.metal, 'set', { 'metal pipes': 'pipes', 'latex (test)': 'latex', 'his WAVs (press, hold)': 'wav' }).name('press & slide sounds').onChange((v: AudioSet) => audio.setSet(v))
audioGui.add(audio.metal, 'wavSlide', { 'his slide.wav': 'wav', 'metal pipes': 'pipes', latex: 'latex' }).name('his WAVs: slide sound').onChange(() => audio.setSet(audio.metal.set))
audioGui.add(audio.metal, 'pressPitch', -12, 12, 0.1).name('press pitch (semitones)')
audioGui.add(audio.metal, 'pressPitchRandom', 0, 6, 0.1).name('press pitch random ± (semitones)')
audioGui.add(audio.squirtFx, 'kind', { 'his squirt.wav': 'wav', '1 short and dry': 'dry', '2 wet, bubbles': 'wet', '3 low and thick': 'fat', '4 two steps': 'twoStep' }).name('squirt sound').onChange((v: SquirtChoice) => { audio.setSquirt(v); audio.squirt() })
audioGui.add(audio.mooFx, 'volume', 0, 1, 0.01).name('moo (missed zone) volume')
audioGui.add(audio.mooFx, 'mute').name('mute moo')
audioGui.add(audio.mooFx, 'pitchRandom', 0, 6, 0.1).name('moo pitch random ± (semitones)')
audioGui.add(audio.squirtFx, 'volume', 0, 1, 0.01).name('squirt volume')
audioGui.add(audio.squirtFx, 'mute').name('mute squirt')
audioGui.add(audio.squirtFx, 'pitchRandom', 0, 6, 0.1).name('squirt pitch random ± (semitones)')
audioGui.add(audio.metal, 'holdFade', 0, 0.5, 0.01).name('his WAVs: hold fade out (s)')
audioGui.add(audio.metal, 'volume', 0, 1, 0.01).name('press & slide volume')
audioGui.add(audio.metal, 'mute').name('mute press & slide')
audioGui.add(audio.metal, 'slideSpeedFull', 0.2, 5, 0.05).name('slide: full sound at speed')
bind(gui.addFolder('juicy (looks)').close(), JUICY)
bind(gui.addFolder('title cards (looks)').close(), TITLE_LOOK)
const logs = gui.addFolder('game logs').close()
logs.add(who, 'name').name('player (for the logs)').onFinishChange((v: string) => {
    localStorage.setItem('mini-game-player', v)
    log.player = v || undefined
})
logs.add({ download: downloadLogs }, 'download').name('Download kept logs (.jsonl)')
logs.add({ clear: () => localStorage.removeItem(STORE) }, 'clear').name('Clear kept logs')

addEventListener('resize', () => scene.resize())

// Dev pause (Émilien, 2026-12-15): P or the debug panel freezes the whole game where it is (rules,
// timers, udder springs, animations); the controller does nothing meanwhile. The frame is
// still drawn, unchanged, so the debug panel's changes show.
const pause = { on: false }
const pausedTag = document.getElementById('paused') as HTMLElement
function setPaused(on: boolean) {
    pause.on = on
    pausedTag.hidden = !on
    audio.slide(false, 0)
    audio.hold(false)
}
gui.add(pause, 'on').name('pause (P)').listen().onChange((v: boolean) => setPaused(v))
addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'p' && !(e.target instanceof HTMLInputElement)) setPaused(!pause.on)
})

// Tutorial (Émilien, 2026-12-15): each move once before the first game in this browser; T replays it.
const TUTORIAL_SEEN = 'mini-game-tutorial-seen'
const tutorialOptions = {
    firstLaunch: localStorage.getItem('mini-game-tutorial-off') !== '1',
    replay: () => startTutorial(S),
    skip: () => { if (S.phase === 'tutorial') { localStorage.setItem(TUTORIAL_SEEN, '1'); newGame() } },
}
const tut = gui.addFolder('tutorial').close()
tut.add(tutorialOptions, 'firstLaunch').name('on first launch').onChange((v: boolean) => localStorage.setItem('mini-game-tutorial-off', v ? '0' : '1'))
tut.add(tutorialOptions, 'replay').name('replay (T)')
tut.add(tutorialOptions, 'skip').name('skip')
addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 't' && !(e.target instanceof HTMLInputElement)) startTutorial(S)
})

// Test: jump straight to a mode's transition (its title card and background slide), without
// playing up to it (Émilien, 2026-12-16, to test the backdrop easing).
const sceneTest = gui.addFolder('scene test: jump to mode').close()
function jumpToMode(mode: number) {
    S.mode = mode
    if (mode > 0) titles.show(mode)
    else titles.reset()
}
sceneTest.add({ go: () => jumpToMode(0) }, 'go').name('easy')
sceneTest.add({ go: () => jumpToMode(1) }, 'go').name('medium (le traiteur)')
sceneTest.add({ go: () => jumpToMode(2) }, 'go').name('hard (la trayeuse)')
sceneTest.add({ go: () => jumpToMode(3) }, 'go').name('milkmaid (la laitière)')

let last = performance.now()
function frame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    if (pause.on) {
        input.sample() // read and dropped: nothing the controller does while paused counts
        scene.update(S, 0, [])
        hud.update(S, scene, [], 0)
        requestAnimationFrame(frame)
        return
    }
    const tutorial = S.phase === 'tutorial'
    const events: GameEvent[] = update(S, input.sample(), dt)
    for (const e of events) audio.play(e)
    for (const e of events) if (e.type === 'modeUp') titles.show(e.mode)
    titles.update(dt)
    if (tutorial) {
        // The tutorial is never logged; once every move is done, the first game starts.
        if (events.some((e) => e.type === 'tutorialDone')) {
            localStorage.setItem(TUTORIAL_SEEN, '1')
            newGame()
        }
    } else log.record(S, events)
    if (events.some((e) => e.type === 'lose')) {
        // A game with no zone done was nobody playing (it restarts on its own): not logged.
        const game = log.finish(S)
        if (game.zones.some((z) => z.result === 'hit')) saveGame(game)
        newGame() // the cow is too stressed: log the game, start again straight away
    }
    // The slide sound whenever the hand is pressed and moves, whatever the zone (Émilien, 2026-12-16):
    // its volume follows the hand's speed, so it fades out when the hand stops or lets go.
    audio.slide((S.phase === 'play' || S.phase === 'tutorial') && S.squeezed, S.vel)
    // His squirt when milk starts coming out (the jet becomes visible).
    const flowing = S.flow > CFG.milk.flowVisible
    if (flowing && !wasFlowing) audio.squirt()
    wasFlowing = flowing
    // His hold sound while a hold point fills (its progress went up this frame).
    audio.hold(S.zone.held > prevHeld)
    prevHeld = S.zone.held
    scene.update(S, dt, events)
    hud.update(S, scene, events, dt)
    requestAnimationFrame(frame)
}

if (import.meta.env.DEV) Object.assign(window, { __mg: { scene, S, audio, titles } })

void scene.init().then(() => {
    scene.addGui(gui)
    if (tutorialOptions.firstLaunch && !localStorage.getItem(TUTORIAL_SEEN)) startTutorial(S)
    else newGame()
    requestAnimationFrame(frame)
})
