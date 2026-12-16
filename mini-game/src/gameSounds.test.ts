import { describe, expect, it } from 'vitest'
import { SR } from './metalSound'
import { comboSemitones, FX_NAMES, FX_VARIANTS, heartInterval, isMilestone, LOOP_LENGTH, LOOP_NAMES, LOOP_VARIANTS, renderFx, renderLoop, wavBytes } from './gameSounds'

const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0)

describe('game sounds', () => {
    it('every one-shot variant renders, peaks at 0.8, ends silent, with no NaN', () => {
        for (const name of FX_NAMES) {
            expect(FX_VARIANTS[name].length).toBeGreaterThanOrEqual(2)
            expect(FX_VARIANTS[name].length).toBeLessThanOrEqual(4)
            for (const v of FX_VARIANTS[name]) {
                const x = renderFx(name, v, 1)
                expect(x.every(Number.isFinite)).toBe(true)
                expect(peak(x)).toBeCloseTo(0.8, 3)
                expect(Math.abs(x[x.length - 1])).toBe(0) // faded out: no click at the end
                expect(x.length).toBeLessThan(2 * SR) // short sounds
            }
        }
    })
    it('every loop variant is its length long and peaks at 0.8', () => {
        for (const name of LOOP_NAMES) {
            for (const v of LOOP_VARIANTS[name]) {
                const x = renderLoop(name, v, 1)
                expect(x.length).toBe(LOOP_LENGTH[name] * SR)
                expect(x.every(Number.isFinite)).toBe(true)
                expect(peak(x)).toBeCloseTo(0.8, 3)
            }
        }
    })
    it('the ambience loop joins: its end runs into its start with no jump', () => {
        const x = renderLoop('ambience', 'wind', 1)
        expect(Math.abs(x[x.length - 1] - x[0])).toBeLessThan(0.05)
    })
    it('the score pop goes up one scale step per combo, capped', () => {
        expect([1, 2, 3, 4, 5, 6, 9].map((c) => comboSemitones(c, 4))).toEqual([0, 2, 4, 5, 7, 7, 7])
        expect(comboSemitones(0, 4)).toBe(0)
        expect(comboSemitones(20, 0)).toBe(0)
        expect(comboSemitones(20, 99)).toBe(12)
    })
    it('the combo bell rings every N combos', () => {
        expect([4, 5, 6, 10].map((c) => isMilestone(c, 5))).toEqual([false, true, false, true])
        expect(isMilestone(5, 0)).toBe(false)
        expect(isMilestone(0, 5)).toBe(false)
    })
    it('the heart beats above its threshold, faster up to the limit', () => {
        expect(heartInterval(40, 40, 60, 0.9, 0.45)).toBe(Infinity)
        expect(heartInterval(50, 40, 60, 0.9, 0.45)).toBeCloseTo(0.675)
        expect(heartInterval(60, 40, 60, 0.9, 0.45)).toBeCloseTo(0.45)
        expect(heartInterval(80, 40, 60, 0.9, 0.45)).toBeCloseTo(0.45)
    })
    it('a WAV file has its header and 16-bit samples', () => {
        const b = wavBytes(Float32Array.from([0, 1, -1]))
        expect(b.length).toBe(44 + 6)
        expect(String.fromCharCode(...b.slice(0, 4))).toBe('RIFF')
        const d = new DataView(b.buffer)
        expect([d.getInt16(44, true), d.getInt16(46, true), d.getInt16(48, true)]).toEqual([0, 32767, -32767])
    })
})
