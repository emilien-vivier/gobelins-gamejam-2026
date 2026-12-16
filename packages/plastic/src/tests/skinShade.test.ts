import { describe, expect, it } from 'vitest'
import { skinShade } from '../SkinLook'

const full = { aoStrength: 1, aoDarken: 1, aoTintStrength: 1 }

describe('skinShade', () => {
    it('leaves open skin (AO 1) as it is', () => {
        expect(skinShade(0.6, 1, 1, full)).toBeCloseTo(0.6)
    })

    it('screens a crease towards the tint, then darkens it by the AO', () => {
        // a = 0.5, t = 1 * 0.5 * 1 = 0.5, screened = 1 - 0.4 * 0.5 = 0.8, times 0.5
        expect(skinShade(0.6, 1, 0.5, full)).toBeCloseTo(0.4)
        // a channel the tint does not have is only darkened: 0.6 * 0.5
        expect(skinShade(0.6, 0, 0.5, full)).toBeCloseTo(0.3)
    })

    it('does nothing with AO strength 0', () => {
        expect(skinShade(0.6, 1, 0, { ...full, aoStrength: 0 })).toBeCloseTo(0.6)
    })

    it('tints without darkening when AO darkens is 0', () => {
        // a = 0.5, t = 0.5, screened = 0.8
        expect(skinShade(0.6, 1, 0.5, { ...full, aoDarken: 0 })).toBeCloseTo(0.8)
    })
})
