import { describe, expect, it } from 'vitest'
import { blurMask, matchColor, parseHexColor, sampleBilinear } from '../objects/terrain/colorMask'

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

describe('blurMask', () => {
    it('leaves the mask unchanged with radius 0', () => {
        expect(Array.from(blurMask([0, 1, 1], 3, 1, 0))).toEqual([0, 1, 1])
    })

    it('keeps a uniform mask uniform', () => {
        expect(Array.from(blurMask([1, 1, 1, 1], 2, 2, 1))).toEqual([1, 1, 1, 1])
    })

    it('spreads a single pixel symmetrically (two 3-wide box passes: 1/9, 2/9, 3/9)', () => {
        const row = Array.from(blurMask([0, 0, 0, 1, 0, 0, 0], 7, 1, 1))
        const expected = [0, 1 / 9, 2 / 9, 3 / 9, 2 / 9, 1 / 9, 0]
        row.forEach((v, i) => expect(v).toBeCloseTo(expected[i]))
    })
})
