import { describe, expect, it } from 'vitest'
import { modeFor } from '../game/logic'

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

describe('background slide easings', () => {
    it('each starts at the top (0) and ends on the bottom (1)', async () => {
        const { EASINGS } = await import('../objects/backdrop/DifficultyBackdrops')
        for (const e of Object.values(EASINGS)) {
            expect(e(0)).toBeCloseTo(0, 6)
            expect(e(1)).toBeCloseTo(1, 6)
        }
        expect(Math.max(...[0.6, 0.7, 0.8].map(EASINGS.outBack))).toBeGreaterThan(1) // a small overshoot
    })
})
