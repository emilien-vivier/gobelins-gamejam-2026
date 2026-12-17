import { describe, expect, it } from 'vitest'
import { REWARDS_CONFIG } from '../common/gameConfig'
import { comboPitch, follow, hitBoost, isBigMove, isMilestone, rewardIntensity, rollScore, scaleBy } from '../game/rewards'

const R = { ...REWARDS_CONFIG, comboFull: 20, timeFull: 120, comboWeight: 0.6, timeWeight: 0.4, bigMoveBoost: 0.6, perfectBoost: 0.3 }

describe('reward intensity', () => {
    it('is 0 at the start of a game', () => {
        expect(rewardIntensity(0, 0, R)).toBe(0)
    })
    it('adds the combo part and the time part', () => {
        // combo 10 of 20 = half of 0.6; 60 s of 120 = half of 0.4
        expect(rewardIntensity(10, 60, R)).toBeCloseTo(0.5, 6)
    })
    it('stays at 1 past a full combo and a long game', () => {
        expect(rewardIntensity(50, 600, R)).toBe(1)
    })
    it('a broken combo keeps the time part', () => {
        expect(rewardIntensity(0, 120, R)).toBeCloseTo(0.4, 6)
    })
})

describe('smooth follow', () => {
    it('rises at the rise rate and falls at the fall rate', () => {
        expect(follow(0, 1, 6, 1.2, 0.1)).toBeCloseTo(0.6, 6)
        expect(follow(1, 0, 6, 1.2, 0.1)).toBeCloseTo(0.88, 6)
    })
    it('never passes the target', () => {
        expect(follow(0.9, 1, 6, 1.2, 1)).toBe(1)
        expect(follow(0.1, 0, 6, 1.2, 1)).toBe(0)
    })
})

describe('effect scale', () => {
    it('goes from min to max with the intensity', () => {
        expect(scaleBy(0, 4, 28)).toBe(4)
        expect(scaleBy(0.5, 4, 28)).toBe(16)
        expect(scaleBy(1, 4, 28)).toBe(28)
        expect(scaleBy(2, 4, 28)).toBe(28)
    })
})

describe('rising notes', () => {
    it('climbs a major pentatonic, one note per hit', () => {
        expect([1, 2, 3, 4, 5, 6].map((c) => comboPitch(c, 8))).toEqual([0, 2, 4, 7, 9, 12])
    })
    it('stays on the top note', () => {
        expect(comboPitch(8, 8)).toBe(16)
        expect(comboPitch(30, 8)).toBe(16)
    })
    it('no combo: the usual pitch', () => {
        expect(comboPitch(0, 8)).toBe(0)
    })
})

describe('milestones', () => {
    it('every 10 hits', () => {
        expect([9, 10, 11, 20].map((c) => isMilestone(c, 10))).toEqual([false, true, false, true])
    })
    it('never with 0', () => {
        expect(isMilestone(0, 10)).toBe(false)
        expect(isMilestone(10, 0)).toBe(false)
    })
})

describe('hit weight', () => {
    it('a plain click is not a bigger move', () => {
        expect(isBigMove({ type: 'click', first: 'click' })).toBe(false)
        expect(hitBoost({ type: 'click', first: 'click' }, false, R)).toBe(1)
    })
    it('holds, slides, doubles and the big hold are', () => {
        expect(isBigMove({ type: 'click', first: 'hold' })).toBe(true)
        expect(isBigMove({ type: 'slide' })).toBe(true)
        expect(isBigMove({ type: 'double' })).toBe(true)
        expect(isBigMove({ type: 'click', big: true })).toBe(true)
    })
    it('a perfect slide gets both boosts', () => {
        expect(hitBoost({ type: 'slide' }, true, R)).toBeCloseTo(1.9, 6)
    })
})

describe('score roll-up', () => {
    it('jumps at once when off', () => {
        expect(rollScore(100, 160, 0, 1 / 60)).toBe(160)
    })
    it('counts up fast first: 4 x dt / rollTime of the gap', () => {
        // gap 60, 4 x 0.03 / 0.3 = 0.4 of it: 24
        expect(rollScore(100, 160, 0.3, 0.03)).toBeCloseTo(124, 6)
    })
    it('at least one point a frame, never past the target', () => {
        expect(rollScore(159.5, 160, 0.3, 0.001)).toBe(160)
        expect(rollScore(100, 101, 0.3, 0.001)).toBe(101)
    })
    it('follows the score down at once (a new game)', () => {
        expect(rollScore(500, 0, 0.3, 0.016)).toBe(0)
    })
})
