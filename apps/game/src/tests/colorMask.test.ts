import { describe, expect, it } from 'vitest'
import { findRegions, matchColor, parseHexColor, sampleBilinear } from '../objects/terrain/colorMask'

describe('parseHexColor', () => {
    it('splits a hex colour into 0-255 channels', () => {
        expect(parseHexColor('#00ff00')).toEqual([0, 255, 0])
        expect(parseHexColor('1a2b3c')).toEqual([26, 43, 60])
    })
})

describe('matchColor', () => {
    // Three RGBA pixels: plain green, JPEG-noisy green, red.
    const pixels = [0, 255, 0, 255, 12, 240, 5, 255, 254, 0, 0, 255]

    it('flags pixels within the tolerance of the colour', () => {
        expect(Array.from(matchColor(pixels, '#00ff00', 40))).toEqual([1, 1, 0])
    })

    it('rejects pixels just outside the tolerance', () => {
        expect(Array.from(matchColor(pixels, '#00ff00', 10))).toEqual([1, 0, 0])
    })
})

describe('sampleBilinear', () => {
    // 2 x 1 grid: left texel 0, right texel 1.
    const grid = [0, 1]

    it('returns texel values at texel centres', () => {
        expect(sampleBilinear(grid, 2, 1, 0.25, 0.5)).toBe(0)
        expect(sampleBilinear(grid, 2, 1, 0.75, 0.5)).toBe(1)
    })

    it('blends linearly between texel centres', () => {
        expect(sampleBilinear(grid, 2, 1, 0.5, 0.5)).toBeCloseTo(0.5)
    })

    it('clamps outside the grid', () => {
        expect(sampleBilinear(grid, 2, 1, -1, 0.5)).toBe(0)
        expect(sampleBilinear(grid, 2, 1, 2, 0.5)).toBe(1)
    })
})

describe('findRegions', () => {
    // 4 x 3 mask: a 2 x 2 patch top-left, a lone pixel bottom-right.
    const mask = [1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1]

    it('finds each connected patch with its bounding box', () => {
        expect(findRegions(mask, 4, 3)).toEqual([
            { minCol: 0, maxCol: 1, minRow: 0, maxRow: 1, pixels: 4 },
            { minCol: 3, maxCol: 3, minRow: 2, maxRow: 2, pixels: 1 },
        ])
    })

    it('drops patches smaller than minPixels', () => {
        expect(findRegions(mask, 4, 3, 2).length).toBe(1)
    })

    it('drops patches thinner than minSide, like a one-pixel line along the edge', () => {
        // 4 x 4: a 2 x 2 patch top-left, a full-width line on the bottom row.
        const mask = [1, 1, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]
        expect(findRegions(mask, 4, 4, 1, 2)).toEqual([{ minCol: 0, maxCol: 1, minRow: 0, maxRow: 1, pixels: 4 }])
    })

    it('does not join pixels that only touch at a corner', () => {
        expect(findRegions([1, 0, 0, 1], 2, 2).length).toBe(2)
    })
})
