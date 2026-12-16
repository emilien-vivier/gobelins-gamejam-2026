import type { Controls } from '../game/logic'

// Controller layer. The mouse simulates the arcade ring controller:
//   pointer height = ring position along the teat, held click (or Space) = pressure.
// A real controller plugs in through Web Serial (115200 baud) and replaces the mouse.
// Ported from the 2D prototype: lines of numbers, the position and pressure channels are
// detected on their own (position stays in 20..120, pressure is the one that goes highest)
// or picked by hand in the two lists.

/* Minimal Web Serial typings (the DOM lib does not ship them). */
interface SerialPortLike {
    open(o: { baudRate: number }): Promise<void>
    readable: ReadableStream<Uint8Array>
}
interface SerialLike { requestPort(): Promise<SerialPortLike> }

interface SerialState {
    on: boolean
    vals: number[]
    line: string
    pos: number
    q: number
    ip: number
    iq: number
    auto: boolean
    inv: boolean
    cfg: { top: number; bot: number; rest: number; full: number }
    seen: [number, number][]
    inr: number[]
    cnt: number
    n: number
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
/** Elements that keep their own clicks; a press anywhere else is the game's. */
const CONTROLS = 'button, input, select, textarea, label, a, .lil-gui, #side'

export default class Input {
    private posTarget = 0
    private down = false
    private serial: SerialState = {
        on: false, vals: [], line: '', pos: 0, q: 0, ip: 0, iq: 3, auto: true, inv: false,
        cfg: { top: 30, bot: 110, rest: 0, full: 500 }, seen: [], inr: [], cnt: 0, n: 0,
    }
    private el = {
        st: $('st'), conn: $<HTMLButtonElement>('bConn'), inv: $<HTMLButtonElement>('bInv'),
        selP: $<HTMLSelectElement>('selP'), selQ: $<HTMLSelectElement>('selQ'), dbg: $('dbg'),
        cfg: { top: $<HTMLInputElement>('cTop'), bot: $<HTMLInputElement>('cBot'), rest: $<HTMLInputElement>('cRest'), full: $<HTMLInputElement>('cFull') },
    }

    /** `range()` gives the screen y of the top and the tip of the teat, so the mouse height matches the ring. */
    private range: () => [number, number]
    private onPress: () => void

    constructor(canvas: HTMLCanvasElement, range: () => [number, number], onPress: () => void) {
        this.range = range
        this.onPress = onPress
        const set = (e: PointerEvent) => {
            if (this.serial.on) return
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
        this.initSerialUi()
    }

    sample(): Controls {
        if (this.serial.on) return { pos: this.serial.pos, press: this.serial.q, serial: true }
        return { pos: this.posTarget, press: this.down ? 1 : 0, serial: false }
    }

    // ---------- Web Serial ----------
    private initSerialUi() {
        const s = this.serial, el = this.el
        try {
            const c = JSON.parse(localStorage.getItem('milking-cfg1') || 'null')
            if (c) {
                Object.assign(s.cfg, c.cfg || {})
                s.inv = !!c.inv
                s.auto = c.auto !== false
                if (!s.auto) { s.ip = c.ip; s.iq = c.iq }
            }
        } catch { /* ignore a broken saved config */ }
        for (const k of Object.keys(el.cfg) as (keyof typeof el.cfg)[]) {
            el.cfg[k].value = String(s.cfg[k])
            el.cfg[k].addEventListener('change', () => {
                const v = parseFloat(el.cfg[k].value)
                if (!isNaN(v)) { s.cfg[k] = v; this.save() }
            })
        }
        el.selP.addEventListener('change', () => { s.ip = +el.selP.value; s.auto = false; this.save() })
        el.selQ.addEventListener('change', () => { s.iq = +el.selQ.value; s.auto = false; this.save() })
        el.conn.addEventListener('click', () => { void this.connect(); el.conn.blur() })
        el.inv.addEventListener('click', () => {
            s.inv = !s.inv
            this.save()
            this.status('Reversed: ' + (s.inv ? 'yes' : 'no'))
            el.inv.blur()
        })
        setInterval(() => this.refreshDebug(), 100)
    }

    private save() {
        const s = this.serial
        try { localStorage.setItem('milking-cfg1', JSON.stringify({ cfg: s.cfg, inv: s.inv, auto: s.auto, ip: s.ip, iq: s.iq })) } catch { /* ignore */ }
    }
    private status(t: string) { this.el.st.textContent = t }

    private fillSelects(n: number) {
        const s = this.serial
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

    private mapSample(v: number[]) {
        const s = this.serial, n = v.length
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
        const c = s.cfg
        let pos = (v[s.ip] - c.top) / (c.bot - c.top || 1)
        const q = (v[s.iq] - c.rest) / (c.full - c.rest || 1)
        if (s.inv) pos = 1 - pos
        s.pos = clamp01(pos)
        s.q = clamp01(q)
    }

    private parseLine(l: string) {
        const m = l.match(/-?\d+(?:\.\d+)?/g)
        if (!m || m.length < 2 || m.length > 12) return
        this.serial.line = l.trim()
        this.serial.vals = m.map(Number)
        this.mapSample(this.serial.vals)
    }

    private refreshDebug() {
        const s = this.serial, dbg = this.el.dbg
        if (!s.on) { dbg.hidden = true; return }
        dbg.hidden = false
        const f = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(2))
        let t = 'line: ' + (s.line || '(nothing received)') + '\n'
        s.vals.forEach((x, i) => {
            const role = i === s.ip ? '  <- POSITION' : i === s.iq ? '  <- PRESSURE' : ''
            t += '#' + (i + 1) + '  ' + f(x).padStart(8) + '   seen ' + f(s.seen[i][0]) + ' ... ' + f(s.seen[i][1]) + role + '\n'
        })
        t += '-> position ' + s.pos.toFixed(2) + '   pressure ' + s.q.toFixed(2) + (s.auto ? '   (auto)' : '')
        dbg.textContent = t
    }

    private async readLoop(port: SerialPortLike) {
        const dec = new TextDecoderStream()
        void port.readable.pipeTo(dec.writable as unknown as WritableStream<Uint8Array>).catch(() => {})
        const reader = dec.readable.getReader()
        let buf = ''
        try {
            for (;;) {
                const r = await reader.read()
                if (r.done) break
                buf += r.value
                let i: number
                while ((i = buf.indexOf('\n')) >= 0) { this.parseLine(buf.slice(0, i)); buf = buf.slice(i + 1) }
                if (buf.length > 500) buf = ''
            }
        } catch { /* port closed */ }
        const el = this.el
        this.serial.on = false
        el.inv.disabled = el.selP.disabled = el.selQ.disabled = true
        el.conn.textContent = 'Connect the controller'
        this.status('Controller disconnected (back to the mouse)')
    }

    private async connect() {
        const nav = navigator as Navigator & { serial?: SerialLike }
        if (!nav.serial) { this.status('Web Serial is not available here. Use Chrome or Edge.'); return }
        const s = this.serial, el = this.el
        try {
            const port = await nav.serial.requestPort()
            await port.open({ baudRate: 115200 })
            s.on = true
            s.n = 0
            el.inv.disabled = el.selP.disabled = el.selQ.disabled = false
            el.conn.textContent = 'Controller connected'
            void this.readLoop(port)
            this.status(`Connected. Fixed range: ${s.cfg.top} = top, ${s.cfg.bot} = bottom, pressure ${s.cfg.full} = max.`)
        } catch (e) {
            const err = e as Error
            this.status('Connection failed: ' + (err.name === 'SecurityError' ? 'Web Serial is blocked in this window.' : err.message || String(e)))
        }
    }
}
