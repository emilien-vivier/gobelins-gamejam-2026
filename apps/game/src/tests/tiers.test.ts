import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../common/gameConfig'
import { createState, speedTier, streakMultiplier, tierBonus, update, type GameEvent, type State } from '../game/logic'
import { splitPoints, springPop } from '../game/rewards'
import { streakGrowth } from '../ui/StreakBadge'

// Thresholds of these tests: ÇA CHAUFFE from 35% of the time left, INFATIGABLE from 65%.
GAME_CONFIG.tiers.chauffeAt = 0.35
GAME_CONFIG.tiers.infatigableAt = 0.65

describe('speedTier', () => {
    it('validated at once is INFATIGABLE', () => expect(speedTier(2, 2)).toBe('infatigable'))
    it('at exactly 65% left is INFATIGABLE', () => expect(speedTier(0.65, 1)).toBe('infatigable'))
    it('just under 65% left is ÇA CHAUFFE', () => expect(speedTier(0.64, 1)).toBe('chauffe'))
    it('at exactly 35% left is ÇA CHAUFFE', () => expect(speedTier(0.35, 1)).toBe('chauffe'))
    it('just under 35% left is TIMIDE', () => expect(speedTier(0.34, 1)).toBe('timide'))
    it('at the last moment is TIMIDE', () => expect(speedTier(0, 1.5)).toBe('timide'))
    it('a negative time left counts as none', () => expect(speedTier(-0.1, 1)).toBe('timide'))
    it('a zone with no time limit is INFATIGABLE', () => expect(speedTier(0, 0)).toBe('infatigable'))
})

describe('tierBonus', () => {
    it('gives each tier its bonus', () => {
        Object.assign(GAME_CONFIG.tiers, { timideBonus: 0, chauffeBonus: 0.3, infatigableBonus: 0.6 })
        expect(tierBonus('timide')).toBe(0)
        expect(tierBonus('chauffe')).toBe(0.3)
        expect(tierBonus('infatigable')).toBe(0.6)
    })
})

/** A click zone at 0.5 with `limit` seconds, the ring already there; presses after `wait` seconds. */
function clickAfter(wait: number, limit = 1): { S: State; hit: GameEvent | undefined } {
    Object.assign(GAME_CONFIG.tiers, { timideBonus: 0, chauffeBonus: 0.3, infatigableBonus: 0.6 })
    const S = createState()
    S.phase = 'play'
    Object.assign(S.zone, { type: 'click', center: 0.5, end: 0.5, prev: 0.5, half: 0.1, duration: limit, left: limit, stage: 0, held: 0 })
    S.pos = 0.5
    const ev: GameEvent[] = []
    const dt = 1 / 100
    for (let i = 0; i < Math.round(wait / dt); i++) ev.push(...update(S, { pos: 0.5, press: 0, serial: false }, dt))
    for (let i = 0; i < 10; i++) ev.push(...update(S, { pos: 0.5, press: 1, serial: false }, dt))
    return { S, hit: ev.find((e) => e.type === 'zoneHit') }
}

describe('a click zone scores by its tier', () => {
    // A click with no combo: (0.5 base + the tier's bonus) x 10 points per milk.
    it('fast: INFATIGABLE, 11 points', () => {
        const { hit } = clickAfter(0.1)
        expect(hit).toMatchObject({ tier: 'infatigable', perfect: true, points: 11 })
    })
    it('in between: ÇA CHAUFFE, 8 points', () => {
        const { hit } = clickAfter(0.45)
        expect(hit).toMatchObject({ tier: 'chauffe', perfect: false, points: 8 })
    })
    it('late: TIMIDE, 5 points', () => {
        const { hit } = clickAfter(0.8)
        expect(hit).toMatchObject({ tier: 'timide', perfect: false, points: 5 })
    })
})

describe('streakMultiplier (INFATIGABLE in a row)', () => {
    const set = () => Object.assign(GAME_CONFIG.tiers, { streakFrom: 2, streakStart: 1.3, streakStep: 0.1, streakEvery: 2, streakMax: 10 })
    it('none for no INFATIGABLE', () => (set(), expect(streakMultiplier(0)).toBe(1)))
    it('none for a single one', () => (set(), expect(streakMultiplier(1)).toBe(1)))
    it('x1.3 on the 2nd in a row', () => (set(), expect(streakMultiplier(2)).toBe(1.3)))
    it('still x1.3 on the 3rd', () => (set(), expect(streakMultiplier(3)).toBe(1.3)))
    it('x1.4 on the 4th: +0.1 every 2 more', () => (set(), expect(streakMultiplier(4)).toBe(1.4)))
    it('x1.5 on the 6th', () => (set(), expect(streakMultiplier(6)).toBe(1.5)))
    it('x2 on the 16th', () => (set(), expect(streakMultiplier(16)).toBe(2)))
    it('reaches x10 on the 176th', () => (set(), expect(streakMultiplier(176)).toBe(10)))
    it('never goes past x10', () => (set(), expect(streakMultiplier(1000)).toBe(10)))
})

describe('the streak in play', () => {
    it('two fast clicks in a row: the second pays x1.3 (11 x 1.25 combo x 1.3 = 18 points)', () => {
        Object.assign(GAME_CONFIG.tiers, { streakFrom: 2, streakStart: 1.3, streakStep: 0.1, streakEvery: 2, streakMax: 10 })
        const { S } = clickAfter(0.1)
        expect(S.streak).toBe(1)
        Object.assign(S.zone, { type: 'click', center: 0.5, end: 0.5, prev: 0.5, half: 0.1, duration: 1, left: 1, stage: 0, held: 0, first: 'click', second: 'click' })
        const ev: GameEvent[] = []
        for (let i = 0; i < 20; i++) ev.push(...update(S, { pos: 0.5, press: 0, serial: false }, 0.01))
        for (let i = 0; i < 10; i++) ev.push(...update(S, { pos: 0.5, press: 1, serial: false }, 0.01))
        expect(ev.find((e) => e.type === 'zoneHit')).toMatchObject({ tier: 'infatigable', streak: 1.3, points: 18 })
        expect(S.streak).toBe(2)
    })
    it('a slower tier ends the streak', () => {
        const { S } = clickAfter(0.45)
        expect(S.streak).toBe(0)
    })
})

describe('splitPoints', () => {
    it('shares evenly, the bigger shares first', () => expect(splitPoints(11, 3)).toEqual([4, 4, 3]))
    it('splits exactly when it can', () => expect(splitPoints(10, 5)).toEqual([2, 2, 2, 2, 2]))
    it('gives zeros when there are more drops than points', () => expect(splitPoints(2, 5)).toEqual([1, 1, 0, 0, 0]))
    it('keeps at least one drop', () => expect(splitPoints(7, 0)).toEqual([7]))
})

describe('springPop', () => {
    it('starts at 0', () => expect(springPop(0, 17, 6.5)).toBe(0))
    it('overshoots past 1 half a swing in', () => expect(springPop(Math.PI / 17, 17, 6.5)).toBeCloseTo(1 + Math.exp((-6.5 * Math.PI) / 17), 6))
    it('settles on 1', () => expect(springPop(3, 17, 6.5)).toBeCloseTo(1, 6))
})

describe('streakGrowth (the multiplier badge grows x1.05 per +0.1)', () => {
    it('its first size at x1.3', () => expect(streakGrowth(1.3, 1.3, 0.1, 1.05, 2)).toBe(1))
    it('x1.05 at x1.4', () => expect(streakGrowth(1.4, 1.3, 0.1, 1.05, 2)).toBeCloseTo(1.05, 9))
    it('x1.1025 at x1.5', () => expect(streakGrowth(1.5, 1.3, 0.1, 1.05, 2)).toBeCloseTo(1.1025, 9))
    it('capped at 2 at x10', () => expect(streakGrowth(10, 1.3, 0.1, 1.05, 2)).toBe(2))
})
