import { describe, expect, it } from 'vitest'
import { pressRate, seamlessLoop, soundStart } from '../audio/GameAudio'
import { nextVariation, renderMetal, renderSound, SOUND_SETS, SR } from '../audio/metalSound'

describe('metal sounds', () => {
    it('a click lasts 1.2 s and peaks at its volume (0.8)', () => {
        const x = renderMetal('click', 7)
        expect(x.length).toBe(1.2 * SR)
        expect(Math.max(...x.map(Math.abs))).toBeCloseTo(0.8, 2)
    })
    it('the same variation renders the same; another one differs', () => {
        expect(renderMetal('click', 7)).toEqual(renderMetal('click', 7))
        expect(renderMetal('click', 8)).not.toEqual(renderMetal('click', 7))
    })
    it('the slide loop is 2 s long and starts and ends without a click', () => {
        const x = renderMetal('slide', 7)
        expect(x.length).toBe(2 * SR)
        expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThan(0.2)
    })
    it('never plays the same click twice in a row', () => {
        let last = -1, seed = 1
        const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        for (let i = 0; i < 200; i++) {
            const v = nextVariation(6, last, rng)
            expect(v).not.toBe(last)
            expect(v).toBeGreaterThanOrEqual(0)
            expect(v).toBeLessThan(6)
            last = v
        }
        expect(nextVariation(1, 0, rng)).toBe(0)
    })
})

describe('latex sounds (test set)', () => {
    it('a latex click is a short 0.35 s snap peaking at its volume (0.8)', () => {
        const x = renderSound(SOUND_SETS.latex.click, 7)
        expect(x.length).toBe(15435) // 0.35 s at 44.1 kHz
        expect(Math.max(...x.map(Math.abs))).toBeCloseTo(0.8, 2)
        expect(x.every(Number.isFinite)).toBe(true)
    })
    it('the latex slide loop is 2 s long and starts and ends without a click', () => {
        const x = renderSound(SOUND_SETS.latex.slide, 7)
        expect(x.length).toBe(2 * SR)
        expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThan(0.2)
    })
    it('the pipes set renders exactly the metal sounds', () => {
        expect(renderSound(SOUND_SETS.pipes.click, 7)).toEqual(renderMetal('click', 7))
    })
})

describe('his WAV press', () => {
    it('starts at its first sound, skipping the leading silence', () => {
        const x = new Float32Array(1000)
        x[300] = 0.5 // first sound at sample 300 ...
        x[400] = -1 // ... peak later
        expect(soundStart({ sampleRate: 1000, getChannelData: () => x })).toBe(0.3)
    })
})

describe('press pitch', () => {
    it('no shift plays at normal speed; +12 semitones doubles it', () => {
        expect(pressRate(0, 0, () => 0.3)).toBe(1)
        expect(pressRate(12, 0, () => 0.3)).toBe(2)
    })
    it('the random shift stays within ± the range', () => {
        expect(pressRate(0, 2, () => 0)).toBeCloseTo(2 ** (-2 / 12), 6)
        expect(pressRate(0, 2, () => 0.5)).toBe(1)
        expect(pressRate(0, 2, () => 0.999999)).toBeCloseTo(2 ** (2 / 12), 4)
    })
})

describe('his slide.wav loop', () => {
    it('keeps start to end, its end running into its start', () => {
        const x = Float32Array.from({ length: 100 }, (_, i) => i) // a ramp: easy to follow
        const y = seamlessLoop(x, 10, { start: 1, end: 6, crossfade: 1 }) // samples 10 to 60, 10 crossfaded
        expect(y.length).toBe(50)
        expect(y[0]).toBe(60) // starts on what follows the end: the wrap from 59 is seamless
        expect(y[10]).toBe(20) // after the crossfade, the recording as it is
        expect(y[49]).toBe(59)
    })
})
