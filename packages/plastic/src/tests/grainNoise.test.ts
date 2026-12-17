import { describe, expect, it } from 'vitest'
import { grainHeights, mulberry32 } from '../grainNoise'

describe('grainHeights', () => {
    it('is deterministic for a seed', () => {
        expect(grainHeights(32, undefined, 3)).toEqual(grainHeights(32, undefined, 3))
        expect(grainHeights(32, undefined, 3)).not.toEqual(grainHeights(32, undefined, 4))
    })

    it('with one cell of 1 px, is the PRNG values scaled to 0..255', () => {
        const random = mulberry32(5)
        const expected = Array.from({ length: 4 }, () => Math.round(random() * 255))
        expect(Array.from(grainHeights(2, [{ cell: 1, weight: 1 }], 5))).toEqual(expected)
    })

    it('interpolates halfway between lattice values (wrapping at the edge)', () => {
        // 2 x 2 lattice, cell 2: pixel (1, 0) is halfway (smoothstep(0.5) = 0.5) between lattice (0, 0) and (1, 0)
        const random = mulberry32(9)
        const l = [random(), random(), random(), random()]
        const h = grainHeights(4, [{ cell: 2, weight: 1 }], 9)
        expect(h[1]).toBe(Math.round(((l[0] + l[1]) / 2) * 255))
        // pixel (3, 0) is halfway between lattice (1, 0) and lattice (0, 0): the texture wraps
        expect(h[3]).toBe(Math.round(((l[1] + l[0]) / 2) * 255))
    })

    it('rejects a cell that does not divide the size', () => {
        expect(() => grainHeights(10, [{ cell: 4, weight: 1 }])).toThrow()
    })
})
