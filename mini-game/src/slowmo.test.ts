import { describe, expect, it } from 'vitest'
import { layerSpeed, releaseTime, retriggerTime, slowMoAmount, type SlowMoTiming } from './slowmo'

const T: SlowMoTiming = { enter: 0.2, hold: 1, exit: 0.8 }

describe('slowMoAmount', () => {
    it('is off before the trigger and after the ease out', () => {
        expect(slowMoAmount(0, T)).toBe(0)
        expect(slowMoAmount(-1, T)).toBe(0)
        expect(slowMoAmount(2, T)).toBe(0)
        expect(slowMoAmount(5, T)).toBe(0)
    })
    it('eases in fast: past 87% halfway through the entry', () => {
        expect(slowMoAmount(0.1, T)).toBeCloseTo(0.875, 5)
        expect(slowMoAmount(0.2, T)).toBe(1)
    })
    it('holds, then eases out slowly', () => {
        expect(slowMoAmount(0.7, T)).toBe(1)
        expect(slowMoAmount(1.2, T)).toBe(1)
        expect(slowMoAmount(1.6, T)).toBeCloseTo(0.5, 5)
    })
    it('holds forever with an endless hold', () => {
        expect(slowMoAmount(60, { ...T, hold: Infinity })).toBe(1)
    })
})

describe('retriggerTime', () => {
    it('continues from the current amount instead of starting at 0', () => {
        expect(retriggerTime(0, T)).toBe(0)
        expect(retriggerTime(1, T)).toBe(0.2)
        expect(slowMoAmount(retriggerTime(0.875, T), T)).toBeCloseTo(0.875, 5)
    })
})

describe('releaseTime', () => {
    it('starts the ease out from the current amount', () => {
        const noHold = { ...T, hold: 0 }
        expect(releaseTime(1, T)).toBe(0.2)
        expect(slowMoAmount(releaseTime(0.5, T), noHold)).toBeCloseTo(0.5, 5)
        expect(releaseTime(0, T)).toBe(1)
    })
})

describe('layerSpeed', () => {
    it('goes from normal speed to the layer slow speed', () => {
        expect(layerSpeed(0, 0.25)).toBe(1)
        expect(layerSpeed(1, 0.25)).toBe(0.25)
        expect(layerSpeed(0.5, 0.25)).toBe(0.625)
    })
})
