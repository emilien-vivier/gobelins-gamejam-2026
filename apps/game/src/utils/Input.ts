import type GUI from 'lil-gui'
import type { Controls } from '../game/logic'
import { CONTROLLER_CONFIG, GAME_CONFIG } from '../common/gameConfig'
import { mapPosition, mapPressure, parseLine, validPosition, type SerialMessage } from '../game/serialProtocol'
import SerialLink from './SerialLink'
import type Cabinet from './Cabinet'

// Controller layer. The mouse simulates the arcade ring controller:
//   pointer height = ring position along the teat, held click (or Space) = pressure.
// The real controller (controller/paf_controller: laser height in mm + pressure) plugs in through
// Web Serial (SerialLink), or through the Axis cabinet's launcher (Cabinet), and replaces the mouse
// once its first values arrive; the mouse and Space work again as soon as it is unplugged. Its protocol is read in game/serialProtocol.ts.
// A prototype controller that sends plain lines of numbers still works: the position and pressure
// channels are detected on their own (position stays in 20..120, pressure is the one that goes
// highest) or picked by hand in the two lists.

interface NumbersState {
    vals: number[]
    ip: number
    iq: number
    auto: boolean
    seen: [number, number][]
    inr: number[]
    cnt: number
    n: number
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
/** Elements that keep their own clicks; a press anywhere else is the game's. */
const CONTROLS = 'button, input, select, textarea, label, a, .lil-gui, #side'
const STORAGE = 'milking-controller1'
const OLD_STORAGE = 'milking-cfg1' // the prototype's saved range, read once

export default class Input {
    public link: SerialLink
    /** Last values from the controller, raw and mapped (shown in the debug panel). */
    public live = {
        status: 'Not connected (mouse and Space)',
        line: '',
        position: Number.NaN, // mm
        pressure: Number.NaN, // 0..1023
        velocity: Number.NaN, // mm/s, from the firmware (the game computes its own)
        acceleration: Number.NaN,
        pos: 0, // 0..1 along the teat
        press: 0, // 0..1
        noTarget: 0, // readings dropped because the laser saw nothing
        seenMin: Number.POSITIVE_INFINITY, // position range seen since connecting (calibration)
        seenMax: Number.NEGATIVE_INFINITY,
        pressureMax: 0,
    }

    private posTarget = 0
    private down = false
    private hasSample = false // the controller drives the game only once it sent values
    private serialDown = false
    private numbers: NumbersState = { vals: [], ip: 0, iq: 3, auto: true, seen: [], inr: [], cnt: 0, n: 0 }
    private el = {
        ui: $('ui'), st: $('st'), conn: $<HTMLButtonElement>('bConn'), inv: $<HTMLButtonElement>('bInv'),
        selP: $<HTMLSelectElement>('selP'), selQ: $<HTMLSelectElement>('selQ'), dbg: $('dbg'),
        cfg: { positionTop: $<HTMLInputElement>('cTop'), positionBottom: $<HTMLInputElement>('cBot'), pressureRest: $<HTMLInputElement>('cRest'), pressureFull: $<HTMLInputElement>('cFull') },
    }

    /** `range()` gives the screen y of the top and the tip of the teat, so the mouse height matches the ring. */
    private range: () => [number, number]
    private onPress: () => void

    constructor(canvas: HTMLCanvasElement, range: () => [number, number], onPress: () => void, cabinet?: Cabinet) {
        this.range = range
        this.onPress = onPress
        const set = (e: PointerEvent) => {
            const [y0, y1] = this.range()
            this.posTarget = clamp01((e.clientY - y0) / (y1 - y0))
        }
        // Listened to on the whole window, not the canvas: whatever is drawn over it (texts, zone
        // icons, the controller bar) can never swallow a press (Émilien felt texts blocked clicks).
        // Only real controls (buttons, fields, the debug panel, the storybook's side panel) keep theirs.
        const onControl = (e: Event) => e.target instanceof Element && e.target.closest(CONTROLS) !== null
        addEventListener('pointermove', set)
        addEventListener('pointerdown', (e) => {
            set(e)
            if (onControl(e) || e.button > 0) return
            e.preventDefault() // no text selection or focus change: the press is for the game
            this.down = true
            this.onPress()
        })
        addEventListener('pointerup', () => { this.down = false })
        addEventListener('pointercancel', () => { this.down = false })
        addEventListener('blur', () => { this.down = false }) // let go outside the window
        canvas.addEventListener('contextmenu', (e) => e.preventDefault())
        addEventListener('keydown', (e) => {
            if (e.code === 'Space') { e.preventDefault(); this.down = true; this.onPress() }
        })
        addEventListener('keyup', (e) => { if (e.code === 'Space') this.down = false })

        this.load()
        this.link = new SerialLink((line) => this.onLine(line), (text) => this.status(text), () => this.onOpen())
        if (cabinet) this.link.attachCabinet(cabinet)
        this.initBar()
        if (import.meta.env.DEV && new URLSearchParams(location.search).has('fakeController')) this.link.startFake()
    }

    /** True while the real (or fake) controller drives the game. */
    get serial() { return this.link.on && this.hasSample }

    sample(): Controls {
        if (this.serial) return { pos: this.live.pos, press: this.live.press, serial: true }
        return { pos: this.posTarget, press: this.down ? 1 : 0, serial: false }
    }

    // ---------- reading the controller ----------

    private onLine(line: string) {
        const m = parseLine(line)
        if (!m) return
        this.live.line = line
        if (m.kind === 'ready') this.link.ready(m.controller)
        else if (m.kind === 'sensor') this.onSensor(m)
        else if (m.kind === 'numbers') this.onNumbers(m.values)
        else this.status('Controller says: ' + m.text)
    }

    private onSensor(m: Extract<SerialMessage, { kind: 'sensor' }>) {
        const c = CONTROLLER_CONFIG, live = this.live
        if (m.position !== undefined) {
            if (validPosition(m.position, c)) {
                live.position = m.position
                live.seenMin = Math.min(live.seenMin, m.position)
                live.seenMax = Math.max(live.seenMax, m.position)
            } else live.noTarget++
        }
        if (m.pressure !== undefined) {
            live.pressure = m.pressure
            live.pressureMax = Math.max(live.pressureMax, m.pressure)
        }
        if (m.velocity !== undefined) live.velocity = m.velocity
        if (m.acceleration !== undefined) live.acceleration = m.acceleration
        this.remap()
    }

    /** Raw values to the game's 0..1, again after each value or calibration change. */
    private remap() {
        const c = CONTROLLER_CONFIG, live = this.live
        if (!Number.isNaN(live.position)) live.pos = mapPosition(live.position, c)
        if (!Number.isNaN(live.pressure)) live.press = mapPressure(live.pressure, c)
        if (!this.link.on || (Number.isNaN(live.position) && Number.isNaN(live.pressure))) return
        this.hasSample = true
        this.pressEdge()
    }

    /** A squeeze counts as a press (its click sound), with the game's own two thresholds. */
    private pressEdge() {
        const Z = GAME_CONFIG.zoneTypes
        const down = this.live.press > (this.serialDown ? Z.pressOff : Z.pressOn)
        if (down && !this.serialDown) this.onPress()
        this.serialDown = down
    }

    private onNumbers(v: number[]) {
        const s = this.numbers, n = v.length
        s.vals = v
        if (n !== s.n) {
            s.n = n
            s.seen = v.map((x) => [x, x])
            s.inr = v.map(() => 0)
            s.cnt = 0
            if (s.ip >= n) s.ip = 0
            if (s.iq >= n) s.iq = n - 1
            this.fillSelects(n)
        }
        s.cnt++
        for (let k = 0; k < n; k++) {
            s.seen[k][0] = Math.min(s.seen[k][0], v[k])
            s.seen[k][1] = Math.max(s.seen[k][1], v[k])
            if (v[k] >= 20 && v[k] <= 120) s.inr[k]++
        }
        // auto detection until the channels are picked by hand
        if (s.auto && s.cnt >= 20 && s.cnt % 10 === 0) {
            let pi = 0
            for (let k = 1; k < n; k++) if (s.inr[k] > s.inr[pi]) pi = k
            if (s.inr[pi] / s.cnt > 0.5) {
                let qi = -1
                for (let k = 0; k < n; k++) if (k !== pi && (qi < 0 || s.seen[k][1] > s.seen[qi][1])) qi = k
                if (qi >= 0 && (pi !== s.ip || qi !== s.iq)) {
                    s.ip = pi; s.iq = qi
                    this.el.selP.value = String(pi); this.el.selQ.value = String(qi)
                }
            }
        }
        this.onSensor({ kind: 'sensor', key: '', position: v[s.ip], pressure: v[s.iq] })
    }

    // ---------- the controller bar (shown with the debug panel) ----------

    private initBar() {
        const el = this.el, c = CONTROLLER_CONFIG
        for (const k of Object.keys(el.cfg) as (keyof typeof el.cfg)[]) {
            el.cfg[k].addEventListener('change', () => {
                const v = parseFloat(el.cfg[k].value)
                if (!isNaN(v)) { c[k] = v; this.changed() }
            })
        }
        el.selP.addEventListener('change', () => { this.numbers.ip = +el.selP.value; this.numbers.auto = false; this.save() })
        el.selQ.addEventListener('change', () => { this.numbers.iq = +el.selQ.value; this.numbers.auto = false; this.save() })
        el.conn.addEventListener('click', () => {
            if (this.link.on) void this.link.disconnect()
            else void this.link.connect()
            el.conn.blur()
        })
        el.inv.addEventListener('click', () => {
            c.reversed = !c.reversed
            this.changed()
            this.status('Reversed: ' + (c.reversed ? 'yes' : 'no'))
            el.inv.blur()
        })
        this.refreshBar()
        setInterval(() => this.refreshBar(), 100)
    }

    private status(text: string) {
        this.live.status = text
        this.el.st.textContent = text
        if (!this.link?.on) { this.hasSample = false; this.serialDown = false }
    }

    private onOpen() {
        const live = this.live
        live.position = live.pressure = live.velocity = live.acceleration = Number.NaN
        live.line = ''
        this.hasSample = false
        this.serialDown = false
        this.numbers.n = 0
        this.resetSeen()
    }

    private refreshBar() {
        const el = this.el, live = this.live, on = this.link.on
        el.conn.textContent = on ? 'Disconnect the controller' : 'Connect the controller'
        el.inv.disabled = !on
        el.selP.disabled = el.selQ.disabled = this.numbers.n === 0
        for (const k of Object.keys(el.cfg) as (keyof typeof el.cfg)[]) {
            if (document.activeElement !== el.cfg[k]) el.cfg[k].value = String(CONTROLLER_CONFIG[k])
        }
        if (!on || el.ui.hidden) { el.dbg.hidden = true; return }
        el.dbg.hidden = false
        const f = (x: number) => (Number.isNaN(x) ? '-' : Number.isInteger(x) ? String(x) : x.toFixed(2))
        let t = (this.link.controller ? `controller: ${this.link.controller}` : `link: ${this.link.state}`) + `   ${this.link.linesPerSecond} lines/s\n`
        t += 'line: ' + (live.line || '(nothing received yet: move the ring)') + '\n'
        t += `position ${f(live.position)} mm   pressure ${f(live.pressure)}\n`
        t += `seen ${f(live.seenMin)} ... ${f(live.seenMax)} mm   pressure max ${f(live.pressureMax)}`
        if (live.noTarget) t += `   no target x${live.noTarget}`
        t += '\n-> position ' + live.pos.toFixed(2) + '   pressure ' + live.press.toFixed(2)
        if (this.numbers.n) t += this.numbers.auto ? '   (channels: auto)' : '   (channels: picked)'
        el.dbg.textContent = t
    }

    private fillSelects(n: number) {
        const s = this.numbers
        ;[this.el.selP, this.el.selQ].forEach((sel, k) => {
            sel.innerHTML = ''
            for (let i = 0; i < n; i++) {
                const o = document.createElement('option')
                o.value = String(i)
                o.textContent = '#' + (i + 1)
                sel.appendChild(o)
            }
            sel.value = String(Math.min(n - 1, k ? s.iq : s.ip))
        })
    }

    // ---------- calibration, saved in this browser ----------

    private resetSeen() {
        const live = this.live
        live.seenMin = Number.POSITIVE_INFINITY
        live.seenMax = Number.NEGATIVE_INFINITY
        live.pressureMax = 0
        live.noTarget = 0
    }

    /** After a calibration change: map again and remember it. */
    private changed() {
        this.remap()
        this.save()
    }

    private load() {
        const c = CONTROLLER_CONFIG
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE) || 'null')
            if (saved) {
                for (const k of ['positionTop', 'positionBottom', 'pressureRest', 'pressureFull'] as const) if (typeof saved[k] === 'number') c[k] = saved[k]
                c.reversed = !!saved.reversed
                this.numbers.auto = saved.auto !== false
                if (!this.numbers.auto) { this.numbers.ip = saved.ip; this.numbers.iq = saved.iq }
                return
            }
            const old = JSON.parse(localStorage.getItem(OLD_STORAGE) || 'null')
            if (old?.cfg) {
                c.positionTop = old.cfg.top ?? c.positionTop
                c.positionBottom = old.cfg.bot ?? c.positionBottom
                c.pressureRest = old.cfg.rest ?? c.pressureRest
                c.pressureFull = old.cfg.full ?? c.pressureFull
                c.reversed = !!old.inv
            }
        } catch { /* ignore a broken saved config */ }
    }

    private save() {
        const c = CONTROLLER_CONFIG, s = this.numbers
        try {
            localStorage.setItem(STORAGE, JSON.stringify({
                positionTop: c.positionTop, positionBottom: c.positionBottom, pressureRest: c.pressureRest,
                pressureFull: c.pressureFull, reversed: c.reversed, auto: s.auto, ip: s.ip, iq: s.iq,
            }))
        } catch { /* ignore */ }
    }

    // ---------- debug panel (rule C7) ----------

    addGui(parent: GUI) {
        const gui = parent.addFolder('controller'), c = CONTROLLER_CONFIG, live = this.live
        const changed = () => this.changed()
        const actions = {
            connect: () => void this.link.connect(),
            disconnect: () => void this.link.disconnect(),
            fake: () => this.link.startFake(),
            top: () => { if (!Number.isNaN(live.position)) { c.positionTop = live.position; changed() } },
            bottom: () => { if (!Number.isNaN(live.position)) { c.positionBottom = live.position; changed() } },
            seenRange: () => {
                if (live.seenMax <= live.seenMin) return
                const flip = c.positionTop > c.positionBottom
                c.positionTop = flip ? live.seenMax : live.seenMin
                c.positionBottom = flip ? live.seenMin : live.seenMax
                changed()
            },
            rest: () => { if (!Number.isNaN(live.pressure)) { c.pressureRest = live.pressure; changed() } },
            full: () => { if (live.pressureMax > c.pressureRest) { c.pressureFull = live.pressureMax; changed() } },
            resetSeen: () => this.resetSeen(),
        }
        gui.add(actions, 'connect').name('connect (Chrome / Edge)')
        gui.add(actions, 'disconnect')
        gui.add(actions, 'fake').name('fake controller (no hardware)')
        gui.add(live, 'status').name('status').listen().disable()

        const values = gui.addFolder('live values')
        for (const k of ['position', 'pressure', 'velocity', 'acceleration', 'pos', 'press', 'seenMin', 'seenMax', 'pressureMax', 'noTarget'] as const) {
            values.add(live, k).listen().disable()
        }
        values.add(this.link, 'linesPerSecond').name('lines / s').listen().disable()

        const cal = gui.addFolder('calibration')
        cal.add(actions, 'top').name('top = ring now')
        cal.add(actions, 'bottom').name('bottom = ring now')
        cal.add(actions, 'seenRange').name('top..bottom = range seen')
        cal.add(actions, 'rest').name('rest = pressure now')
        cal.add(actions, 'full').name('max = strongest squeeze seen')
        cal.add(actions, 'resetSeen').name('forget what was seen')
        cal.add(c, 'positionTop', 0, 300, 1).name('top (mm)').listen().onChange(changed)
        cal.add(c, 'positionBottom', 0, 300, 1).name('bottom (mm)').listen().onChange(changed)
        cal.add(c, 'positionMaxValid', 100, 8190, 10).name('ignore above (mm, no target)')
        cal.add(c, 'pressureRest', 0, 1023, 1).name('pressure rest').listen().onChange(changed)
        cal.add(c, 'pressureFull', 1, 1023, 1).name('pressure max').listen().onChange(changed)
        cal.add(c, 'reversed').name('reverse direction').listen().onChange(changed)

        const link = gui.addFolder('link')
        link.add(c, 'pingInterval', 0.1, 3, 0.1).name('ping every (s)')
        link.add(c, 'pingTries', 1, 20, 1).name('ping tries')
        link.add(c, 'fakePeriod', 0.4, 5, 0.1).name('fake gesture (s)')
        link.add(c, 'baudRate', [9600, 57600, 115200]).name('baud rate (reconnect)')
    }
}
