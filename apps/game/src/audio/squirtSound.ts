// Synth milk-jet sounds to compare with Émilien's squirt.wav (he asked for variants, 2026-12-16).
// Claude's interpretation, to replace with his choice: four short noise-based sounds, rendered once
// into buffers. Pure: no Web Audio here, so it can run in tests.

import { SR } from './metalSound'

export type SquirtKind = 'dry' | 'wet' | 'fat' | 'twoStep'
export const SQUIRT_KINDS: SquirtKind[] = ['dry', 'wet', 'fat', 'twoStep']

/** A one-pole-pair state-variable filter, cutoff changing per sample. */
function svf(x: Float64Array, cutoff: (i: number) => number, q: number, mode: 'lp' | 'bp'): Float64Array {
    const y = new Float64Array(x.length)
    let low = 0, band = 0
    for (let i = 0; i < x.length; i++) {
        const f = 2 * Math.sin((Math.PI * Math.min(cutoff(i), SR * 0.2)) / SR)
        low += f * band
        const high = x[i] - low - band / q
        band += f * high
        y[i] = mode === 'lp' ? low : band
    }
    return y
}

/** Renders one variant; `seed` picks the noise, so variations can differ. Peaks at 0.8. */
export function renderSquirt(kind: SquirtKind, seed = 1): Float32Array {
    let a = (seed * 2654435761) >>> 0
    const rnd = () => {
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const len = { dry: 0.06, wet: 0.45, fat: 0.3, twoStep: 0.5 }[kind]
    const n = Math.round(len * SR)
    const noise = Float64Array.from({ length: n }, () => rnd() * 2 - 1)
    const t = (i: number) => i / SR
    let x: Float64Array

    if (kind === 'dry') {
        // 1. Short and dry: a 60 ms band-passed "pssht", fast attack, quick fall.
        const b = svf(noise, () => 2600, 2.5, 'bp')
        x = b.map((v, i) => v * Math.min(1, t(i) / 0.003) * Math.exp(-t(i) / 0.018))
    } else if (kind === 'wet') {
        // 2. Wet: a longer hiss whose colour drops, sprinkled with tiny rising bubble chirps.
        const hiss = svf(noise, (i) => 1700 - 900 * (i / n), 1.5, 'bp').map((v, i) => 0.6 * v * Math.min(1, t(i) / 0.01) * Math.exp(-t(i) / 0.15))
        x = hiss
        for (let k = 0; k < 14; k++) {
            const start = Math.floor(rnd() * n * 0.8), f0 = 700 + rnd() * 900, dur = 0.015 + rnd() * 0.02, amp = 0.3 + rnd() * 0.5
            let ph = 0
            for (let i = start; i < Math.min(n, start + dur * SR); i++) {
                const u = (i - start) / SR
                ph += (2 * Math.PI * f0 * (1 + u / dur)) / SR // the chirp rises, as a bubble does
                x[i] += amp * Math.sin(ph) * Math.exp(-u / (dur / 3)) * Math.exp(-t(i) / 0.25)
            }
        }
    } else if (kind === 'fat') {
        // 3. Low and thick: low-passed noise with a soft attack, over a low thump.
        const body = svf(noise, () => 550, 0.9, 'lp')
        let ph = 0
        x = body.map((v, i) => {
            ph += (2 * Math.PI * (95 - 30 * (i / n))) / SR
            const env = Math.min(1, t(i) / 0.015) * Math.exp(-t(i) / 0.09)
            return env * (v * 1.6 + 0.5 * Math.sin(ph) * Math.exp(-t(i) / 0.05))
        })
    } else {
        // 4. Two steps: a bright 40 ms burst, then a flow that falls in pitch and level.
        const burst = svf(noise, () => 3200, 2, 'bp')
        const flow = svf(noise.map(() => rnd() * 2 - 1), (i) => 1800 * Math.exp(-t(i) / 0.25) + 350, 1.2, 'lp')
        x = burst.map((v, i) => {
            const b = v * Math.min(1, t(i) / 0.002) * Math.exp(-t(i) / 0.012)
            const f = flow[i] * Math.min(1, Math.max(0, (t(i) - 0.02) / 0.03)) * Math.exp(-Math.max(0, t(i) - 0.05) / 0.16)
            return b + 0.8 * f
        })
    }
    let peak = 1e-9
    for (const v of x) peak = Math.max(peak, Math.abs(v))
    const fade = Math.round(0.005 * SR) // no click at the end
    return Float32Array.from(x, (v, i) => (0.8 * v * Math.min(1, (n - 1 - i) / fade)) / peak)
}
