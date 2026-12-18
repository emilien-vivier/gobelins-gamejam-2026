import type GUI from 'lil-gui'
import type Experience from '../Experience'
import MilkingWorld from './MilkingWorld'
import { GAME_CONFIG } from '../common/gameConfig'
import { createState, resetGame, startTutorial, update, type GameEvent, type State } from '../game/logic'
import GameLog, { type GameRecord } from '../game/GameLog'
import GameAudio from '../audio/GameAudio'
import Hud from '../ui/Hud'
import TitleCards, { TITLE_LOOK } from '../ui/TitleCards'
import { BADGES, JUICY } from '../ui/juicy'
import Rewards from '../objects/rewards/Rewards'
import CabinetInput from '../utils/CabinetInput'
import Menu, { MENU } from '../ui/Menu'
import { ONBOARDING } from '../ui/Onboarding'
import type { Direction } from '../game/menu'

// Every finished game is logged for the balance analysis (tests/mini-game/analyze.py, rule T2):
// the dev server writes it to tests/mini-game/logs/; a build keeps the last ones in the browser
// (GUI folder "game logs" downloads them). The browser keys keep the "mini-game" name, so the
// logs and settings already saved in a browser still work.
const LOG_ROUTE = '/__game-log' // keep in sync with ROUTE in ../../vite/gameLogPlugin.mjs
const STORE = 'mini-game-logs'
const PLAYER = 'mini-game-player'

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const typing = (event: KeyboardEvent) => event.target instanceof HTMLInputElement

/**
 * The game: endless milking (Émilien, 2026-12-15). The rules (game/logic.ts) run each frame on the
 * controller's input, then the scene, the sounds and the HUD show the result. It opens on his title,
 * then his menu (Émilien, 2026-12-17); A1 in game opens his pause screen. A lost game is logged and
 * the menu comes back (Émilien, 2026-12-18). The first game after the page loads starts with his onboarding: press, hold, slide.
 */
export default class GameWorld extends MilkingWorld {
    public S: State = createState()
    public audio = new GameAudio()
    public titles: TitleCards
    /** The further you go, the more rewarded it feels (Émilien, 2026-12-17). */
    public rewards = new Rewards(document.getElementById('flash'))

    private hud: Hud
    private log = new GameLog('player')
    // Who is playing, so each tester's games can be analysed apart: ?player=name in the URL, or the
    // debug panel's "game logs" folder; kept in the browser between games.
    private who = { name: new URLSearchParams(location.search).get('player') ?? localStorage.getItem(PLAYER) ?? '' }
    // Dev freeze (Émilien, 2026-12-15): the debug panel freezes the whole game where it is (P was its key until 2026-12-17, now the pause screen's).
    private pause = { on: false }
    private pausedTag = document.getElementById('paused') as HTMLElement
    private controllerBar = document.getElementById('ui') as HTMLElement
    private tutorialOptions = {
        // Not kept in the browser (Émilien, 2026-12-17: the onboarding comes at every load, refresh included).
        firstLaunch: true,
        replay: () => startTutorial(this.S),
        skip: () => {
            if (this.S.phase !== 'tutorial') return
            this.onboarded = true
            this.newGame(true)
        },
    }
    /** The onboarding is done once per launch (Émilien, 2026-12-17): only before the first game after the page loads. */
    private onboarded = false
    /** His title, menu and pause screens: the game holds still while one is open. */
    private cabinet = new CabinetInput()
    private menu = new Menu(document.getElementById('juicy') as HTMLElement)
    private wasFlowing = false // milk coming out last frame, for the squirt
    private prevHeld = 0 // the hold point's progress last frame, for the hold sound

    constructor(experience: Experience) {
        super(experience)
        this.hud = new Hud(experience.scene)
        // Émilien's title cards between modes: back layer behind the udder, front layer in the HUD.
        this.titles = new TitleCards(this.backdrops, document.getElementById('juicy') as HTMLElement)
        localStorage.setItem(PLAYER, this.who.name)
        this.log.player = this.who.name || undefined

        // The controller bar (and its serial debug readout) shows with the debug panel: it is a dev tool, not part of the game's screen.
        const helpers = experience.helpers
        const controllerDbg = document.getElementById('dbg') as HTMLElement
        const syncDevBar = () => {
            this.controllerBar.hidden = !helpers.visible
            if (!helpers.visible) controllerDbg.hidden = true
        }
        syncDevBar()
        helpers.on('toggle', syncDevBar)

        window.addEventListener('keydown', (event) => {
            if (typing(event)) return
            const key = event.key.toLowerCase()
            // P is the pause screen, as A1 (Émilien, 2026-12-17); the debug freeze stays in the panel.
            if (key === 'p') this.pressPause()
            else if (key === 't' && !this.menu.screen) startTutorial(this.S)
        })

        // On the arcade cabinet: Home's "quit?" overlay and the cabinet's sleep hold the game still,
        // like the dev pause but without its PAUSE tag (axis-api draws its own overlay).
        experience.cabinet.on('hold', (on: boolean) => { if (on) this.quiet() })
        // The cabinet (Émilien, 2026-12-17): joystick 1 moves through the buttons, A1 validates, and
        // in game A1 opens the pause screen. Every cabinet control has a key on a computer (CABINET_KEYS).
        this.cabinet.on('button', (key: string, id: number) => { if (key === 'a' && id === 1) this.pressA1() })
        this.cabinet.on('move', (id: number, direction: Direction) => { if (id === 1) this.menu.move(direction) })

        this.addGui(helpers.GUI)
        // The game behind the title and the menu is a fresh one, held still until START.
        this.newGame()
        this.menu.open('title')

        if (import.meta.env.DEV) Object.assign(window, { __mg: { world: this, S: this.S, audio: this.audio, titles: this.titles, rewards: this.rewards } })
    }

    protected onPress() {
        this.audio.init() // the browser only allows sound after a press
        if (!this.frozen && !this.menu.screen) this.audio.click(this.rewards.pressPitch(this.S)) // a click on each press (Émilien's sounds), one note up per combo hit
    }

    /** A new game, at once: no title or end screen (Émilien, 2026-12-15). */
    private newGame(go = false) {
        const events = resetGame(this.S)
        this.experience.camera.reset()
        this.hud.reset()
        this.titles.reset()
        this.rewards.reset()
        this.log.record(this.S, events)
        for (const e of events) this.audio.play(e)
        if (go) {
            // His "GO!" and a short camera shake: the game is on (Émilien, 2026-12-17). Nothing waits for it.
            this.titles.go()
            this.S.shake = Math.max(this.S.shake, TITLE_LOOK.goShake)
        }
    }

    /** A1: validates the selected button on a screen; in game, opens the pause screen. */
    private pressA1() {
        this.audio.init()
        const menu = this.menu
        if (menu.screen === 'title') return menu.open('menu')
        if (!menu.screen) {
            if (this.pause.on) return
            // During the onboarding, A1 skips it (Émilien, 2026-12-17): the game starts.
            if (this.S.phase === 'tutorial') return this.tutorialOptions.skip()
            this.quiet()
            return menu.open('pause')
        }
        switch (menu.choice) {
            case 'JOUER': return this.start()
            case 'REPRENDRE': return menu.close()
            case 'RETOUR AU MENU':
                // The game left is not logged (Claude's choice): only lost games are.
                this.newGame()
                return menu.open('menu')
            case 'CLASSEMENT': return // to do: what it shows is Émilien's call
        }
    }

    /** P: opens the pause screen in game, and resumes from it. */
    private pressPause() {
        if (this.menu.screen === 'pause') return this.menu.close()
        if (!this.menu.screen && !this.pause.on) {
            this.quiet()
            this.menu.open('pause')
        }
    }

    /** START: the onboarding before the first game after the page loads, else a game. */
    private start() {
        this.menu.close()
        if (this.tutorialOptions.firstLaunch && !this.onboarded) startTutorial(this.S)
        else this.newGame(true)
    }

    /** Stops the sounds that follow the hand. */
    private quiet() {
        this.audio.slide(false, 0)
        this.audio.hold(false)
    }

    private setPaused(on: boolean) {
        this.pause.on = on
        this.pausedTag.hidden = !on
        this.quiet()
    }

    /** The dev pause, or the cabinet holding the game (Home overlay, sleep). */
    private get frozen() { return this.pause.on || this.experience.cabinet.held }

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

    public resize() {
        super.resize()
        this.hud.resize(this.experience.sizes.width, this.experience.sizes.height)
    }

    public update() {
        const S = this.S, dt = Math.min(0.05, Math.max(0.001, this.experience.time.delta / 1000))
        if (!this.frozen) this.menu.update(dt) // also while closed: its overlay fades out
        if (this.menu.screen === 'title' && this.menu.elapsed > MENU.titleTime) this.menu.open('menu')
        if (this.frozen || this.menu.screen) {
            // Frozen: what the controller does is read and dropped; the frame is still drawn, so the debug panel's changes show.
            // Behind the title and the menu (a fresh game, not paused), let the scene finish settling (background slide back to easy, udder, drops).
            const paused = this.frozen || this.menu.screen === 'pause'
            const sceneDt = paused ? 0 : dt
            this.input.sample()
            this.stage(S, sceneDt, [], undefined, paused)
            this.hud.update(S, this.station, [], sceneDt)
            return
        }
        const tutorial = S.phase === 'tutorial'
        // The zone being played before the rules run: a hit's reward depends on what it asked.
        const zone = { type: S.zone.type, first: S.zone.first, big: S.zone.big }
        S.grace = this.station.ringGrace()
        const events: GameEvent[] = update(S, this.input.sample(), dt)
        for (const e of events) this.audio.play(e)
        for (const e of events) if (e.type === 'modeUp') this.titles.show(e.mode)
        if (tutorial) {
            // The tutorial is never logged; once every move is done, the first game starts.
            if (events.some((e) => e.type === 'tutorialDone')) {
                this.onboarded = true
                this.newGame(true)
            }
        } else this.log.record(S, events)
        if (events.some((e) => e.type === 'lose')) {
            // A game with no zone done was nobody playing: not logged.
            const game = this.log.finish(S)
            if (game.zones.some((z) => z.result === 'hit')) this.saveGame(game)
            // The cow is too stressed: the game is logged and the menu comes back (Émilien, 2026-12-18).
            // Return before staging the losing frame's events so its stress kick does not hit the fresh scene.
            this.newGame()
            this.quiet()
            this.wasFlowing = false
            this.prevHeld = 0
            this.menu.open('menu')
            this.stage(S, dt, [])
            this.hud.update(S, this.station, [], dt)
            return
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
        this.titles.update(seen)
        this.stage(S, seen, events, this.rewards.fx)
        this.hud.update(S, this.station, events, seen)
    }

    private addGui(gui: GUI) {
        const bind = (folder: GUI, values: Record<string, number>) => {
            for (const key of Object.keys(values)) folder.add(values, key, 0, Math.max(1, Math.abs(values[key]) * 4), 0.001)
        }
        for (const [name, group] of Object.entries(GAME_CONFIG)) bind(gui.addFolder('gameplay · ' + name), group as Record<string, number>)

        const audio = this.audio, audioGui = gui.addFolder('audio')
        audioGui.add(audio.press, 'pressPitch', -12, 12, 0.1).name('press pitch (semitones)')
        audioGui.add(audio.press, 'pressPitchRandom', 0, 6, 0.1).name('press pitch random ± (semitones)')
        audioGui.add(audio.mooFx, 'volume', 0, 1, 0.01).name('moo (missed zone) volume')
        audioGui.add(audio.mooFx, 'mute').name('mute moo')
        audioGui.add(audio.mooFx, 'pitchRandom', 0, 6, 0.1).name('moo pitch random ± (semitones)')
        audioGui.add(audio.squirtFx, 'volume', 0, 1, 0.01).name('squirt volume')
        audioGui.add(audio.squirtFx, 'mute').name('mute squirt')
        audioGui.add(audio.squirtFx, 'pitchRandom', 0, 6, 0.1).name('squirt pitch random ± (semitones)')
        audioGui.add(audio.press, 'holdFade', 0, 0.5, 0.01).name('hold fade out (s)')
        audioGui.add(audio.press, 'volume', 0, 1, 0.01).name('press & slide volume')
        audioGui.add(audio.press, 'mute').name('mute press & slide')
        audioGui.add(audio.press, 'slideSpeedFull', 0.2, 5, 0.05).name('slide: full sound at speed')

        this.rewards.addGui(gui)
        bind(gui.addFolder('juicy (looks)'), JUICY)
        const badges = gui.addFolder('tier badges (looks)')
        badges.add(BADGES, 'on').name('badges on (off: the +N)')
        badges.add(BADGES, 'showPoints').name('also show the +N')
        const { on: _on, showPoints: _show, ...badgeNumbers } = BADGES
        for (const key of Object.keys(badgeNumbers) as (keyof typeof badgeNumbers)[]) {
            const v = Math.max(1, Math.abs(BADGES[key]) * 4)
            badges.add(BADGES, key, BADGES[key] < 0 ? -v : 0, v, 0.001)
        }
        bind(gui.addFolder('title cards (looks)'), TITLE_LOOK)
        bind(gui.addFolder('menu (looks)'), MENU)
        bind(gui.addFolder('onboarding (looks)'), ONBOARDING)

        const logs = gui.addFolder('game logs')
        logs.add(this.who, 'name').name('player (for the logs)').onFinishChange((name: string) => {
            localStorage.setItem(PLAYER, name)
            this.log.player = name || undefined
        })
        logs.add({ download: () => this.downloadLogs() }, 'download').name('Download kept logs (.jsonl)')
        logs.add({ clear: () => localStorage.removeItem(STORE) }, 'clear').name('Clear kept logs')

        gui.add(this.pause, 'on').name('freeze (debug)').listen().onChange((on: boolean) => this.setPaused(on))

        const tutorial = gui.addFolder('onboarding'), options = this.tutorialOptions
        tutorial.add(options, 'firstLaunch').name('before the first game (this load)')
        tutorial.add(options, 'replay').name('replay (T)')
        tutorial.add(options, 'skip').name('skip')

        // Test (Émilien, 2026-12-16): a mode's title card and background slide, without playing up to it.
        const jump = gui.addFolder('scene test: jump to mode')
        jump.add({ go: () => this.jumpToMode(0) }, 'go').name('easy')
        jump.add({ go: () => this.jumpToMode(1) }, 'go').name('medium (lait gendaire)')
        jump.add({ go: () => this.jumpToMode(2) }, 'go').name('hard (la crème)')
        jump.add({ go: () => this.jumpToMode(3) }, 'go').name('milkmaid (orgasmilk)')

        this.addSceneGui(gui)
    }
}
