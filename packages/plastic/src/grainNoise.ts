/**
 * Tileable value noise for the plastic grain (pure, no three.js, so it is testable).
 *
 * Each octave is a periodic lattice of random values, smoothly interpolated: the lattice
 * wraps at `size`, so the texture repeats with no seam. Small cells give the fine
 * "injection-moulded" grain; a larger one breaks the regularity.
 */
export interface GrainOctave {
    /** Lattice cell size in pixels; must divide the texture size. */
    cell: number
    weight: number
}

export const DEFAULT_GRAIN_OCTAVES: GrainOctave[] = [
    { cell: 16, weight: 0.2 },
    { cell: 4, weight: 0.45 },
    { cell: 2, weight: 0.35 },
]

/** Small deterministic PRNG (mulberry32), so the grain is the same on every load. */
export function mulberry32(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/** Heights 0..255, `size` x `size`, row-major. Repeats with no seam. */
export function grainHeights(size: number, octaves: GrainOctave[] = DEFAULT_GRAIN_OCTAVES, seed = 7): Uint8Array {
    const sum = new Float32Array(size * size)
    const random = mulberry32(seed)
    let total = 0
    for (const { cell, weight } of octaves) {
        if (size % cell !== 0) throw new Error(`[grainHeights] cell ${cell} does not divide size ${size}`)
        const n = size / cell
        const lattice = new Float32Array(n * n)
        for (let i = 0; i < lattice.length; i++) lattice[i] = random()
        for (let y = 0; y < size; y++) {
            const gy = Math.floor(y / cell), ty = smooth((y % cell) / cell)
            const y0 = gy * n, y1 = ((gy + 1) % n) * n
            for (let x = 0; x < size; x++) {
                const gx = Math.floor(x / cell), tx = smooth((x % cell) / cell)
                const x1 = (gx + 1) % n
                const top = lattice[y0 + gx] + (lattice[y0 + x1] - lattice[y0 + gx]) * tx
                const bottom = lattice[y1 + gx] + (lattice[y1 + x1] - lattice[y1 + gx]) * tx
                sum[y * size + x] += (top + (bottom - top) * ty) * weight
            }
        }
        total += weight
    }
    const out = new Uint8Array(size * size)
    for (let i = 0; i < out.length; i++) out[i] = Math.round((sum[i] / total) * 255)
    return out
}
