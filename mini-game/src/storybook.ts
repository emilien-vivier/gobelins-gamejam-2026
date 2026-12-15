import GUI from 'lil-gui'
import { Audio } from './audio'
import { CFG } from './config'
import { zoneLabel } from './hud'
import { Input } from './input'
import { createState, practiceZone, update, type GameEvent, type PointKind, type ZoneType } from './logic'
import Scene from './scene'
import SlowMo from './slowmoFx'

// Storybook-like page: one target zone at a time, again and again, with the game's own rules,
// scene and controller. No round timer, hoof or nervous cow. Dev only: not part of the build.

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const percent = (x: number) => Math.round(x * 100) + '%'

// Émilien's variants (2026-12-15): each point is a click or a hold, alone, with a slide or in a double.
// `round-hold` is the hold phase between two rounds.
interface StoryDef { name: string; how: string; type?: ZoneType; first?: PointKind; second?: PointKind }
const stories = {
    click: { name: 'Click', type: 'click', how: 'Move the hand into the zone, then press.' },
    hold: { name: 'Hold', type: 'click', first: 'hold', how: 'Press in the zone and stay pressed until it is full.' },
    'slide-click': { name: 'Slide click', type: 'slide', how: 'Press in the top zone, stay pressed going down, let go at the end of the tail.' },
    'slide-hold': { name: 'Slide hold', type: 'slide', first: 'hold', how: 'Press and hold in the top zone until it is full, then stay pressed going down and let go at the end of the tail.' },
    'double-click-click': { name: 'Double click, click', type: 'double', how: 'Press in the top zone, stay pressed going down, let go in the bottom one.' },
    'double-click-hold': { name: 'Double click, hold', type: 'double', second: 'hold', how: 'Press in the top zone, stay pressed going down, then hold in the bottom one until it is full.' },
    'double-hold-click': { name: 'Double hold, click', type: 'double', first: 'hold', how: 'Press and hold in the top zone until it is full, then stay pressed going down and let go in the bottom one.' },
    'double-hold-hold': { name: 'Hold to hold', type: 'double', first: 'hold', second: 'hold', how: 'Press and hold in the top zone until it is full, stay pressed going down, then hold in the bottom one until it is full.' },
    'round-hold': { name: 'Between rounds', how: 'The hold between two rounds: press in the zone and stay pressed until it is full.' },
} satisfies Record<string, StoryDef>
type Story = keyof typeof stories
const names = Object.keys(stories) as Story[]
/** The zone type of a story; undefined for the hold between rounds. */
const typeOf = (s: Story): ZoneType | undefined => (stories[s] as StoryDef).type

// Where the zones sit, 0 = top of the teat, 1 = tip.
const place = { click: { center: 0.5, end: 0.5 }, slide: { center: 0.25, end: 0.7 }, double: { center: 0.25, end: 0.7 } }
const options = { timeLimit: true, pause: 0.9 } // on: the dot grows with the time to reach the zone
const startCfg = structuredClone(CFG)

const scene = new Scene($<HTMLCanvasElement>('c'))
const audio = new Audio()
const S = createState()
const input = new Input($<HTMLCanvasElement>('c'), () => scene.tubeScreenRange(), () => audio.init())

let story: Story = 'click'
let wait = 0 // seconds before the zone comes back after a result
let spent = 0 // seconds since the zone appeared
let tally = { ok: 0, failed: 0 }
let gui: GUI | undefined
let slowMo: SlowMo | undefined // prototype "heightened senses" slow motion, key S

function verdict(text: string, detail = '', kind: 'good' | 'bad' | '' = '') {
    const el = $('verdict')
    el.hidden = !text
    el.className = kind
    el.textContent = text
    const small = document.createElement('small')
    small.textContent = detail
    el.append(small)
    if (!text || !kind) return
    tally[kind === 'good' ? 'ok' : 'failed']++
    const li = document.createElement('li')
    li.textContent = `${kind === 'good' ? '✓' : '✗'} ${text}. ${detail}`
    $('log').prepend(li)
    while ($('log').children.length > 5) $('log').lastChild?.remove()
}

/** Puts the current zone back, untouched. */
function restart() {
    wait = 0
    spent = 0
    S.holdTime = 0
    const d = stories[story] as StoryDef, type = d.type
    if (!type) S.phase = 'hold'
    else practiceZone(S, { type, ...place[type], end: type === 'click' ? place.click.center : place[type].end, first: d.first ?? 'click', second: d.second ?? 'click' })
}

function select(next: Story) {
    story = next
    tally = { ok: 0, failed: 0 }
    $('log').replaceChildren()
    verdict('')
    for (const b of $('list').children) b.classList.toggle('on', (b as HTMLElement).dataset.story === next)
    $('how').textContent = stories[next].how
    location.hash = next
    buildGui()
    restart()
}

function buildGui() {
    gui?.destroy()
    gui = new GUI({ title: `${stories[story].name} settings` })
    const type = typeOf(story), d = stories[story] as StoryDef
    const holds = d.first === 'hold' || d.second === 'hold'
    const T = CFG.zoneTypes, Z = CFG.zone, H = CFG.hold
    const changed = () => restart()
    if (!type) {
        gui.add(H, 'time', 0.1, 5, 0.05).name('time to hold (s)')
        gui.add(H, 'half', 0.03, 0.4, 0.005).name('tolerance (±)')
        gui.add(H, 'center', 0, 1, 0.01).name('position')
        gui.add(H, 'drain', 0, 5, 0.1).name('drain when let go')
    } else {
        const p = place[type]
        gui.add(p, 'center', 0, 1, 0.01).name(type === 'click' ? 'position' : 'top position').onChange(changed)
        if (type !== 'click') gui.add(p, 'end', 0, 1, 0.01).name('bottom position').onChange(changed)
        if (holds) {
            gui.add(T, 'holdPointTime', 0.1, 3, 0.05).name('time to hold (s)').onChange(changed)
            gui.add(T, 'holdPointDrain', 0, 5, 0.1).name('drain when let go')
        }
        gui.add(Z, 'halfBase', 0.02, 0.3, 0.005).name('tolerance (±)').onChange(changed)
        if (type === 'slide') gui.add(T, 'slideEndTolerance', 0.5, 4, 0.05).name('end tolerance (x)')
        const time = gui.addFolder('time')
        time.add(options, 'timeLimit').name('time limit').onChange(changed)
        time.add(Z, 'durBase', 0.1, 4, 0.05).name('base time (s)').onChange(changed)
        time.add(Z, 'durPerDistance', 0, 4, 0.05).name('per distance (s)').onChange(changed)
        if (type === 'slide') time.add(T, 'slideExtraTime', 0, 4, 0.05).name('slide extra (s)').onChange(changed)
        if (type === 'double') time.add(T, 'doubleExtraTime', 0, 4, 0.05).name('double extra (s)').onChange(changed)
        const reward = gui.addFolder('milk')
        reward.add(Z, 'okMilk', 0, 3, 0.05).name('base')
        reward.add(Z, 'perfectBonus', 0, 3, 0.05).name('speed bonus (max)')
        reward.add(Z, 'perfectFrac', 0, 1, 0.01).name('perfect: time left')
        if (type === 'slide') reward.add(T, 'slideReward', 0, 5, 0.1).name('slide (x)')
        if (type === 'double') reward.add(T, 'doubleReward', 0, 5, 0.1).name('double (x)')
    }
    const press = gui.addFolder('pressure (all zones)')
    press.add(T, 'pressOn', 0.05, 1, 0.01).name('counts as pressed')
    press.add(T, 'pressOff', 0, 0.95, 0.01).name('counts as let go')
    gui.add(options, 'pause', 0, 3, 0.1).name('pause after a try (s)')
    gui.add({ copy: copyChanges }, 'copy').name('Copy changed values')
    slowMo?.addGui(gui, copySlowMo)
}

async function copySlowMo() {
    if (!slowMo) return
    const text = slowMo.values()
    try {
        await navigator.clipboard.writeText(text)
        verdict('Copied the slow-mo values')
    } catch {
        verdict('Could not copy', text)
    }
}

/** The values that differ from config.ts, ready to paste in a message. */
async function copyChanges() {
    const lines: string[] = []
    for (const group of Object.keys(CFG) as (keyof typeof CFG)[]) {
        const now = CFG[group] as Record<string, number>, before = startCfg[group] as Record<string, number>
        for (const key of Object.keys(now)) if (now[key] !== before[key]) lines.push(`${group}.${key}: ${before[key]} -> ${now[key]}`)
    }
    if (!lines.length) return verdict('Nothing changed yet')
    try {
        await navigator.clipboard.writeText(lines.join('\n'))
        verdict('Copied', lines.join(', '))
    } catch {
        verdict('Could not copy', lines.join(', '))
    }
}

/** Turns what the rules returned into a plain sentence. */
function explain(events: GameEvent[], pressedNow: boolean, pressedBefore: boolean) {
    const Z = S.zone, took = `${spent.toFixed(2)} s`
    for (const e of events) {
        if (e.type === 'zoneHit') verdict(e.perfect ? 'Validated: perfect' : 'Validated', `${took}, milk +${S.milk.toFixed(2)}`, 'good')
        else if (e.type === 'holdDone') verdict('Validated', `held for ${CFG.hold.time} s, done in ${took}`, 'good')
        else if (e.type === 'zoneDirty') {
            const type = typeOf(story) === 'double' ? 'double' : 'slide', d = stories[story] as StoryDef
            const half = CFG.zone.halfBase * (type === 'slide' ? CFG.zoneTypes.slideEndTolerance : 1), end = place[type].end
            if (d.second === 'hold') verdict('Failed: let go before the hold was full', `at ${percent(S.pos)}, no letting go until the end`, 'bad')
            else verdict('Failed: let go in the wrong place', `at ${percent(S.pos)}, the end is ${percent(end - half)} to ${percent(end + half)}`, 'bad')
        } else if (e.type === 'zoneMiss') verdict('Failed: too late', `the zone lasted ${took}`, 'bad')
        else if (e.type === 'zoneStep') verdict('Started: slide down')
        else continue
        if (e.type !== 'zoneStep') wait = Math.max(0.001, options.pause)
        return
    }
    if (pressedNow && !pressedBefore) {
        const at = !typeOf(story) ? CFG.hold : { center: Z.stage ? Z.end : Z.center, half: Z.half }
        if (Math.abs(S.pos - at.center) >= at.half) verdict('Pressed outside the zone', `at ${percent(S.pos)}, the zone is ${percent(at.center - at.half)} to ${percent(at.center + at.half)}`)
    }
}

function meters() {
    const Z = S.zone, T = CFG.zoneTypes
    const band = (id: string, center: number, half: number) => Object.assign($(id).style, { left: percent(center - half), width: percent(2 * half) })
    const type = typeOf(story)
    if (!type) band('bandA', CFG.hold.center, CFG.hold.half)
    else band('bandA', place[type].center, Z.half)
    $('bandB').hidden = !type || type === 'click'
    if (type === 'slide' || type === 'double') band('bandB', place[type].end, Z.half * (type === 'slide' ? T.slideEndTolerance : 1))
    $('posDot').style.left = percent(S.pos)
    $('posText').textContent = percent(S.pos)
    $('pressFill').style.width = percent(S.press)
    $('pressText').textContent = percent(S.press) + (S.squeezed ? ' (pressed)' : '')
    $('tickOn').style.left = percent(T.pressOn)
    $('tickOff').style.left = percent(T.pressOff)
    $('tally').textContent = `${tally.ok} validated, ${tally.failed} failed`
    const label = $('zoneLabel')
    label.hidden = wait > 0
    const [text, color] = !type ? ['● STAY PRESSED', '#b8860b'] : zoneLabel(S), p = scene.zoneScreen(S)
    label.textContent = text
    label.style.color = color
    label.style.transform = `translate(${p.x - 14}px, ${p.y}px) translate(-100%, -50%)`
}

let last = performance.now()
function frame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    // Real time for the page; the game rules run at the slow motion's rules speed.
    const rulesDt = slowMo ? slowMo.update(dt) : dt
    if (wait > 0) {
        wait -= dt
        S.phase = 'idle' // the zone is away; the ring still follows the controller
        if (wait <= 0) restart()
    } else {
        // Only the zone matters here: the round never ends (time or milk) and no hoof comes.
        S.timeLeft = S.time
        S.target = 1e6
        S.nextKick = 999
        S.agit = 0
        if (S.phase === 'play' && !options.timeLimit) S.zone.left = S.zone.duration
        spent += rulesDt
    }
    const before = S.squeezed, trying = wait <= 0
    const events = update(S, input.sample(), rulesDt, Math.random, dt) // the hand keeps real time
    if (slowMo?.onValidate && events.some((e) => e.type === 'zoneHit' || e.type === 'holdDone')) slowMo.start()
    if (trying) explain(events, S.squeezed, before)
    for (const e of events) if (e.type !== 'roundStart') audio.play(e)
    scene.update(S, dt, events)
    meters()
    requestAnimationFrame(frame)
}

for (const [i, name] of names.entries()) {
    const b = document.createElement('button')
    b.dataset.story = name
    b.textContent = `${i + 1}  ${stories[name].name}`
    b.addEventListener('click', () => { select(name); b.blur() }) // keep Space for pressing
    $('list').append(b)
}
$('reset').addEventListener('click', () => { select(story); $('reset').blur() })
addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return
    if (e.key.toLowerCase() === 'r') select(story)
    else if (e.key.toLowerCase() === 's' && !e.repeat) slowMo?.press()
    else if (names[+e.key - 1]) select(names[+e.key - 1])
})
addEventListener('resize', () => scene.resize())

if (import.meta.env.DEV) Object.assign(window, { __mg: { scene, S, slowMo: () => slowMo } })

void scene.init().then(() => {
    slowMo = new SlowMo(scene, audio)
    const asked = location.hash.slice(1) as Story
    select(names.includes(asked) ? asked : 'click')
    requestAnimationFrame(frame)
})
