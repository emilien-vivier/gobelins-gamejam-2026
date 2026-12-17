import { describe, expect, it } from 'vitest'
import { pressRate, seamlessLoop, soundStart } from '../audio/GameAudio'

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
