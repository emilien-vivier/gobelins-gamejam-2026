import { describe, expect, it } from 'vitest'
import { createState, pickCenter, update, comboMultiplier, type State } from './logic'

const DT = 1 / 60

function playing(): State {
    const S = createState()
    S.phase = 'play'
    S.nextKick = 999 // no hoof unless a test asks for it
    S.zone.center = 0.5
    S.zone.prev = 0
    S.zone.dir = 1
    S.zone.half = 0.1
    S.zone.duration = S.zone.left = 5
    return S
}

describe('milk flow', () => {
    it('pushes milk when squeezing while the ring goes down', () => {
        const S = playing()
        S.zone.center = 2 // out of the way
        for (let i = 0; i < 60; i++) update(S, { pos: Math.min(1, i / 60), press: 1, serial: false }, DT)
        expect(S.milk).toBeGreaterThan(0.3)
    })
    it('gives nothing when the ring goes down released', () => {
        const S = playing()
        S.zone.center = 2
        for (let i = 0; i < 60; i++) update(S, { pos: i / 60, press: 0, serial: false }, DT)
        expect(S.milk).toBe(0)
    })
})

describe('target box', () => {
    it('is validated after 0.08 s inside, and starts a combo', () => {
        const S = playing()
        S.pos = 0.5
        const ev = update(S, { pos: 0.5, press: 0, serial: false }, DT) // 1 frame is under 0.08 s
        expect(S.combo).toBe(0)
        for (let i = 0; i < 6; i++) ev.push(...update(S, { pos: 0.5, press: 0, serial: false }, DT))
        expect(S.combo).toBe(1)
        expect(ev.some((e) => e.type === 'zoneHit' && e.perfect)).toBe(true)
        expect(S.zone.center).not.toBe(0.5)
    })
    it('loses the combo and raises agitation when it runs out', () => {
        const S = playing()
        S.combo = 3
        S.zone.center = 2
        S.zone.left = 0.01
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT)
        expect(S.combo).toBe(0)
        expect(S.agit).toBeCloseTo(0.12, 5)
        expect(ev[0]).toEqual({ type: 'zoneMiss', lostCombo: true })
    })
})

describe('hoof', () => {
    it('hurts when pressed as it lands', () => {
        const S = playing()
        S.kick = 2
        S.kickT = 0.35
        S.milk = 4
        S.combo = 2
        S.press = 1
        const ev = update(S, { pos: 0, press: 1, serial: false }, DT)
        expect(ev.some((e) => e.type === 'kickHit')).toBe(true)
        expect(S.milk).toBeCloseTo(3, 5)
        expect(S.combo).toBe(0)
    })
    it('does nothing when released', () => {
        const S = playing()
        S.kick = 2
        S.kickT = 0.35
        S.milk = 4
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT)
        expect(ev.some((e) => e.type === 'kickHit')).toBe(false)
        expect(S.milk).toBe(4)
    })
})

describe('round end', () => {
    it('costs a life when time is up', () => {
        const S = playing()
        S.zone.center = 2
        S.timeLeft = 0.01
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT)
        expect(S.lives).toBe(2)
        expect(S.phase).toBe('result')
        expect(ev[0]).toEqual({ type: 'lose' })
    })
})

describe('helpers', () => {
    it('combo multiplier grows by 0.25 and stops at 6 steps', () => {
        expect(comboMultiplier(0)).toBe(1)
        expect(comboMultiplier(2)).toBe(1.5)
        expect(comboMultiplier(20)).toBe(2.5)
    })
    it('next box centre is never closer than 0.25', () => {
        let seed = 1
        const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        for (let i = 0; i < 200; i++) expect(Math.abs(pickCenter(0.5, rng) - 0.5)).toBeGreaterThanOrEqual(0.25)
    })
})
