import { describe, expect, it } from 'vitest'
import { BONUS_CONFIG } from '../common/gameConfig'
import { bonusFade, bonusLeft, createBonus, earnsBonus, earnedKind, layerSpeed, resetBonus, scoreMultiplier, slowAmount, startBonus, stopBonus, updateBonus } from '../game/bonuses'
import { createState, update } from '../game/logic'

const C = { ...BONUS_CONFIG, on: true, duration: 10, earnEvery: 15, order: 'alternate' as const, fadeIn: 0.25, fadeOut: 0.8, multiplier: 10, slowEnter: 0.15, slowExit: 0.9 }

describe('starting and ending a bonus', () => {
    it('starts with no bonus, x10 first in turn', () => {
        const B = createBonus()
        expect(B.kind).toBe(null)
        expect(B.next).toBe('x10')
    })
    it('lasts its duration in real time, then ends', () => {
        const B = createBonus()
        startBonus(B, 'x10')
        expect(updateBonus(B, 9.9, true, [], C)).toEqual([])
        expect(B.kind).toBe('x10')
        expect(updateBonus(B, 0.2, true, [], C)).toEqual([{ type: 'bonusEnd', kind: 'x10' }])
        expect(B.kind).toBe(null)
    })
    it('waits while not playing (title card, pause)', () => {
        const B = createBonus()
        startBonus(B, 'slowmo')
        updateBonus(B, 3, true, [], C)
        updateBonus(B, 50, false, [], C)
        expect(B.kind).toBe('slowmo')
        expect(bonusLeft(B, C)).toBeCloseTo(7, 6)
    })
    it('never runs two at once', () => {
        const B = createBonus()
        expect(startBonus(B, 'x10')).toBe(true)
        expect(startBonus(B, 'slowmo')).toBe(false)
        expect(B.kind).toBe('x10')
    })
    it('a stop or a new game ends it, and the order starts again', () => {
        const B = createBonus()
        startBonus(B, 'x10')
        const ev: unknown[] = []
        stopBonus(B, ev as never)
        expect(ev).toEqual([{ type: 'bonusEnd', kind: 'x10' }])
        expect(B.next).toBe('slowmo')
        resetBonus(B)
        expect(B.next).toBe('x10')
    })
})

describe('earning a bonus', () => {
    it('every 15 hits of a combo', () => {
        expect(earnsBonus(14, C)).toBe(false)
        expect(earnsBonus(15, C)).toBe(true)
        expect(earnsBonus(30, C)).toBe(true)
        expect(earnsBonus(0, C)).toBe(false)
    })
    it('never when off or when earnEvery is 0', () => {
        expect(earnsBonus(15, { ...C, on: false })).toBe(false)
        expect(earnsBonus(15, { ...C, earnEvery: 0 })).toBe(false)
    })
    it('alternates x10 and slow-mo', () => {
        const B = createBonus()
        expect(updateBonus(B, 0.016, true, [15], C)).toEqual([{ type: 'bonusStart', kind: 'x10' }])
        updateBonus(B, 10, true, [], C)
        expect(updateBonus(B, 0.016, true, [30], C)).toEqual([{ type: 'bonusStart', kind: 'slowmo' }])
    })
    it('an earned bonus while one runs is lost', () => {
        const B = createBonus()
        startBonus(B, 'x10')
        expect(updateBonus(B, 0.016, true, [15], C)).toEqual([])
        expect(B.kind).toBe('x10')
    })
    it('random order draws one of the two', () => {
        const B = createBonus()
        expect(earnedKind(B, { ...C, order: 'random' }, () => 0)).toBe('x10')
        expect(earnedKind(B, { ...C, order: 'random' }, () => 0.99)).toBe('slowmo')
    })
})

describe('what a bonus does', () => {
    it('x10 multiplies the points by 10, nothing else does', () => {
        const B = createBonus()
        expect(scoreMultiplier(B, C)).toBe(1)
        startBonus(B, 'x10')
        expect(scoreMultiplier(B, C)).toBe(10)
        resetBonus(B)
        startBonus(B, 'slowmo')
        expect(scoreMultiplier(B, C)).toBe(1)
    })
    it('fades in over 0.25 s and out over the last 0.8 s', () => {
        const B = createBonus()
        startBonus(B, 'x10')
        B.t = 0.125
        expect(bonusFade(B, C)).toBeCloseTo(0.5, 6)
        B.t = 5
        expect(bonusFade(B, C)).toBe(1)
        B.t = 9.6
        expect(bonusFade(B, C)).toBeCloseTo(0.5, 6)
    })
    it('slow-mo eases in fast, holds, then eases out by the end', () => {
        const B = createBonus()
        startBonus(B, 'slowmo')
        B.t = 0
        expect(slowAmount(B, C)).toBe(0)
        B.t = 0.15
        expect(slowAmount(B, C)).toBe(1)
        B.t = 5
        expect(slowAmount(B, C)).toBe(1)
        B.t = 9.1 + 0.45 // half way through the ease out
        expect(slowAmount(B, C)).toBeCloseTo(0.5, 6)
        B.t = 10
        expect(slowAmount(B, C)).toBeCloseTo(0, 6)
    })
    it('x10 does not slow anything', () => {
        const B = createBonus()
        startBonus(B, 'x10')
        B.t = 5
        expect(slowAmount(B, C)).toBe(0)
    })
    it('a layer runs at its slow speed at full slow-mo', () => {
        expect(layerSpeed(0, 0.25)).toBe(1)
        expect(layerSpeed(1, 0.25)).toBe(0.25)
        expect(layerSpeed(0.5, 0.25)).toBeCloseTo(0.625, 6)
    })
})

describe('the rules with a bonus', () => {
    const DT = 1 / 60
    function clickZone() {
        const S = createState()
        S.phase = 'play'
        S.zone.center = 0.5
        S.zone.half = 0.1
        S.zone.duration = S.zone.left = 5
        S.pos = 0.5
        return S
    }
    const press = (S: ReturnType<typeof createState>) => {
        for (let i = 0; i < 10; i++) update(S, { pos: 0.5, press: 1, serial: false }, DT)
    }
    it('a validated zone scores ten times the milk with a boost of 10', () => {
        const plain = clickZone(), boosted = clickZone()
        boosted.scoreBoost = 10
        press(plain)
        press(boosted)
        expect(boosted.milk).toBeCloseTo(plain.milk * 10, 6)
    })
    it('slowed rules keep the hand at real speed', () => {
        const S = createState()
        S.phase = 'play'
        S.zone.center = 2 // out of the way
        update(S, { pos: 1, press: 0, serial: false }, DT * 0.25, Math.random, DT)
        const quick = S.pos
        const T = createState()
        T.phase = 'play'
        T.zone.center = 2
        update(T, { pos: 1, press: 0, serial: false }, DT * 0.25)
        expect(quick).toBeGreaterThan(T.pos)
    })
})
