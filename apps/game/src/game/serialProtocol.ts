// The arcade ring controller's serial protocol (controller/paf_controller): pure, no DOM, tested in
// tests/serialProtocol.test.ts. One message per line, ending in \r\n, fields joined by "__", each
// field "name:value":
//   type:ready__controller:paf_controller                                   (on boot and on "type:ping")
//   type:alternative__key:sensor__pressure:312__position:66__velocity:-40__acceleration:120
// The firmware sends a sensor line only when a value changed past its thresholds, so a still ring
// sends nothing. The prototype's controllers sent plain lines of numbers: still understood.

/** What the game sends to ask the controller who it is. */
export const PING_LINE = 'type:ping\n'

export type SerialMessage =
    | { kind: 'ready'; controller: string }
    | { kind: 'sensor'; key: string; pressure?: number; position?: number; velocity?: number; acceleration?: number }
    | { kind: 'numbers'; values: number[] } // a prototype controller: plain numbers, channels picked in the bar
    | { kind: 'text'; text: string } // anything else the board prints, e.g. "Sensor init failed"

/**
 * Cuts the incoming text into lines. Chunks can stop in the middle of a line (the USB serial
 * delivers whatever arrived), so the end is kept until its newline comes. A line that never ends
 * (wrong baud rate, noise) is dropped past `maxLine` characters instead of growing forever.
 */
export class LineBuffer {
    private rest = ''
    private maxLine: number
    constructor(maxLine = 256) { this.maxLine = maxLine }

    push(chunk: string): string[] {
        const parts = (this.rest + chunk).split('\n')
        this.rest = parts.pop() ?? ''
        if (this.rest.length > this.maxLine) this.rest = ''
        const lines: string[] = []
        for (const part of parts) {
            const line = part.replace(/\r/g, '').trim()
            if (line && line.length <= this.maxLine) lines.push(line)
        }
        return lines
    }

    clear() { this.rest = '' }
}

const num = (v: string | undefined) => {
    if (v === undefined || v.trim() === '') return undefined
    const n = Number(v)
    return Number.isFinite(n) ? n : undefined
}

/** Reads one line (without its newline). Returns null for an empty or unusable line. */
/**
 * On the Axis arcade cabinet the launcher reads the board and hands axis-api the fields of each
 * `type:alternative__…` line, as strings, without `type` (and without the `controller` it adds):
 * put the line back together so it is read like one from Web Serial.
 */
export function fieldsToLine(data: Record<string, string>): string {
    return ['type:alternative', ...Object.entries(data).map(([k, v]) => `${k}:${v}`)].join('__')
}

export function parseLine(raw: string): SerialMessage | null {
    const line = raw.trim()
    if (!line) return null
    if (line.startsWith('type:')) {
        const f: Record<string, string> = {}
        for (const field of line.split('__')) {
            const i = field.indexOf(':')
            if (i > 0) f[field.slice(0, i)] = field.slice(i + 1)
        }
        if (f.type === 'ready') return { kind: 'ready', controller: f.controller ?? '' }
        if (f.type === 'alternative') {
            const m = {
                kind: 'sensor' as const,
                key: f.key ?? '',
                pressure: num(f.pressure),
                position: num(f.position),
                velocity: num(f.velocity),
                acceleration: num(f.acceleration),
            }
            // A cut or garbled line has no value left: nothing to use.
            if (m.pressure === undefined && m.position === undefined) return null
            return m
        }
        return null // another message type (e.g. our own ping echoed): ignored
    }
    const m = line.match(/-?\d+(?:\.\d+)?/g)
    if (m && m.length >= 2 && m.length <= 12) return { kind: 'numbers', values: m.map(Number) }
    return { kind: 'text', text: line }
}

export interface Calibration {
    positionTop: number // mm read with the hand at the top of the teat
    positionBottom: number // mm read at its tip
    positionMaxValid: number // above this the laser sees nothing (8190): keep the last position
    pressureRest: number // raw pressure at rest (0 on the game's side)
    pressureFull: number // raw pressure of a full squeeze (1 on the game's side)
    reversed: boolean // swap top and bottom
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** False for a reading the laser gives when it sees no target (about 8190) or a broken one. */
export function validPosition(mm: number, c: Calibration) {
    return Number.isFinite(mm) && mm >= 0 && mm <= c.positionMaxValid
}

/** Raw millimetres to the game's 0 (top of the teat) .. 1 (tip). */
export function mapPosition(mm: number, c: Calibration) {
    const pos = clamp01((mm - c.positionTop) / (c.positionBottom - c.positionTop || 1))
    return c.reversed ? 1 - pos : pos
}

/** Raw pressure (0..1023) to the game's 0..1. */
export function mapPressure(raw: number, c: Calibration) {
    return clamp01((raw - c.pressureRest) / (c.pressureFull - c.pressureRest || 1))
}
