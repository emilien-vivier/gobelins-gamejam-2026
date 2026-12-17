// The milk-jet sound: Claude's synth "wet, bubbles" squirt, Émilien's pick (2026-12-16; the other
// variants and his squirt.wav were removed 2026-12-17, they are in the git history). Rendered once
// into buffers. Pure: no Web Audio here, so it can run in tests.

export const SR = 44100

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

/** Renders the squirt; `seed` picks the noise, so variations can differ. Peaks at 0.8. */
export function renderSquirt(seed = 1): Float32Array {
    let a = (seed * 2654435761) >>> 0
    const rnd = () => {
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const n = Math.round(0.45 * SR)
    const noise = Float64Array.from({ length: n }, () => rnd() * 2 - 1)
    const t = (i: number) => i / SR
    // A hiss whose colour drops, sprinkled with tiny rising bubble chirps.
    const x = svf(noise, (i) => 1700 - 900 * (i / n), 1.5, 'bp').map((v, i) => 0.6 * v * Math.min(1, t(i) / 0.01) * Math.exp(-t(i) / 0.15))
    for (let k = 0; k < 14; k++) {
        const start = Math.floor(rnd() * n * 0.8), f0 = 700 + rnd() * 900, dur = 0.015 + rnd() * 0.02, amp = 0.3 + rnd() * 0.5
        let ph = 0
        for (let i = start; i < Math.min(n, start + dur * SR); i++) {
            const u = (i - start) / SR
            ph += (2 * Math.PI * f0 * (1 + u / dur)) / SR // the chirp rises, as a bubble does
            x[i] += amp * Math.sin(ph) * Math.exp(-u / (dur / 3)) * Math.exp(-t(i) / 0.25)
        }
    }
    let peak = 1e-9
    for (const v of x) peak = Math.max(peak, Math.abs(v))
    const fade = Math.round(0.005 * SR) // no click at the end
    return Float32Array.from(x, (v, i) => (0.8 * v * Math.min(1, (n - 1 - i) / fade)) / peak)
}
