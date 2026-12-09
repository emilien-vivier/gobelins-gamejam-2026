import { describe, expect, it } from 'vitest'
import { scatterGrass, type ScatterOptions } from '../objects/grass/scatter'

const options: ScatterOptions = {
    width: 4,
    depth: 2,
    perSquareMetre: 10,
    bunchRange: 0.5,
    bunchScale: 0.35,
    flowerMix: 0.5,
    bladeSize: 0.5,
    rootSink: 0.02,
    seed: 1,
}
const everywhere = () => 1

describe('scatterGrass', () => {
    it('puts one clump per grid cell on a fully covered field', () => {
        // 4 m x 4 m at 4 / m² = 64 clumps on an 8 x 8 grid; no bunch pull, so none leaves the field.
        const square = { ...options, width: 4, depth: 4, perSquareMetre: 4, bunchRange: 0 }
        expect(scatterGrass(square, everywhere).count).toBe(64)
    })

    it('emits nothing where the ground has no coverage', () => {
        expect(scatterGrass(options, () => 0).count).toBe(0)
    })

    it('only keeps clumps on the covered half', () => {
        const { roots, count } = scatterGrass(options, (x) => (x < 0 ? 1 : 0))
        expect(count).toBeGreaterThan(0)
        for (let i = 0; i < count; i++) expect(roots[i * 4]).toBeLessThan(0)
    })

    it('keeps the remaining clumps in place when coverage shrinks', () => {
        const full = scatterGrass(options, everywhere)
        const half = scatterGrass(options, (x) => (x < 0 ? 1 : 0))
        const fullLeft = []
        for (let i = 0; i < full.count; i++) if (full.roots[i * 4] < 0) fullLeft.push(...full.roots.slice(i * 4, i * 4 + 4))
        expect(Array.from(half.roots)).toEqual(fullLeft)
    })

    it('sinks roots by rootSink and gives the same field for the same seed', () => {
        const a = scatterGrass(options, everywhere)
        expect(a.roots[1]).toBeCloseTo(-0.02)
        expect(Array.from(scatterGrass(options, everywhere).roots)).toEqual(Array.from(a.roots))
    })

    it('only produces the four atlas clump types', () => {
        const { randoms, count } = scatterGrass(options, everywhere)
        for (let i = 0; i < count; i++) expect([0, 1, 2, 3]).toContain(randoms[i * 4 + 1])
    })
})
