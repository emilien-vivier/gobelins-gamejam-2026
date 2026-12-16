import { describe, expect, it } from 'vitest'
import { modeFor } from './logic'

describe('modes (and their backgrounds)', () => {
    it('easy, then medium, hard and the milkmaid as the difficulty grows (levels 1.5, 3, 4.5)', () => {
        expect(modeFor(0)).toBe(0)
        expect(modeFor(1.49)).toBe(0)
        expect(modeFor(1.5)).toBe(1)
        expect(modeFor(3.2)).toBe(2)
        expect(modeFor(4.5)).toBe(3)
        expect(modeFor(20)).toBe(3)
    })
})
