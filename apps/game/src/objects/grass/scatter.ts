import { mulberry32, smoothstep } from './random'

export interface ScatterOptions {
    width: number
    depth: number
    perSquareMetre: number
    // 0 = even spread, 1 = blades pulled hard towards bunch centres (and bunch heights vary more).
    bunchRange: number
    // Bunch spacing, 0..1 (mapped to 0.5 m .. 2.7 m).
    bunchScale: number
    flowerMix: number
    bladeSize: number
    // How far roots sit below the ground, so card bottoms never show a gap.
    rootSink: number
    seed: number
}

// Clump types, matching the atlas cells (see atlas.ts).
export const CLUMP = { short: 0, tall: 1, flowers: 2, leaves: 3 } as const

export interface ScatterResult {
    // Per blade: root x, y, z and size.
    roots: Float32Array
    // Per blade: grow threshold, clump type, phase, lean.
    randoms: Float32Array
    count: number
}

/**
 * Places grass clumps on a jittered grid, pulled towards random bunch centres so the
 * field reads as tufts rather than an even carpet. Ported from exploration/grass.
 * `coverage(x, z)` returns how much grass the ground allows there (0..1); blades where
 * it is 0 are never emitted, so the GPU never processes clumps that could not grow.
 */
export function scatterGrass(options: ScatterOptions, coverage: (x: number, z: number) => number): ScatterResult {
    const { width, depth, perSquareMetre, bunchRange, bunchScale, flowerMix, bladeSize, rootSink, seed } = options
    const rand = mulberry32(seed)

    const target = Math.max(0, Math.round(width * depth * perSquareMetre))
    const cellsX = Math.max(1, Math.ceil(Math.sqrt((target * width) / depth)))
    const cellsZ = Math.max(1, Math.ceil(target / cellsX))
    const cellX = width / cellsX
    const cellZ = depth / cellsZ

    const bunch = 0.5 + bunchScale * 2.2
    const bnX = Math.ceil(width / bunch) + 2
    const bnZ = Math.ceil(depth / bunch) + 2
    const centres = Array.from({ length: bnX * bnZ }, (_, k) => ({
        x: -width / 2 + ((k % bnX) - 0.5 + rand()) * bunch,
        z: -depth / 2 + (Math.floor(k / bnX) - 0.5 + rand()) * bunch,
        height: 0.65 + rand() * 0.75,
        flowers: rand() < flowerMix * 0.55,
        leafy: rand() < 0.2,
    }))

    const total = target > 0 ? cellsX * cellsZ : 0
    const roots = new Float32Array(total * 4)
    const randoms = new Float32Array(total * 4)
    let n = 0

    for (let i = 0; i < total; i++) {
        let x = -width / 2 + ((i % cellsX) + rand()) * cellX
        let z = -depth / 2 + (Math.floor(i / cellsX) + rand()) * cellZ

        const gx = Math.floor((x + width / 2) / bunch)
        const gz = Math.floor((z + depth / 2) / bunch)
        let best = centres[0]
        let bestDistance = Infinity
        for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
                const cx = gx + dx
                const cz = gz + dz
                if (cx < 0 || cz < 0 || cx >= bnX || cz >= bnZ) continue
                const c = centres[cz * bnX + cx]
                const d = Math.hypot(c.x - x, c.z - z)
                if (d < bestDistance) {
                    bestDistance = d
                    best = c
                }
            }
        }
        const closeness = 1 - smoothstep(0, bunch * 0.7, bestDistance)
        x += (best.x - x) * bunchRange * 0.45
        z += (best.z - z) * bunchRange * 0.45

        // Draw every random number before the coverage test, so painting a smaller area
        // keeps the remaining blades exactly where they were.
        let type: number = rand() < 0.3 ? CLUMP.tall : CLUMP.short
        if (best.leafy && rand() < 0.6) type = CLUMP.leaves
        if (best.flowers && closeness > 0.2 && rand() < flowerMix * 0.32) type = CLUMP.flowers
        else if (rand() < flowerMix * 0.012) type = CLUMP.flowers
        const tall = 1 + (best.height * (0.5 + closeness) - 1) * bunchRange
        const size = bladeSize * tall * (0.7 + rand() * 0.6) * (type === CLUMP.flowers ? 0.95 : 1)
        const threshold = rand()
        const phase = rand()
        const lean = (rand() - 0.5) * 1.2

        if (Math.abs(x) > width / 2 || Math.abs(z) > depth / 2) continue
        if (coverage(x, z) <= 0) continue

        roots.set([x, -rootSink, z, size], n * 4)
        randoms.set([threshold, type, phase, lean], n * 4)
        n++
    }

    return { roots: roots.subarray(0, n * 4), randoms: randoms.subarray(0, n * 4), count: n }
}
