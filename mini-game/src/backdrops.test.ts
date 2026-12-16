import { describe, expect, it } from 'vitest'
import { backdropIndex } from './backdrops'

describe('difficulty backgrounds', () => {
    const at = { medium: 1.5, hard: 3, milkmaid: 4.5 }
    it('easy, then medium, hard and the milkmaid as the difficulty grows', () => {
        expect(backdropIndex(0, at)).toBe(0)
        expect(backdropIndex(1.49, at)).toBe(0)
        expect(backdropIndex(1.5, at)).toBe(1)
        expect(backdropIndex(3.2, at)).toBe(2)
        expect(backdropIndex(4.5, at)).toBe(3)
        expect(backdropIndex(20, at)).toBe(3)
    })
})
