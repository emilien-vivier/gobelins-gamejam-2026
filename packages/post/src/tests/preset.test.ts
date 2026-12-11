import { describe, expect, it } from 'vitest'
import { formatPreset, isPostPreset, NEUTRAL_PRESET, whiteBalance, withDefaults } from '../preset'

describe('whiteBalance', () => {
    it('leaves colours alone at 0', () => {
        expect(whiteBalance(0, 0)).toEqual([1, 1, 1])
    })

    it('warms by raising red and lowering blue, keeping luminance', () => {
        // r = 1.2, g = 1, b = 0.8, luma = 0.2126*1.2 + 0.7152 + 0.0722*0.8 = 1.02808
        const [r, g, b] = whiteBalance(1, 0)
        expect(r).toBeCloseTo(1.2 / 1.02808, 5)
        expect(g).toBeCloseTo(1 / 1.02808, 5)
        expect(b).toBeCloseTo(0.8 / 1.02808, 5)
        expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 5)
    })

    it('goes magenta by lowering green', () => {
        // g = 0.85, luma = 0.2126 + 0.7152*0.85 + 0.0722 = 0.89272
        const [r, g, b] = whiteBalance(0, 1)
        expect(g).toBeCloseTo(0.85 / 0.89272, 5)
        expect(r).toBeCloseTo(b, 10)
    })
})

describe('preset file', () => {
    it('fills keys a file lacks with neutral values', () => {
        const preset = withDefaults({ enabled: true, grade: { saturation: 1.2 } as never })
        expect(preset.enabled).toBe(true)
        expect(preset.grade.saturation).toBe(1.2)
        expect(preset.grade.contrast).toBe(1)
        expect(preset.bloom).toEqual(NEUTRAL_PRESET.bloom)
    })

    it('recognises a preset and refuses anything else', () => {
        expect(isPostPreset(NEUTRAL_PRESET)).toBe(true)
        expect(isPostPreset({ version: 2 })).toBe(false)
        expect(isPostPreset(null)).toBe(false)
    })

    it('formats with a final newline', () => {
        expect(formatPreset(NEUTRAL_PRESET).endsWith('}\n')).toBe(true)
    })
})
