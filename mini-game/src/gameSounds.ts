// The game's other sounds (Émilien, 2026-12-16): score pop, miss, stress, heartbeat, defeat, game
// start, combo milestone, slide release and the ambience. Claude's synth interpretations, 2 to 4
// variants each, picked in the debug panel until he chooses. No pitch glides upwards (he had the
// milk jet's rising hum removed): sounds fall or hold their pitch; only the score pop's combo step
// and the start jingle's notes go up, on purpose.
// Pure: rendered once into sample arrays, no Web Audio here, so it can run in tests and in Node
// (the WAV previews).

import { SR } from './metalSound'

/** One-shot sounds and their variants (the first is the default). */
export const FX_VARIANTS = {
    pop: ['bubble', 'wood', 'cork', 'pluck'], // a +N lands in the score
    miss: ['thud', 'knock', 'flop', 'clunk'], // a zone missed or failed
    heart: ['soft', 'deep'], // one heartbeat, past the stress threshold
    lose: ['moo', 'splat', 'deflate'], // the cow is too stressed
    start: ['jingle', 'boing', 'cowbell'], // a game starts
    milestone: ['bell', 'cowbell', 'chime'], // every few combos
    clap: ['snap', 'clap', 'tap'], // a slide is let go at its end
} as const
export type FxName = keyof typeof FX_VARIANTS
export const FX_NAMES = Object.keys(FX_VARIANTS) as FxName[]

/** Looping sounds and their variants. */
export const LOOP_VARIANTS = {
    stress: ['breath', 'moo', 'breath + moo'], // its volume follows the stress
    ambience: ['farm', 'wind', 'cowbells'], // very quiet, always on
} as const
export type LoopName = keyof typeof LOOP_VARIANTS
export const LOOP_NAMES = Object.keys(LOOP_VARIANTS) as LoopName[]
/** Loop lengths (s): the stress loop is one breath, the ambience long enough not to be noticed. */
export const LOOP_LENGTH: Record<LoopName, number> = { stress: 4, ambience: 16 }

// ---- small DSP helpers ----

function makeRng(seed: number) {
    let a = (seed * 2654435761) >>> 0
    return () => {
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
type Rng = () => number
const len = (s: number) => Math.round(s * SR)
const time = (i: number) => i / SR
/** Fast attack `a`, exponential fall `d` (s); 0 before the start. */
const env = (t: number, a: number, d: number) => (t < 0 ? 0 : Math.min(1, t / a) * Math.exp(-t / d))
const noise = (n: number, rnd: Rng) => Float64Array.from({ length: n }, () => rnd() * 2 - 1)

/** State-variable filter, cutoff fixed or changing per sample. */
function svf(x: Float64Array, cutoff: number | ((i: number) => number), q: number, mode: 'lp' | 'bp' | 'hp'): Float64Array {
    const y = new Float64Array(x.length)
    let low = 0, band = 0
    for (let i = 0; i < x.length; i++) {
        const fc = typeof cutoff === 'number' ? cutoff : cutoff(i)
        const f = 2 * Math.sin((Math.PI * Math.min(fc, SR * 0.2)) / SR)
        low += f * band
        const high = x[i] - low - band / q
        band += f * high
        y[i] = mode === 'lp' ? low : mode === 'bp' ? band : high
    }
    return y
}

/** An oscillator whose frequency may change per sample (phase accumulated, so no clicks). */
function osc(n: number, freq: number | ((t: number) => number), wave: 'sin' | 'saw' | 'buzz' = 'sin'): Float64Array {
    const y = new Float64Array(n)
    let ph = 0
    for (let i = 0; i < n; i++) {
        ph += (typeof freq === 'number' ? freq : freq(time(i))) / SR
        ph -= Math.floor(ph)
        y[i] = wave === 'sin' ? Math.sin(2 * Math.PI * ph) : wave === 'saw' ? 2 * ph - 1 : Math.tanh(3 * Math.sin(2 * Math.PI * ph))
    }
    return y
}

const mix = (n: number, ...parts: [Float64Array, (t: number) => number][]) =>
    Float64Array.from({ length: n }, (_, i) => parts.reduce((s, [x, g]) => s + x[i] * g(time(i)), 0))

/** Peak at `peak`, last 5 ms faded out so the end does not click. */
function finish(x: Float64Array, peak = 0.8): Float32Array {
    let m = 1e-9
    for (const v of x) m = Math.max(m, Math.abs(v))
    const fade = len(0.005), n = x.length
    return Float32Array.from(x, (v, i) => (peak * v * Math.min(1, (n - 1 - i) / fade)) / m)
}

/** A struck, damped partial set (bells, marimba, cowbell): `[ratio, gain, decay s]` each. */
function struck(n: number, f0: number, partials: [number, number, number][], at = 0, attack = 0.002): Float64Array {
    const y = new Float64Array(n)
    for (const [r, g, d] of partials) {
        const w = (2 * Math.PI * f0 * r) / SR
        for (let i = Math.max(0, len(at)); i < n; i++) y[i] += g * Math.sin(w * (i - len(at))) * env(time(i) - at, attack, d)
    }
    return y
}

const cowbellHit = (n: number, at: number, decay: number, rnd: Rng) => {
    // Two detuned square-ish tones through a band-pass: the classic cowbell, softened.
    const a = osc(n, 587 * (1 + (rnd() - 0.5) * 0.01), 'buzz'), b = osc(n, 845 * (1 + (rnd() - 0.5) * 0.01), 'buzz')
    const body = svf(Float64Array.from(a, (v, i) => v + b[i]), 800, 2.5, 'bp')
    return body.map((v, i) => v * env(time(i) - at, 0.001, decay))
}

// ---- one-shots ----

/** Renders one one-shot variant; `seed` picks its noise. Peaks at 0.8. */
export function renderFx(name: FxName, variant: string, seed = 1): Float32Array {
    const rnd = makeRng(seed)
    const R = FX_RENDER[name][variant]
    if (!R) throw new Error(`no ${name} sound "${variant}"`)
    return finish(R(rnd))
}

const FX_RENDER: Record<FxName, Record<string, (rnd: Rng) => Float64Array>> = {
    pop: {
        // A water drop's "plip": a sine falling fast from 900 to 520 Hz, 30 ms.
        bubble: () => { const n = len(0.12); return mix(n, [osc(n, (t) => 520 + 380 * Math.exp(-t / 0.012)), (t) => env(t, 0.001, 0.03)]) },
        // A marimba-like wooden note.
        wood: () => struck(len(0.3), 520, [[1, 1, 0.09], [3.9, 0.35, 0.02]], 0, 0.001),
        // A cork: a tiny noise click over a short 400 Hz tone.
        cork: (rnd) => { const n = len(0.12); return mix(n, [svf(noise(n, rnd), 1800, 3, 'bp'), (t) => 0.6 * env(t, 0.0005, 0.004)], [osc(n, 400), (t) => env(t, 0.001, 0.045)]) },
        // A plucked string (Karplus-Strong), 660 Hz.
        pluck: (rnd) => {
            const n = len(0.3), p = Math.round(SR / 660), y = new Float64Array(n)
            for (let i = 0; i < n; i++) y[i] = i < p ? rnd() * 2 - 1 : 0.498 * (y[i - p] + y[i - p - 1 < 0 ? 0 : i - p - 1])
            return svf(y, 1500, 0.7, 'lp')
        },
    },
    miss: {
        // A dull low thud: 120 Hz falling to 70, with a puff of low noise.
        thud: (rnd) => { const n = len(0.2); return mix(n, [osc(n, (t) => 70 + 50 * Math.exp(-t / 0.03)), (t) => env(t, 0.002, 0.06)], [svf(noise(n, rnd), 300, 0.7, 'lp'), (t) => 0.8 * env(t, 0.001, 0.03)]) },
        // A knock on wood.
        knock: (rnd) => { const n = len(0.15); return mix(n, [svf(noise(n, rnd), 320, 5, 'bp'), (t) => env(t, 0.0005, 0.035)], [osc(n, 170), (t) => 0.4 * env(t, 0.001, 0.05)]) },
        // A soft rubber flop: muffled noise with a slow attack.
        flop: (rnd) => { const n = len(0.22); return mix(n, [svf(noise(n, rnd), 500, 0.8, 'lp'), (t) => env(t, 0.01, 0.07)], [osc(n, 90), (t) => 0.3 * env(t, 0.005, 0.06)]) },
        // A short dull clunk: two damped low partials.
        clunk: (rnd) => { const n = len(0.18); return mix(n, [struck(n, 210, [[1, 1, 0.05], [1.6, 0.6, 0.03]]), () => 1], [svf(noise(n, rnd), 900, 2, 'bp'), (t) => 0.4 * env(t, 0.0005, 0.006)]) },
    },
    heart: {
        // Lub-dub: two low thumps, 160 ms apart.
        soft: (rnd) => {
            const n = len(0.45), b = (at: number, f: number, g: number) => [osc(n, f), (t: number) => g * env(t - at, 0.004, 0.05)] as [Float64Array, (t: number) => number]
            return mix(n, b(0, 58, 1), b(0.16, 50, 0.7), [svf(noise(n, rnd), 120, 0.7, 'lp'), (t) => 0.5 * (env(t, 0.004, 0.04) + 0.7 * env(t - 0.16, 0.004, 0.04))])
        },
        // Deeper and longer, more felt than heard.
        deep: (rnd) => {
            const n = len(0.55), b = (at: number, f: number, g: number) => [osc(n, f), (t: number) => g * env(t - at, 0.006, 0.08)] as [Float64Array, (t: number) => number]
            return mix(n, b(0, 44, 1), b(0.2, 40, 0.75), [svf(noise(n, rnd), 100, 0.7, 'lp'), (t) => 0.8 * (env(t, 0.006, 0.06) + 0.7 * env(t - 0.2, 0.006, 0.06))])
        },
    },
    lose: {
        // A low falling moo: 150 Hz down to 95, the "mouth" (a low-pass) opening then closing.
        moo: () => {
            const n = len(1.6), d = 1.4
            const voice = osc(n, (t) => 150 - 55 * Math.min(1, t / d) + 3 * Math.sin(2 * Math.PI * 5 * t), 'saw')
            const shaped = svf(voice, (i) => 250 + 900 * Math.sin(Math.PI * Math.min(1, time(i) / d)), 0.9, 'lp')
            return shaped.map((v, i) => v * Math.min(1, time(i) / 0.15) * Math.min(1, Math.max(0, (d + 0.15 - time(i)) / 0.3)))
        },
        // A wet latex splat: a burst of noise closing fast, a thump, then a few drops.
        splat: (rnd) => {
            const n = len(0.8)
            const burst = svf(noise(n, rnd), (i) => 2200 * Math.exp(-time(i) / 0.08) + 300, 0.8, 'lp')
            const x = mix(n, [burst, (t) => env(t, 0.001, 0.12)], [osc(n, (t) => 45 + 35 * Math.exp(-t / 0.04)), (t) => env(t, 0.002, 0.09)])
            const drops = svf(noise(n, rnd), 1400, 6, 'bp')
            for (let k = 0; k < 5; k++) {
                const at = 0.12 + rnd() * 0.45, g = 0.15 + rnd() * 0.2
                for (let i = len(at); i < Math.min(n, len(at + 0.04)); i++) x[i] += g * drops[i] * env(time(i) - at, 0.0005, 0.008)
            }
            return x
        },
        // A rubber balloon going down: a buzz falling from 330 to 70 Hz, fluttering.
        deflate: (rnd) => {
            const n = len(1.0), flutter = Float64Array.from({ length: 100 }, () => 0.6 + 0.4 * rnd())
            const buzz = svf(osc(n, (t) => 260 * Math.exp(-t / 0.4) + 70, 'buzz'), 1500, 0.7, 'lp')
            return buzz.map((v, i) => v * flutter[Math.min(99, Math.floor(time(i) * 100))] * Math.min(1, time(i) / 0.02) * Math.max(0, 1 - time(i) / 0.95))
        },
    },
    start: {
        // Three marimba notes, C E G (the only rising pitch, a melody on purpose).
        jingle: () => {
            const n = len(0.8), y = new Float64Array(n)
            ;[523.25, 659.25, 783.99].forEach((f, k) => struck(n, f, [[1, 1, 0.2], [3.9, 0.25, 0.03]], k * 0.11, 0.001).forEach((v, i) => (y[i] += v)))
            return y
        },
        // A latex boing: a wobble around 180 Hz that settles, no upward glide.
        boing: () => {
            const n = len(0.9)
            const f = (t: number) => 180 * (1 + 0.22 * Math.exp(-t / 0.25) * Math.sin(2 * Math.PI * 11 * t)) - 20 * Math.min(1, t / 0.9)
            return mix(n, [osc(n, f), (t) => env(t, 0.003, 0.35)], [osc(n, (t) => 2 * f(t)), (t) => 0.3 * env(t, 0.003, 0.15)])
        },
        // Two soft cowbell hits.
        cowbell: (rnd) => {
            const n = len(0.8), a = cowbellHit(n, 0, 0.18, rnd), b = cowbellHit(n, 0.18, 0.25, rnd)
            return svf(Float64Array.from(a, (v, i) => v + b[i]), 2500, 0.7, 'lp')
        },
    },
    milestone: {
        // A soft bell: inharmonic partials, long decay.
        bell: () => struck(len(1.5), 880, [[1, 1, 1.0], [2, 0.5, 0.7], [2.76, 0.3, 0.45], [5.4, 0.12, 0.2]], 0, 0.003),
        // One cowbell hit, muffled.
        cowbell: (rnd) => { const n = len(0.9); return svf(cowbellHit(n, 0, 0.4, rnd), 2000, 0.7, 'lp') },
        // A gentle two-note chime (a fifth, both at once).
        chime: () => struck(len(1.4), 1318.5, [[1, 1, 0.8], [1.5, 0.6, 0.6]], 0, 0.006),
    },
    clap: {
        // A latex snap: a tiny bright click over a short low tone.
        snap: (rnd) => { const n = len(0.1); return mix(n, [svf(noise(n, rnd), 2500, 3, 'bp'), (t) => env(t, 0.0005, 0.008)], [osc(n, 300), (t) => 0.5 * env(t, 0.001, 0.025)]) },
        // A light hand clap: three bursts of noise a few ms apart, then a short tail.
        clap: (rnd) => {
            const n = len(0.15), b = svf(noise(n, rnd), 1200, 1.5, 'bp')
            return b.map((v, i) => v * ([0, 0.008, 0.017].reduce((s, at) => s + env(time(i) - at, 0.0005, 0.004), 0) + 0.5 * env(time(i) - 0.02, 0.001, 0.05)))
        },
        // A soft finger tap.
        tap: (rnd) => { const n = len(0.08); return mix(n, [svf(noise(n, rnd), 1200, 0.7, 'lp'), (t) => env(t, 0.001, 0.015)], [osc(n, 220), (t) => 0.3 * env(t, 0.001, 0.02)]) },
    },
}

// ---- loops ----

/** Renders a loop variant: `LOOP_LENGTH` seconds that run seamlessly into themselves. Peaks at 0.8. */
export function renderLoop(name: LoopName, variant: string, seed = 1): Float32Array {
    const R = LOOP_RENDER[name][variant]
    if (!R) throw new Error(`no ${name} loop "${variant}"`)
    const L = len(LOOP_LENGTH[name]), xf = len(1)
    // Rendered one second longer; that second is crossfaded into the start (equal power).
    const x = R(L + xf, makeRng(seed))
    const y = x.slice(0, L)
    for (let i = 0; i < xf; i++) {
        const w = i / xf
        y[i] = x[i] * Math.sqrt(w) + x[L + i] * Math.sqrt(1 - w)
    }
    let m = 1e-9
    for (const v of y) m = Math.max(m, Math.abs(v))
    return Float32Array.from(y, (v) => (0.8 * v) / m)
}

/** One breath, 4 s: in (higher, quieter), out (lower, stronger), then a pause. */
function breath(n: number, rnd: Rng): Float64Array {
    const hump = (t: number, a: number, b: number) => (t > a && t < b ? Math.sin((Math.PI * (t - a)) / (b - a)) ** 2 : 0)
    const tt = (i: number) => time(i) % 4
    const air = svf(noise(n, rnd), (i) => (tt(i) < 1.6 ? 900 : 480), 0.8, 'bp')
    return air.map((v, i) => v * (0.55 * hump(tt(i), 0.1, 1.5) + hump(tt(i), 1.7, 3.6)))
}
/** A low groan from 0.2 to 2.2 s of every 4, falling a little. */
function groan(n: number): Float64Array {
    const u = (i: number) => Math.min(1, Math.max(0, ((time(i) % 4) - 0.2) / 2))
    const voice = osc(n, (t) => 85 - 12 * Math.min(1, Math.max(0, ((t % 4) - 0.2) / 2)), 'saw')
    return svf(voice, (i) => 200 + 350 * Math.sin(Math.PI * u(i)), 0.8, 'lp').map((v, i) => v * Math.sin(Math.PI * u(i)) ** 0.7)
}
/** Wind: low-passed noise whose colour and level drift, periodic over the 16 s loop. */
function wind(n: number, rnd: Rng): Float64Array {
    const P = LOOP_LENGTH.ambience
    const air = svf(noise(n, rnd), (i) => 380 + 220 * Math.sin((2 * Math.PI * 2 * time(i)) / P), 0.6, 'lp')
    return air.map((v, i) => v * (0.65 + 0.35 * Math.sin((2 * Math.PI * 3 * time(i)) / P + 1)))
}

const LOOP_RENDER: Record<LoopName, Record<string, (n: number, rnd: Rng) => Float64Array>> = {
    stress: {
        breath: (n, rnd) => breath(n, rnd),
        moo: (n) => groan(n),
        'breath + moo': (n, rnd) => { const a = breath(n, rnd), b = groan(n); return a.map((v, i) => v + 0.6 * b[i]) },
    },
    ambience: {
        // Wind, a few far birds (falling tweets) and one far moo.
        farm: (n, rnd) => {
            const y = wind(n, rnd).map((v) => 0.5 * v)
            for (let k = 0; k < 6; k++) {
                const at = 0.5 + rnd() * 14, f0 = 2600 + rnd() * 900
                for (let j = 0; j < 2 + Math.floor(rnd() * 2); j++) {
                    const s = at + j * 0.09, tw = osc(len(0.06), (t) => f0 * (1 - 0.25 * t / 0.06))
                    tw.forEach((v, i) => { if (len(s) + i < n) y[len(s) + i] += 0.06 * v * Math.sin((Math.PI * i) / tw.length) })
                }
            }
            const moo = svf(osc(len(1.2), (t) => 120 - 30 * t / 1.2, 'saw'), 400, 0.7, 'lp')
            moo.forEach((v, i) => { y[len(9) + i] += 0.12 * v * Math.sin((Math.PI * i) / moo.length) })
            return y
        },
        wind: (n, rnd) => wind(n, rnd),
        // Wind and far cowbells now and then.
        cowbells: (n, rnd) => {
            const y = wind(n, rnd).map((v) => 0.5 * v)
            for (let k = 0; k < 5; k++) {
                const at = 0.5 + rnd() * 14, g = 0.06 + rnd() * 0.08
                const hit = svf(cowbellHit(len(0.6), 0, 0.3, rnd), 1500, 0.7, 'lp')
                hit.forEach((v, i) => { if (len(at) + i < n) y[len(at) + i] += g * v })
            }
            return y
        },
    },
}

// ---- rules for when and how they play ----

/** The score pop's scale (semitones), one step per combo: small and capped (Émilien). */
export const COMBO_SCALE = [0, 2, 4, 5, 7, 9, 11, 12]

/** How many semitones a +N's pop goes up at this combo (1 = first hit), capped at `maxSteps` steps. */
export function comboSemitones(combo: number, maxSteps: number): number {
    const k = Math.max(0, Math.min(combo - 1, Math.round(maxSteps), COMBO_SCALE.length - 1))
    return COMBO_SCALE[k]
}

/** Whether this combo rings the milestone bell (every `every` combos; 0 = never). */
export const isMilestone = (combo: number, every: number) => every > 0 && combo > 0 && combo % Math.round(every) === 0

/**
 * Seconds between two heartbeats: none at or below `from` stress, then from `slow` down to `fast`
 * as stress reaches `limit`.
 */
export function heartInterval(stress: number, from: number, limit: number, slow: number, fast: number): number {
    if (stress <= from) return Infinity
    const k = Math.min(1, (stress - from) / Math.max(1e-6, limit - from))
    return slow + (fast - slow) * k
}

/** Mono samples (-1..1) as a 16-bit WAV file, for the previews. */
export function wavBytes(x: Float32Array, rate = SR): Uint8Array {
    const b = new DataView(new ArrayBuffer(44 + x.length * 2))
    const s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)))
    s(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVE'); s(12, 'fmt ')
    b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true)
    b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, x.length * 2, true)
    x.forEach((v, i) => b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true))
    return new Uint8Array(b.buffer)
}
