import { CONTROLLER_CONFIG } from '../common/gameConfig'
import { LineBuffer, PING_LINE } from '../game/serialProtocol'
import type Cabinet from './Cabinet'

// The link to the arcade ring controller: Web Serial in Chrome or Edge, or a fake controller that
// plays the same protocol, for working without the hardware (dev, bots). It only moves text: lines
// in, the ping out. Reading the lines is Input's job (game/serialProtocol.ts).
//
// Web Serial asks the player to pick the port once, after a click (a browser rule). Chrome then
// remembers it for this site, so the next loads, and a controller plugged back in, reconnect on
// their own.
//
// On the Axis arcade cabinet the launcher holds the port and passes the board's lines on
// (utils/Cabinet.ts): `attachCabinet` takes them, and Web Serial stays unused.

/* Minimal Web Serial typings (the DOM lib does not ship them). */
interface SerialPortLike extends EventTarget {
    open(o: { baudRate: number }): Promise<void>
    close(): Promise<void>
    readable: ReadableStream<Uint8Array> | null
    writable: WritableStream<Uint8Array> | null
}
interface SerialLike extends EventTarget {
    requestPort(): Promise<SerialPortLike>
    getPorts(): Promise<SerialPortLike[]>
}

export type LinkState = 'off' | 'connecting' | 'waiting' | 'ready' | 'fake' | 'cabinet'

export default class SerialLink {
    public state: LinkState = 'off'
    public controller = '' // the name the controller gave in its ready line
    public linesPerSecond = 0

    private port: SerialPortLike | null = null
    private reader: ReadableStreamDefaultReader<string> | null = null
    private loop: Promise<void> = Promise.resolve()
    private lines = new LineBuffer()
    private pingTimer = 0
    private pings = 0
    private fakeTimer = 0
    private lineCount = 0
    private onLine: (line: string) => void
    private onStatus: (text: string) => void
    private onOpen: () => void

    /** `onOpen`: a new connection starts, forget the last one's values. */
    constructor(onLine: (line: string) => void, onStatus: (text: string) => void, onOpen: () => void) {
        this.onLine = onLine
        this.onStatus = onStatus
        this.onOpen = onOpen
        setInterval(() => { this.linesPerSecond = this.lineCount; this.lineCount = 0 }, 1000)
        const serial = SerialLink.serial
        if (!serial) return
        // A controller plugged (back) in that this site may already use: take it, no click needed.
        serial.addEventListener('connect', (e) => {
            if (this.state !== 'off') return
            const port = e.target as SerialPortLike | null
            // The event's target is the port; fall back to the allowed ports if a browser differs.
            if (port && typeof port.open === 'function') void this.open(port)
            else void this.autoConnect()
        })
        serial.addEventListener('disconnect', (e) => {
            if (e.target === this.port) this.onStatus('Controller unplugged (back to the mouse)')
        })
        void this.autoConnect()
    }

    static get serial(): SerialLike | undefined {
        return (navigator as Navigator & { serial?: SerialLike }).serial
    }

    get on() { return this.state !== 'off' }

    /** Opens the port picker: must run from a click or a key press. */
    async connect() {
        const serial = SerialLink.serial
        if (!serial) { this.onStatus('Web Serial is not available here. Use Chrome or Edge.'); return }
        try {
            await this.open(await serial.requestPort())
        } catch (e) {
            const err = e as Error
            if (err.name === 'NotFoundError') { this.onStatus('No port picked.'); return }
            this.onStatus('Connection failed: ' + (err.name === 'SecurityError' ? 'Web Serial is blocked in this window.' : err.message || String(e)))
        }
    }

    /** A port this site was already allowed to use: open it on its own (page load). */
    async autoConnect() {
        const ports = await SerialLink.serial?.getPorts().catch(() => [])
        if (ports && ports.length && this.state === 'off') await this.open(ports[0]).catch(() => { })
    }

    async disconnect() {
        this.stopFake()
        const port = this.port
        this.port = null
        // The read loop must let go of the port's stream before the port can close.
        await this.reader?.cancel().catch(() => { })
        await this.loop
        await port?.close().catch(() => { })
        this.setOff('Controller disconnected (back to the mouse)')
    }

    private async open(port: SerialPortLike | null) {
        if (!port) return
        if (this.on) await this.disconnect()
        this.state = 'connecting'
        this.onStatus('Opening the port...')
        try {
            await port.open({ baudRate: CONTROLLER_CONFIG.baudRate })
        } catch (e) {
            this.state = 'off'
            // Usually another program holds it: only one may open a serial port at a time.
            this.onStatus('Could not open the port (is the Arduino serial monitor still open?): ' + ((e as Error).message || e))
            return
        }
        this.port = port
        this.controller = ''
        this.lines.clear()
        this.state = 'waiting'
        this.onOpen()
        this.onStatus('Connected, waiting for the controller...')
        this.loop = this.readLoop(port)
        // A UNO R4 does not restart when the port opens, so its boot "ready" line is already gone:
        // ask again until it answers.
        this.pings = 0
        this.ping()
    }

    private ping() {
        clearTimeout(this.pingTimer)
        if (this.state !== 'waiting' || !this.port) return
        if (this.pings >= CONTROLLER_CONFIG.pingTries) {
            this.onStatus('Connected, but no "ready" answer: values are still read if they come.')
            return
        }
        this.pings++
        void this.write(PING_LINE)
        this.pingTimer = window.setTimeout(() => this.ping(), CONTROLLER_CONFIG.pingInterval * 1000)
    }

    private async write(text: string) {
        const writable = this.port?.writable
        if (!writable || writable.locked) return
        const writer = writable.getWriter()
        try { await writer.write(new TextEncoder().encode(text)) } catch { /* port closing */ } finally { writer.releaseLock() }
    }

    /** The cabinet's launcher relays the controller: it opened the port and did the handshake. */
    attachCabinet(cabinet: Cabinet) {
        const start = (name: string) => {
            if (this.state === 'cabinet') return
            if (this.port) void this.disconnect()
            this.stopFake()
            this.state = 'cabinet'
            this.controller = name
            this.lines.clear()
            this.onOpen()
            this.onStatus(`Controller "${name}" ready (cabinet)`)
        }
        cabinet.on('controller', (connected: boolean, name: string) => {
            if (connected) start(name)
            else if (this.state === 'cabinet') this.setOff(`Cabinet: controller "${name}" unplugged. Plug it back in: it reconnects on its own.`)
        })
        cabinet.on('line', (line: string) => {
            // A line without a "connected" first (a launcher that missed it) still means it is there.
            if (this.state !== 'cabinet') start(CONTROLLER_CONFIG.cabinetName)
            this.lineCount++
            this.onLine(line)
        })
        // Shown in the controller bar (#debug in the URL): what the cabinet is waiting for.
        const waiting = () => {
            if (this.state === 'off') this.onStatus(`Cabinet: waiting for the controller "${CONTROLLER_CONFIG.cabinetName}" (the launcher pings every USB board plugged in)`)
        }
        cabinet.on('machine', waiting)
        if (cabinet.machine) waiting()
        cabinet.on('other', (name: string) => {
            if (this.state === 'off') this.onStatus(`Cabinet: a board "${name}" is connected, but the game waits for "${CONTROLLER_CONFIG.cabinetName}" (CONTROLLER_CONFIG.cabinetName)`)
        })
        if (cabinet.controller) start(cabinet.controller)
    }

    /** Called by Input when the controller said who it is. */
    ready(name: string) {
        this.controller = name
        if (this.state === 'fake' || this.state === 'cabinet') return
        this.state = 'ready'
        clearTimeout(this.pingTimer)
        this.onStatus(`Controller "${name}" ready`)
    }

    private async readLoop(port: SerialPortLike) {
        // Recovers from read errors (a framing error on a noisy cable) as long as the port is there.
        while (port === this.port && port.readable) {
            const dec = new TextDecoderStream()
            const piped = port.readable.pipeTo(dec.writable as unknown as WritableStream<Uint8Array>).catch(() => { })
            this.reader = dec.readable.getReader()
            try {
                for (;;) {
                    const r = await this.reader.read()
                    if (r.done) break
                    this.feed(r.value)
                }
            } catch { /* read error or port lost */ }
            this.reader.releaseLock()
            await piped
        }
        if (port === this.port) {
            this.port = null
            await port.close().catch(() => { })
            this.setOff('Controller disconnected (back to the mouse). Plug it back in: it reconnects on its own.')
        }
    }

    /** Text as it came from the cable, in any chunks. Public so a bot can play the protocol (dev). */
    feed(text: string) {
        for (const line of this.lines.push(text)) {
            this.lineCount++
            this.onLine(line)
        }
    }

    private setOff(status: string) {
        clearTimeout(this.pingTimer)
        this.state = 'off'
        this.controller = ''
        this.onStatus(status)
    }

    // ---------- fake controller (no hardware) ----------

    /**
     * Plays the firmware's protocol without a board: the ring goes up and down the tube and
     * squeezes on the way down, sent like the firmware does (only past its thresholds, in random
     * chunks that cut lines), so everything after the cable is tested for real.
     */
    startFake() {
        if (this.port) void this.disconnect()
        this.stopFake()
        this.state = 'fake'
        this.lines.clear()
        this.onOpen()
        this.onStatus('Fake controller (no hardware)')
        const F = CONTROLLER_CONFIG
        const t0 = performance.now()
        let sent = { p: -999, pos: -999 }
        let pending = 'type:ready__controller:fake_controller\r\n'
        this.fakeTimer = window.setInterval(() => {
            const t = (performance.now() - t0) / 1000
            const phase = (t / F.fakePeriod) % 1
            // top to bottom (squeezed) then back up (open), as a milking gesture
            const down = phase < 0.5
            const u = down ? phase * 2 : 2 - phase * 2
            const pos = Math.round(F.positionTop + (F.positionBottom - F.positionTop) * (0.5 - 0.5 * Math.cos(Math.PI * u)))
            const p = down ? Math.round(F.pressureFull * 0.9) : Math.round(Math.random() * 3)
            if (Math.abs(p - sent.p) >= 10 || Math.abs(pos - sent.pos) >= 5) {
                sent = { p, pos }
                pending += `type:alternative__key:sensor__pressure:${p}__position:${pos}__velocity:0__acceleration:0\r\n`
            }
            // deliver a random part, as the USB serial does
            const n = Math.ceil(Math.random() * pending.length)
            this.feed(pending.slice(0, n))
            pending = pending.slice(n)
        }, 20)
    }

    stopFake() {
        if (!this.fakeTimer) return
        clearInterval(this.fakeTimer)
        this.fakeTimer = 0
        this.setOff('Fake controller stopped (back to the mouse)')
    }
}
