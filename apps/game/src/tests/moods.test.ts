import { describe, expect, it } from 'vitest'
import { mixHex, mixMoods, MOODS } from '../objects/backdrop/moods'

describe('background moods', () => {
    it('mixes colours by weight', () => {
        expect(mixHex(['#000000', '#ffffff'], [0.5, 0.5])).toBe('#808080')
        expect(mixHex(['#ff0000', '#0000ff'], [1, 0])).toBe('#ff0000')
    })
    it('a mood fully on one background is that background preset', () => {
        const all = [MOODS.easy, MOODS.medium, MOODS.hard, MOODS.milkmaid]
        expect(mixMoods(all, [0, 0, 1, 0])).toEqual(MOODS.hard)
    })
    it('halfway through a crossfade, strengths are halfway', () => {
        const m = mixMoods([MOODS.easy, MOODS.hard], [0.5, 0.5])
        expect(m.rim.intensity).toBeCloseTo((0.6 + 1.4) / 2, 6)
    })
})
