import type GUI from 'lil-gui'
import type Experience from '../Experience'
import MilkingWorld from './MilkingWorld'
import { GAME_CONFIG } from '../common/gameConfig'
import { createState, practiceZone, TIER_LABEL, update, type GameEvent, type PointKind, type State, type ZoneType } from '../game/logic'
import GameAudio from '../audio/GameAudio'
import { zoneLabel } from '../ui/Hud'

// Zone storybook (dev only, not in the build): one target zone at a time, again and again, with the
// game's own rules, scene and controller. No round timer or stressed cow.

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const percent = (x: number) => Math.round(x * 100) + '%'

// Émilien's variants (2026-12-15): each point is a click or a hold, alone, with a slide or in a double.
interface StoryDef { name: string; how: string; type: ZoneType; first?: PointKind; second?: PointKind }
const STORIES = {
    click: { name: 'Click', type: 'click', how: 'Move the hand into the zone, then press.' },
    hold: { name: 'Hold', type: 'click', first: 'hold', how: 'Press in the zone and stay pressed until it is full.' },
    'slide-click': { name: 'Slide click', type: 'slide', how: 'Press in the top zone, stay pressed going down, let go at the end of the tail.' },
    'slide-hold': { name: 'Slide hold', type: 'slide', first: 'hold', how: 'Press and hold in the top zone until it is full, then stay pressed going down and let go at the end of the tail.' },
    'double-click-hold': { name: 'Double click, hold', type: 'double', second: 'hold', how: 'Press in the top zone, stay pressed going down, then hold in the bottom one until it is full.' },
    'double-hold-hold': { name: 'Hold to hold', type: 'double', first: 'hold', second: 'hold', how: 'Press and hold in the top zone until it is full, stay pressed going down, then hold in the bottom one until it is full.' },
} satisfies Record<string, StoryDef>
type Story = keyof typeof STORIES
const NAMES = Object.keys(STORIES) as Story[]
const typeOf = (story: Story): ZoneType => STORIES[story].type

export default class StorybookWorld extends MilkingWorld {
    public S: State = createState()

    private audio = new GameAudio()
    // Where the zones sit, 0 = top of the teat, 1 = tip.
    private place = { click: { center: 0.5, end: 0.5 }, slide: { center: 0.25, end: 0.7 }, double: { center: 0.25, end: 0.7 } }
    private options = { timeLimit: true, pause: 0.9 } // time limit on: the dot grows with the time to reach the zone
    private startConfig = structuredClone(GAME_CONFIG)
    private story: Story = 'click'
    private wait = 0 // seconds before the zone comes back after a result
    private spent = 0 // seconds since the zone appeared
    private tally = { ok: 0, failed: 0 }
    private storyGui: GUI

    constructor(experience: Experience) {
        super(experience)
        const gui = experience.helpers.GUI
        // The story's own settings first, open; the scene's folders after it, closed.
        this.storyGui = gui.addFolder('story').open()
        this.addSceneGui(gui)

        for (const [i, name] of NAMES.entries()) {
            const button = document.createElement('button')
            button.dataset.story = name
            button.textContent = `${i + 1}  ${STORIES[name].name}`
            button.addEventListener('click', () => { this.select(name); button.blur() }) // keep Space for pressing
            $('list').append(button)
        }
        $('reset').addEventListener('click', () => { this.select(this.story); $('reset').blur() })
        window.addEventListener('keydown', (event) => {
            if (event.target instanceof HTMLInputElement) return
            if (event.key.toLowerCase() === 'r') this.select(this.story)
            else if (NAMES[+event.key - 1]) this.select(NAMES[+event.key - 1])
        })

        if (import.meta.env.DEV) Object.assign(window, { __mg: { world: this, S: this.S } })
        const asked = location.hash.slice(1) as Story
        this.select(NAMES.includes(asked) ? asked : 'click')
    }

    protected onPress() {
        this.audio.init()
    }

    private verdict(text: string, detail = '', kind: 'good' | 'bad' | '' = '') {
        const el = $('verdict')
        el.hidden = !text
        el.className = kind
        el.textContent = text
        const small = document.createElement('small')
        small.textContent = detail
        el.append(small)
        if (!text || !kind) return
        this.tally[kind === 'good' ? 'ok' : 'failed']++
        const li = document.createElement('li')
        li.textContent = `${kind === 'good' ? '✓' : '✗'} ${text}. ${detail}`
        $('log').prepend(li)
        while ($('log').children.length > 5) $('log').lastChild?.remove()
    }

    /** Puts the current zone back, untouched. */
    private restart() {
        this.wait = 0
        this.spent = 0
        const d = STORIES[this.story] as StoryDef, type = d.type, place = this.place
        practiceZone(this.S, { type, ...place[type], end: type === 'click' ? place.click.center : place[type].end, first: d.first ?? 'click', second: d.second ?? 'click' })
    }

    private select(next: Story) {
        this.story = next
        this.tally = { ok: 0, failed: 0 }
        $('log').replaceChildren()
        this.verdict('')
        for (const button of $('list').children) button.classList.toggle('on', (button as HTMLElement).dataset.story === next)
        $('how').textContent = STORIES[next].how
        location.hash = next
        this.buildGui()
        this.restart()
    }

    private buildGui() {
        const gui = this.storyGui
        for (const folder of [...gui.folders]) folder.destroy()
        for (const controller of [...gui.controllers]) controller.destroy()
        gui.title(`${STORIES[this.story].name} settings`)
        const type = typeOf(this.story), d = STORIES[this.story] as StoryDef
        const holds = d.first === 'hold' || d.second === 'hold'
        const T = GAME_CONFIG.zoneTypes, Z = GAME_CONFIG.zone
        const changed = () => this.restart()
        const p = this.place[type]
        gui.add(p, 'center', 0, 1, 0.01).name(type === 'click' ? 'position' : 'top position').onChange(changed)
        if (type !== 'click') gui.add(p, 'end', 0, 1, 0.01).name('bottom position').onChange(changed)
        if (holds) {
            gui.add(T, 'holdPointTime', 0.1, 3, 0.05).name('time to hold (s)').onChange(changed)
            gui.add(T, 'holdPointDrain', 0, 5, 0.1).name('drain when let go')
        }
        gui.add(Z, 'halfBase', 0.02, 0.3, 0.005).name('tolerance (±)').onChange(changed)
        if (type === 'slide') gui.add(T, 'slideEndTolerance', 0.5, 4, 0.05).name('end tolerance (x)')
        const time = gui.addFolder('time').open()
        time.add(this.options, 'timeLimit').name('time limit').onChange(changed)
        time.add(Z, 'durBase', 0.1, 4, 0.05).name('base time (s)').onChange(changed)
        time.add(Z, 'durPerDistance', 0, 4, 0.05).name('per distance (s)').onChange(changed)
        const reward = gui.addFolder('milk').open()
        reward.add(Z, 'okMilk', 0, 3, 0.05).name('base')
        const tiers = GAME_CONFIG.tiers
        reward.add(tiers, 'chauffeAt', 0, 1, 0.01).name('ÇA CHAUFFE from time left')
        reward.add(tiers, 'infatigableAt', 0, 1, 0.01).name('INFATIGABLE from time left')
        reward.add(tiers, 'timideBonus', 0, 3, 0.05).name('TIMIDE bonus')
        reward.add(tiers, 'chauffeBonus', 0, 3, 0.05).name('ÇA CHAUFFE bonus')
        reward.add(tiers, 'infatigableBonus', 0, 3, 0.05).name('INFATIGABLE bonus')
        if (type === 'slide') reward.add(T, 'slideReward', 0, 5, 0.1).name('slide (x)')
        if (type === 'double') reward.add(T, 'doubleReward', 0, 5, 0.1).name('double (x)')
        const press = gui.addFolder('pressure (all zones)').open()
        press.add(T, 'pressOn', 0.05, 1, 0.01).name('counts as pressed')
        press.add(T, 'pressOff', 0, 0.95, 0.01).name('counts as let go')
        gui.add(this.options, 'pause', 0, 3, 0.1).name('pause after a try (s)')
        gui.add({ copy: () => this.copyChanges() }, 'copy').name('Copy changed values')
    }

    /** The values that differ from gameConfig.ts, ready to paste in a message. */
    private async copyChanges() {
        const lines: string[] = []
        for (const group of Object.keys(GAME_CONFIG) as (keyof typeof GAME_CONFIG)[]) {
            const now = GAME_CONFIG[group] as Record<string, number>, before = this.startConfig[group] as Record<string, number>
            for (const key of Object.keys(now)) if (now[key] !== before[key]) lines.push(`${group}.${key}: ${before[key]} -> ${now[key]}`)
        }
        if (!lines.length) return this.verdict('Nothing changed yet')
        try {
            await navigator.clipboard.writeText(lines.join('\n'))
            this.verdict('Copied', lines.join(', '))
        } catch {
            this.verdict('Could not copy', lines.join(', '))
        }
    }

    /** Turns what the rules returned into a plain sentence. */
    private explain(events: GameEvent[], pressedNow: boolean, pressedBefore: boolean) {
        const S = this.S, Z = S.zone, took = `${this.spent.toFixed(2)} s`
        for (const e of events) {
            if (e.type === 'zoneHit') this.verdict(`Validated: ${TIER_LABEL[e.tier]}`, `${took}, milk +${S.milk.toFixed(2)}`, 'good')
            else if (e.type === 'zoneDirty') {
                const type = typeOf(this.story) === 'double' ? 'double' : 'slide', d = STORIES[this.story] as StoryDef
                const half = GAME_CONFIG.zone.halfBase * (type === 'slide' ? GAME_CONFIG.zoneTypes.slideEndTolerance : 1), end = this.place[type].end
                if (d.second === 'hold') this.verdict('Failed: let go before the hold was full', `at ${percent(S.pos)}, no letting go until the end`, 'bad')
                else this.verdict('Failed: let go in the wrong place', `at ${percent(S.pos)}, the end is ${percent(end - half)} to ${percent(end + half)}`, 'bad')
            } else if (e.type === 'zoneMiss') this.verdict('Failed: too late', `the zone lasted ${took}`, 'bad')
            else if (e.type === 'zoneStep') this.verdict('Started: slide down')
            else continue
            if (e.type !== 'zoneStep') this.wait = Math.max(0.001, this.options.pause)
            return
        }
        if (pressedNow && !pressedBefore) {
            const at = { center: Z.stage ? Z.end : Z.center, half: Z.half + S.grace }
            if (Math.abs(S.pos - at.center) >= at.half) this.verdict('Pressed outside the zone', `at ${percent(S.pos)}, the zone is ${percent(at.center - at.half)} to ${percent(at.center + at.half)}`)
        }
    }

    private meters() {
        const S = this.S, Z = S.zone, T = GAME_CONFIG.zoneTypes
        const band = (id: string, center: number, half: number) => Object.assign($(id).style, { left: percent(center - half), width: percent(2 * half) })
        const type = typeOf(this.story)
        band('bandA', this.place[type].center, Z.half)
        $('bandB').hidden = type === 'click'
        if (type === 'slide' || type === 'double') band('bandB', this.place[type].end, Z.half * (type === 'slide' ? T.slideEndTolerance : 1))
        $('posDot').style.left = percent(S.pos)
        $('posText').textContent = percent(S.pos)
        $('pressFill').style.width = percent(S.press)
        $('pressText').textContent = percent(S.press) + (S.squeezed ? ' (pressed)' : '')
        $('tickOn').style.left = percent(T.pressOn)
        $('tickOff').style.left = percent(T.pressOff)
        $('tally').textContent = `${this.tally.ok} validated, ${this.tally.failed} failed`
        const label = $('zoneLabel')
        label.hidden = this.wait > 0
        const [text, color] = zoneLabel(S), p = this.station.zoneScreen(S)
        label.textContent = text
        label.style.color = color
        label.style.transform = `translate(${p.x - 14}px, ${p.y}px) translate(-100%, -50%)`
    }

    public update() {
        const S = this.S, dt = Math.min(0.05, Math.max(0.001, this.experience.time.delta / 1000))
        if (this.wait > 0) {
            this.wait -= dt
            S.phase = 'idle' // the zone is away; the hand still follows the controller
            if (this.wait <= 0) this.restart()
        } else {
            // Only the zone matters here: the game never ends, a missed try costs nothing,
            // and time survived does not raise the difficulty.
            S.stress = 0
            S.elapsed = 0
            if (S.phase === 'play' && !this.options.timeLimit) S.zone.left = S.zone.duration
            this.spent += dt
        }
        const before = S.squeezed, trying = this.wait <= 0
        S.grace = this.station.ringGrace()
        const events = update(S, this.input.sample(), dt)
        if (trying) this.explain(events, S.squeezed, before)
        for (const e of events) if (e.type !== 'start' && e.type !== 'stressUp') this.audio.play(e)
        this.stage(S, dt, events)
        this.meters()
    }
}
