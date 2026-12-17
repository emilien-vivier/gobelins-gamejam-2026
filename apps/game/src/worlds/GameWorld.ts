import type GUI from 'lil-gui'
import type Experience from '../Experience'
import MilkingWorld from './MilkingWorld'
import { applyFlowPreset, FLOW_DEFAULT, FLOW_PRESETS, flowPreset, GAME_CONFIG } from '../common/gameConfig'
import { createState, resetGame, startTutorial, update, type GameEvent, type State } from '../game/logic'
import GameLog, { type GameRecord } from '../game/GameLog'
import GameAudio, { type AudioSet, type SquirtChoice } from '../audio/GameAudio'
import Hud from '../ui/Hud'
import TitleCards, { TITLE_LOOK } from '../ui/TitleCards'
import { JUICY } from '../ui/juicy'
import Rewards from '../objects/rewards/Rewards'

// Every finished game is logged for the balance analysis (tests/mini-game/analyze.py, rule T2):
// the dev server writes it to tests/mini-game/logs/; a build keeps the last ones in the browser
// (GUI folder "game logs" downloads them). The browser keys keep the "mini-game" name, so the
// logs and settings already saved in a browser still work.
const LOG_ROUTE = '/__game-log' // keep in sync with ROUTE in ../../vite/gameLogPlugin.mjs
const STORE = 'mini-game-logs'
const PLAYER = 'mini-game-player'
const PACING = 'mini-game-pacing' // the flow preset, kept between visits so a tester plays a series on one
const TUTORIAL_SEEN = 'mini-game-tutorial-seen'
const TUTORIAL_OFF = 'mini-game-tutorial-off'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const typing = (event: KeyboardEvent) => event.target instanceof HTMLInputElement

/**
 * The game: endless milking (Émilien, 2026-12-15). The rules (game/logic.ts) run each frame on the
 * controller's input, then the scene, the sounds and the HUD show the result. A lost game is
 * logged and a new one starts at once: no title or end screen. Before the first game in a
 * browser, the tutorial plays each move once.
 */
export default class GameWorld extends MilkingWorld {
    public S: State = createState()
    public audio = new GameAudio()
    public titles: TitleCards
    /** The further you go, the more rewarded it feels (Émilien, 2026-12-17). */
    public rewards = new Rewards(document.getElementById('flash'))

    private hud = new Hud()
    private log = new GameLog('player')
    // Who is playing, so each tester's games can be analysed apart: ?player=name in the URL, or the
    // debug panel's "game logs" folder; kept in the browser between games.
    private who = { name: new URLSearchParams(location.search).get('player') ?? localStorage.getItem(PLAYER) ?? '' }
    // Dev pause (Émilien, 2026-12-15): P or the debug panel freezes the whole game where it is.
    private pause = { on: false }
    private pausedTag = document.getElementById('paused') as HTMLElement
    private controllerBar = document.getElementById('ui') as HTMLElement
    private tutorialOptions = {
        firstLaunch: localStorage.getItem(TUTORIAL_OFF) !== '1',
        replay: () => startTutorial(this.S),
        skip: () => {
            if (this.S.phase !== 'tutorial') return
            localStorage.setItem(TUTORIAL_SEEN, '1')
            this.newGame()
        },
    }
    private wasFlowing = false // milk coming out last frame, for the squirt
    private prevHeld = 0 // the hold point's progress last frame, for the hold sound

    constructor(experience: Experience) {
        super(experience)
        // Émilien's title cards between modes: back layer behind the udder, front layer in the HUD.
        this.titles = new TitleCards(this.backdrops, document.getElementById('juicy') as HTMLElement)
        localStorage.setItem(PLAYER, this.who.name)
        // The flow preset to play (Émilien, 2026-12-17: several levels to compare in the logs): ?pacing=name, or the last one picked.
        const pacing = new URLSearchParams(location.search).get('pacing') ?? localStorage.getItem(PACING) ?? FLOW_DEFAULT
        if (!applyFlowPreset(pacing)) applyFlowPreset(FLOW_DEFAULT)
        localStorage.setItem(PACING, flowPreset.name)
        this.log.player = this.who.name || undefined

        // The controller bar shows with the debug panel: it is a dev tool, not part of the game's screen.
        const helpers = experience.helpers
        this.controllerBar.hidden = !helpers.visible
        helpers.on('toggle', () => { this.controllerBar.hidden = !helpers.visible })

        window.addEventListener('keydown', (event) => {
            if (typing(event)) return
            const key = event.key.toLowerCase()
            if (key === 'p') this.setPaused(!this.pause.on)
            else if (key === 't') startTutorial(this.S)
        })

        this.addGui(helpers.GUI)
        if (this.tutorialOptions.firstLaunch && !localStorage.getItem(TUTORIAL_SEEN)) startTutorial(this.S)
        else this.newGame()

        if (import.meta.env.DEV) Object.assign(window, { __mg: { world: this, S: this.S, audio: this.audio, titles: this.titles, rewards: this.rewards } })
    }

    protected onPress() {
        this.audio.init() // the browser only allows sound after a press
        if (!this.pause.on) this.audio.click(this.rewards.pressPitch(this.S)) // a click on each press (Émilien's sounds), one note up per combo hit
    }

    /** A new game, at once: no title or end screen (Émilien, 2026-12-15). */
    private newGame() {
        const events = resetGame(this.S)
        this.hud.reset()
        this.titles.reset()
        this.rewards.reset()
        this.log.record(this.S, events)
        for (const e of events) this.audio.play(e)
    }

    private setPaused(on: boolean) {
        this.pause.on = on
        this.pausedTag.hidden = !on
        this.audio.slide(false, 0)
        this.audio.hold(false)
    }

    /** Jumps straight to a mode's transition (its title card and background slide), without playing up to it. */
    private jumpToMode(mode: number) {
        this.S.mode = mode
        if (mode > 0) this.titles.show(mode)
        else this.titles.reset()
    }

    private saveGame(game: GameRecord) {
        const kept = JSON.parse(localStorage.getItem(STORE) ?? '[]') as GameRecord[]
        localStorage.setItem(STORE, JSON.stringify([...kept, game].slice(-50)))
        if (!import.meta.env.DEV) return
        // Says in the console where the log went, so it can be found.
        void fetch(LOG_ROUTE, { method: 'POST', body: JSON.stringify(game) })
            .then((response) => response.json() as Promise<{ file?: string; error?: string }>)
            .then((response) => {
                const note = response.file ? `log: ${response.file}` : `log not saved: ${response.error}`
                console.info(`[game] game ${clock(game.survived)}, score ${game.score} · ${note}`)
            })
            .catch((error) => console.warn(`[game] log not saved: ${error}`))
    }

    private downloadLogs() {
        const kept = JSON.parse(localStorage.getItem(STORE) ?? '[]') as GameRecord[]
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([kept.map((g) => JSON.stringify(g)).join('\n') + '\n'], { type: 'application/x-ndjson' }))
        link.download = `player-${new Date().toISOString().slice(0, 10)}.jsonl`
        link.click()
    }

    public update() {
        const S = this.S, dt = Math.min(0.05, Math.max(0.001, this.experience.time.delta / 1000))
        if (this.pause.on) {
            // Frozen: what the controller does is read and dropped; the frame is still drawn, so the debug panel's changes show.
            this.input.sample()
            this.stage(S, 0, [])
            this.hud.update(S, this.station, [], 0)
            return
        }
        const tutorial = S.phase === 'tutorial'
        // The zone being played before the rules run: a hit's reward depends on what it asked.
        const zone = { type: S.zone.type, first: S.zone.first, big: S.zone.big }
        const events: GameEvent[] = update(S, this.input.sample(), dt)
        for (const e of events) this.audio.play(e)
        for (const e of events) if (e.type === 'modeUp') this.titles.show(e.mode)
        this.titles.update(dt)
        if (tutorial) {
            // The tutorial is never logged; once every move is done, the first game starts.
            if (events.some((e) => e.type === 'tutorialDone')) {
                localStorage.setItem(TUTORIAL_SEEN, '1')
                this.newGame()
            }
        } else this.log.record(S, events)
        if (events.some((e) => e.type === 'lose')) {
            // A game with no zone done was nobody playing (it restarts on its own): not logged.
            const game = this.log.finish(S)
            if (game.zones.some((z) => z.result === 'hit')) this.saveGame(game)
            this.newGame() // the cow is too stressed: log the game, start again straight away
        }
        // The slide sound whenever the hand is pressed and moves, whatever the zone (Émilien, 2026-12-16):
        // its volume follows the hand's speed, so it fades out when the hand stops or lets go.
        this.audio.slide((S.phase === 'play' || S.phase === 'tutorial') && S.squeezed, S.vel)
        // His squirt when milk starts coming out (the jet becomes visible).
        const flowing = S.flow > GAME_CONFIG.milk.flowVisible
        if (flowing && !this.wasFlowing) this.audio.squirt(this.rewards.squirtPitch(S))
        this.wasFlowing = flowing
        // His hold sound while a hold point fills (its progress went up this frame).
        this.audio.hold(S.zone.held > this.prevHeld)
        this.prevHeld = S.zone.held
        // The rewards: effects that grow with the combo and the time survived. During a hit-stop
        // the picture freezes (seen = 0) while the rules above keep running.
        const seen = this.rewards.update(S, events, zone, dt, { burst: (n, speed, size) => this.station.burst(n, speed, size), flyers: this.hud.flyers })
        this.stage(S, seen, events, this.rewards.fx)
        this.hud.update(S, this.station, events, seen)
    }

    private addGui(gui: GUI) {
        const bind = (folder: GUI, values: Record<string, number>) => {
            for (const key of Object.keys(values)) folder.add(values, key, 0, Math.max(1, Math.abs(values[key]) * 4), 0.001)
        }
        for (const [name, group] of Object.entries(GAME_CONFIG)) {
            const folder = gui.addFolder('gameplay · ' + name)
            // The flow presets first: picking one sets the folder's values and starts a new game, so each log is one preset.
            if (name === 'flow') folder.add(flowPreset, 'name', Object.keys(FLOW_PRESETS)).name('preset (new game)').onChange((preset: string) => {
                applyFlowPreset(preset)
                localStorage.setItem(PACING, preset)
                folder.controllers.forEach((c) => c.updateDisplay())
                this.newGame()
            })
            bind(folder, group as Record<string, number>)
        }

        const audio = this.audio, audioGui = gui.addFolder('audio')
        audioGui.add(audio.metal, 'set', { 'metal pipes': 'pipes', 'latex (test)': 'latex', 'his WAVs (press, hold)': 'wav' }).name('press & slide sounds').onChange((set: AudioSet) => audio.setSet(set))
        audioGui.add(audio.metal, 'wavSlide', { 'his slide.wav': 'wav', 'metal pipes': 'pipes', latex: 'latex' }).name('his WAVs: slide sound').onChange(() => audio.setSet(audio.metal.set))
        audioGui.add(audio.metal, 'pressPitch', -12, 12, 0.1).name('press pitch (semitones)')
        audioGui.add(audio.metal, 'pressPitchRandom', 0, 6, 0.1).name('press pitch random ± (semitones)')
        audioGui.add(audio.squirtFx, 'kind', { 'his squirt.wav': 'wav', '1 short and dry': 'dry', '2 wet, bubbles': 'wet', '3 low and thick': 'fat', '4 two steps': 'twoStep' }).name('squirt sound').onChange((kind: SquirtChoice) => { audio.setSquirt(kind); audio.squirt() })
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

        this.rewards.addGui(gui)
        bind(gui.addFolder('juicy (looks)'), JUICY)
        bind(gui.addFolder('title cards (looks)'), TITLE_LOOK)

        const logs = gui.addFolder('game logs')
        logs.add(this.who, 'name').name('player (for the logs)').onFinishChange((name: string) => {
            localStorage.setItem(PLAYER, name)
            this.log.player = name || undefined
        })
        logs.add({ download: () => this.downloadLogs() }, 'download').name('Download kept logs (.jsonl)')
        logs.add({ clear: () => localStorage.removeItem(STORE) }, 'clear').name('Clear kept logs')

        gui.add(this.pause, 'on').name('pause (P)').listen().onChange((on: boolean) => this.setPaused(on))

        const tutorial = gui.addFolder('tutorial'), options = this.tutorialOptions
        tutorial.add(options, 'firstLaunch').name('on first launch').onChange((on: boolean) => localStorage.setItem(TUTORIAL_OFF, on ? '0' : '1'))
        tutorial.add(options, 'replay').name('replay (T)')
        tutorial.add(options, 'skip').name('skip')

        // Test (Émilien, 2026-12-16): a mode's title card and background slide, without playing up to it.
        const jump = gui.addFolder('scene test: jump to mode')
        jump.add({ go: () => this.jumpToMode(0) }, 'go').name('easy')
        jump.add({ go: () => this.jumpToMode(1) }, 'go').name('medium (le traiteur)')
        jump.add({ go: () => this.jumpToMode(2) }, 'go').name('hard (la trayeuse)')
        jump.add({ go: () => this.jumpToMode(3) }, 'go').name('milkmaid (la laitière)')

        this.addSceneGui(gui)
    }
}
