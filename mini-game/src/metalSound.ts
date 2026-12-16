// Émilien's metal pipe sounds, and a latex set to compare ("Atelier tuyaux" artifact, 2026-12-16), ported as is: a small modal
// synth (six partials of a struck or rubbed metal tube) that renders each sound into a buffer once,
// on the first press. No audio files. The parameters are the artifact's defaults; his own tweaks
// stay in his browser until he copies them ("Copier les réglages") into METAL_SOUNDS below.
// Pure: no Web Audio here, so it can run in tests.

export const SR = 44100

type Params = Record<string, number | string>

const EASE: Record<string, (t: number) => number> = {
    lin: (t) => t,
    in: (t) => t * t * t,
    out: (t) => 1 - (1 - t) ** 3,
    inout: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
    expo: (t) => (t ? 2 ** (10 * t - 10) : 0),
    back: (t) => t * t * (2.7 * t - 1.7),
}

const STEEL_RATIOS = [1, 2.756, 5.404, 8.933, 13.34, 18.64]
const STEEL_GAINS = [1, 0.9, 0.7, 0.55, 0.4, 0.25]
const BASE: Params = { metal: 'acier', cin: 'out', cout: 'inout', p0: 0, p1: 0, csweep: 'inout', lp: 20000, hp: 20, drive: 0, echo: 0, echoT: 12, resp: 30 }
STEEL_RATIOS.forEach((r, i) => { BASE['r' + i] = r; BASE['g' + i] = STEEL_GAINS[i] })

/** The artifact's sounds and their default settings. `loop` sounds are rendered seamless. */
export const METAL_SOUNDS: Record<'click' | 'swoosh' | 'slide' | 'hold', { loop: boolean; p: Params }> = {
    click: { loop: false, p: { ...BASE, att: 0.002, rel: 0.1, vol: 0.8, f0: 420, decay: 1.1, bright: 0.7, beat: 0.004, dur: 1.2, hit: 2 } },
    swoosh: { loop: false, p: { ...BASE, vol: 0.7, f0: 520, decay: 0.5, bright: 0.7, beat: 0.004, dur: 0.8, ring: 0.3, hiss: 0.25, peak: 0.5, sharp: 2.5, att: 0.01, rel: 0.08 } },
    slide: { loop: true, p: { ...BASE, att: 0.08, rel: 0.15, vol: 0.6, f0: 365, decay: 0.35, bright: 0.7, beat: 0.004, dur: 2, grain: 60, hiss: 0.3, ticks: 120, tone: 2700, q: 0.35, rough: 2, force: 12, moves: 0, depth: 0.6 } },
    hold: { loop: true, p: { ...BASE, att: 0.08, rel: 0.15, vol: 0.6, f0: 540, decay: 0.6, bright: 0.8, beat: 0.004, dur: 2, rate: 70, jit: 18, hiss: 0.004 } },
}

/** A sound: which of the artifact's four recipes, whether it loops, and its settings. */
export interface SoundDef { algo: keyof typeof METAL_SOUNDS; loop: boolean; p: Params }

// Latex set (Émilien asked 2026-12-16 for latex sounds to compare with the pipes; he has no latex
// preset, so these are Claude's interpretation, to replace with his settings): the same recipes,
// tuned so they sound like rubber, not metal: few, dull, very damped partials (a stretched membrane's
// ratios), a soft hit, a fast pitch drop for the elastic snap; the slide is a stick-slip squeak
// (the "hold" recipe: an irregular train of tiny catches), muffled by a low-pass.
const MEMBRANE_RATIOS = [1, 1.59, 2.14, 2.3, 2.65, 2.92]
const LATEX_GAINS = [1, 0.5, 0.25, 0.15, 0.08, 0.04]
const LATEX_BASE: Params = { ...BASE, metal: 'latex' }
MEMBRANE_RATIOS.forEach((r, i) => { LATEX_BASE['r' + i] = r; LATEX_BASE['g' + i] = LATEX_GAINS[i] })

export const LATEX_SOUNDS: Record<'click' | 'slide', SoundDef> = {
    // A dull elastic snap: soft 5 ms hit, short ring, pitch falling 7 semitones fast, a touch of drive for the "pop".
    click: { algo: 'click', loop: false, p: { ...LATEX_BASE, att: 0.001, rel: 0.08, vol: 0.8, f0: 190, decay: 0.07, bright: 0.35, beat: 0.02, dur: 0.35, hit: 5, p0: 5, p1: -7, csweep: 'out', lp: 3500, hp: 60, drive: 0.35 } },
    // A rubber squeak: stick-slip catches about 220 per second, quite irregular, muffled.
    slide: { algo: 'hold', loop: true, p: { ...LATEX_BASE, att: 0.08, rel: 0.15, vol: 0.6, f0: 620, decay: 0.05, bright: 0.5, beat: 0.01, dur: 2, rate: 220, jit: 70, hiss: 0.02, lp: 4500, hp: 150 } },
}

/** The sets the debug panel switches between: Émilien's metal pipes, or Claude's latex. */
export const SOUND_SETS = {
    pipes: { click: { algo: 'click', ...METAL_SOUNDS.click }, slide: { algo: 'slide', ...METAL_SOUNDS.slide } },
    latex: LATEX_SOUNDS,
} satisfies Record<string, Record<'click' | 'slide', SoundDef>>
export type SoundSet = keyof typeof SOUND_SETS

/** Renders one of the artifact's metal sounds with its default settings. */
export const renderMetal = (key: keyof typeof METAL_SOUNDS, seed: number) => renderSound({ algo: key, ...METAL_SOUNDS[key] }, seed)

/** Renders one sound (the artifact's `render`): `seed` picks the variation. */
export function renderSound(def: SoundDef, seed: number): Float32Array {
    const { algo: key, loop, p: q } = def
    const p = q as Record<string, number> & Params
    const num = (k: string) => Number(p[k])
    let a = (seed * 2654435761) >>> 0
    const rnd = () => {
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const N = Math.round(num('dur') * SR), XF = loop ? Math.round(Math.min(0.25, num('dur') / 2) * SR) : 0, n = N + XF
    const arr = (f: (i: number) => number) => Float64Array.from({ length: n }, (_, i) => f(i))
    const noise = () => arr(() => rnd() * 2 - 1)
    const wob = (rate: number, lo: number, hi: number) => {
        let prev = lo + rnd() * (hi - lo), next = prev, k = 0
        const step = SR / rate
        return arr((i) => {
            while (i >= (k + 1) * step) { k++; prev = next; next = lo + rnd() * (hi - lo) }
            return prev + (next - prev) * (i / step - k)
        })
    }
    const biq = (x: Float64Array, type: 'bp' | 'lp' | 'hp', f: number, qq: number) => {
        const w = (2 * Math.PI * Math.min(f, SR * 0.45)) / SR, al = Math.sin(w) / (2 * qq), c = Math.cos(w)
        let b0: number, b1: number, b2: number
        if (type === 'bp') { b0 = al; b1 = 0; b2 = -al } else if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0 } else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0 }
        const a0 = 1 + al, a1 = -2 * c, a2 = 1 - al
        let x1 = 0, x2 = 0, y1 = 0, y2 = 0
        return x.map((v) => { const y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; return y })
    }
    const modes = (exc: Float64Array, f0: number, decay: number) => {
        const out = new Float64Array(n)
        for (let k = 0; k < 6; k++) {
            const r = num('r' + k), g = num('g' + k) * Math.pow(num('bright') / 0.7, k * 0.6)
            for (const det of [1, 1 + num('beat')]) {
                const f = f0 * r * det
                if (f > SR * 0.45) continue
                const rad = Math.exp(-6.9 / ((SR * decay) / (1 + 0.35 * k))), w = (2 * Math.PI * f) / SR, c1 = 2 * rad * Math.cos(w), c2 = rad * rad, s = Math.sin(w) * g
                let y1 = 0, y2 = 0
                for (let i = 0; i < n; i++) { const y = s * exc[i] + c1 * y1 - c2 * y2; y2 = y1; y1 = y; out[i] += y }
            }
        }
        return out
    }
    const peak = (x: Float64Array) => { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); return m }
    const norm = (x: Float64Array) => { const m = peak(x); return x.map((v) => v / m) }
    const mix = (x: Float64Array, y: Float64Array, g: number) => x.map((v, i) => v + y[i] * g)

    let x = new Float64Array(n)
    if (key === 'click') {
        const L = Math.max(4, Math.round((num('hit') * SR) / 1000))
        x = modes(arr((i) => (i < L ? (rnd() * 2 - 1) * Math.sin((Math.PI * i) / L) : 0)), num('f0'), num('decay'))
    }
    if (key === 'swoosh') {
        const env = arr((i) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(i / (n - 1), Math.log(0.5) / Math.log(num('peak'))))), num('sharp'))), w = noise()
        let air = new Float64Array(n)
        for (const [m, g] of [[1, 1], [2, 0.8], [3, 0.6], [5, 0.45]]) air = mix(air, biq(w, 'bp', num('f0') * m, 17), g * (m === 1 ? 1 : num('bright')))
        air = mix(norm(air), norm(biq(w, 'hp', 3000, 0.7)), num('hiss')).map((v, i) => v * env[i])
        x = mix(norm(air), norm(modes(w.map((v, i) => v * env[i] ** 3), num('f0') * 1.17, num('decay'))), num('ring'))
    }
    if (key === 'slide') {
        const g = wob(num('grain'), 0.1, 1)
        const exc = biq(noise(), 'bp', num('tone'), num('q')).map((v, i) => {
            const mv = num('moves') ? 1 - num('depth') * (1 - Math.abs(Math.sin((Math.PI * num('moves') * i) / N))) : 1
            return (v * g[i] ** num('rough') + (rnd() < num('ticks') / SR ? (rnd() * 2 - 1) * num('force') : 0)) * mv
        })
        x = mix(norm(modes(exc, num('f0'), num('decay'))), norm(biq(exc, 'hp', 3000, 0.7)), num('hiss'))
    }
    if (key === 'hold') {
        const j = wob(6, -num('jit'), num('jit')), am = wob(30, 0.3, 1), w = noise()
        let ph = 0, last = 0
        const exc = arr((i) => { ph += Math.max(1, num('rate') + j[i]) / SR; const c = Math.floor(ph), v = (c - last) * am[i]; last = c; return v + w[i] * num('hiss') })
        x = modes(exc, num('f0'), num('decay'))
    }
    if (XF) {
        const y = x.slice(0, N)
        for (let i = 0; i < XF; i++) { const w = i / XF; y[i] = x[i] * Math.sqrt(w) + x[N + i] * Math.sqrt(1 - w) }
        x = y
    } else if (num('p0') || num('p1')) {
        const src = x
        let pos = 0
        x = new Float64Array(N)
        for (let i = 0; i < N; i++) {
            const j = Math.floor(pos)
            if (j >= N - 1) break
            x[i] = src[j] + (src[j + 1] - src[j]) * (pos - j)
            pos += 2 ** ((num('p0') + (num('p1') - num('p0')) * EASE[String(p.csweep)](i / (N - 1))) / 12)
        }
    }
    if (num('echo')) {
        const D = Math.round((num('echoT') * SR) / 1000)
        for (let pass = 0; pass < (XF ? 2 : 1); pass++) {
            const y = Float64Array.from(x)
            for (let i = 0; i < N; i++) { const j = i - D; if (j >= 0) y[i] += num('echo') * y[j]; else if (pass) y[i] += num('echo') * x[N + j] }
            if (!XF || pass) x = y
        }
    }
    const flt = (type: 'lp' | 'hp', f: number) => {
        if (XF) { const d = new Float64Array(N * 2); d.set(x); d.set(x, N); x = biq(d, type, f, 0.7).slice(N) } else x = biq(x, type, f, 0.7)
    }
    if (num('lp') < 20000) flt('lp', num('lp'))
    if (num('hp') > 20) flt('hp', num('hp'))
    x = norm(x)
    if (num('drive')) { const k = 1 + num('drive') * 12; x = x.map((v) => Math.tanh(v * k) / Math.tanh(k)) }
    if (!XF) {
        const A = Math.round(num('att') * SR), R = Math.round(num('rel') * SR), cl = (t: number) => Math.max(0, Math.min(1, t))
        const cin = EASE[String(p.cin)], cout = EASE[String(p.cout)]
        x = x.map((v, i) => v * (A ? cin(cl(i / A)) : 1) * (R ? 1 - cout(cl((i - (N - 1 - R)) / R)) : 1) * Math.min(1, i / 20, (N - 1 - i) / 20))
    }
    return Float32Array.from(x, (v) => v * num('vol'))
}

/** A different variation from the last one (no same click twice in a row). */
export function nextVariation(count: number, last: number, rng: () => number): number {
    if (count <= 1) return 0
    const pick = Math.floor(rng() * (count - 1))
    return pick >= last ? pick + 1 : pick
}
