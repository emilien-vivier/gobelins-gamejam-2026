import { describe, expect, it } from 'vitest'
import { beatAt, nextGrid, quantizeDelay, retime, secondsToGrid, snapDuration, snapToScale, timeOfBeat, titleLength } from './clock'
import { arpNote, bassNote, CHORDS, KEY_ROOT, LEAD, MINOR, SECTIONS } from './song'

describe('musical clock', () => {
    it('counts beats from the origin', () => {
        const tempo = { origin: 2, bpm: 120 }
        expect(beatAt(tempo, 2)).toBe(0)
        expect(beatAt(tempo, 3)).toBe(2) // 120 BPM: two beats a second
        expect(timeOfBeat(tempo, 8)).toBe(6)
    })
    it('keeps the beat when the BPM changes', () => {
        const tempo = retime({ origin: 0, bpm: 120 }, 5, 100) // beat 10 at 5 s
        expect(beatAt(tempo, 5)).toBeCloseTo(10)
        expect(beatAt(tempo, 5.6)).toBeCloseTo(11) // 100 BPM: 0.6 s a beat
    })
    it('finds the next grid line', () => {
        expect(nextGrid(3.2, 1)).toBe(4)
        expect(nextGrid(3.2, 0.5)).toBe(3.5)
        expect(nextGrid(4, 1)).toBe(4) // right on it: no wait
        expect(nextGrid(5, 4)).toBe(8) // next bar
        expect(secondsToGrid(3.25, 0.5, 120)).toBeCloseTo(0.125) // a quarter beat at 0.5 s a beat
    })
    it('rounds a time limit to whole grid steps', () => {
        // 120 BPM, eighth grid: 0.25 s a step.
        expect(snapDuration(1.0, 0.5, 120)).toBeCloseTo(1.0)
        expect(snapDuration(1.1, 0.5, 120)).toBeCloseTo(1.0)
        expect(snapDuration(1.2, 0.5, 120)).toBeCloseTo(1.25)
        expect(snapDuration(0.05, 0.5, 120)).toBeCloseTo(0.25) // never less than one step
    })
    it('ends a title card on the nearest downbeat, not too short', () => {
        // 120 BPM: a bar is 2 s. From beat 1, 2.8 s wanted = beat 6.6, nearest bar line beat 8: 3.5 s.
        expect(titleLength(1, 2.8, 120)).toBeCloseTo(3.5)
        // From beat 3.5: wanted ends at 9.1, nearest bar 8, 2.25 s, more than 60% of 2.8 s.
        expect(titleLength(3.5, 2.8, 120)).toBeCloseTo(2.25)
        // From beat 4: wanted ends at 9.6 -> bar 8, only 2 s, more than 1.68 s: kept.
        expect(titleLength(4, 2.8, 120)).toBeCloseTo(2)
        // Too short: 1 s wanted from beat 7.5 ends at 9.5, nearest bar 8 is only 0.25 s (under 90%): the next bar, 12.
        expect(titleLength(7.5, 1, 120, 0.9)).toBeCloseTo(2.25)
    })
    it('quantises a sound only when the line is close enough', () => {
        // 120 BPM, sixteenth grid (0.25 beat = 0.125 s).
        expect(quantizeDelay(1.2, 0.25, 120, 1)).toBeCloseTo(0.025) // 0.05 beat to wait
        expect(quantizeDelay(1.01, 0.25, 120, 0.5)).toBe(0) // 0.24 beat away: more than half a step, plays at once
        expect(quantizeDelay(1.2, 0.25, 120, 0)).toBe(0)
    })
    it('snaps a pitch to the scale', () => {
        const penta = [0, 3, 5, 7, 10]
        expect(snapToScale(1.4, penta)).toBe(0)
        expect(snapToScale(1.6, penta)).toBe(3)
        expect(snapToScale(-1.2, penta)).toBe(-2) // 10 an octave down
        expect(snapToScale(11.6, penta)).toBe(12)
    })
})

describe('the song', () => {
    const inKey = (m: number) => (MINOR as readonly number[]).includes((((m - KEY_ROOT) % 12) + 12) % 12)
    it('stays in D minor (C# only in the A chord, the last bar)', () => {
        CHORDS.forEach((c, bar) => c.notes.forEach((m) => expect(inKey(m) || bar === 7).toBe(true)))
        LEAD.forEach((notes, bar) => notes.forEach(([, m]) => expect(inKey(m) || bar === 7).toBe(true)))
        for (let bar = 0; bar < 7; bar++) for (let s = 0; s < 16; s++) {
            expect(inKey(arpNote(bar, s))).toBe(true)
            const b = bassNote(SECTIONS[3], bar, s)
            if (b !== null) expect(inKey(b)).toBe(true)
        }
    })
    it('adds layers mode after mode', () => {
        const layers = SECTIONS.map((s) => [s.kick.length > 2, s.snare.length > 0, s.arp, s.lead].filter(Boolean).length)
        expect(layers).toEqual([0, 2, 3, 4])
    })
    it('keeps every melody note inside its bar', () => {
        for (const bar of LEAD) for (const [step, , len] of bar) expect(step + len).toBeLessThanOrEqual(16)
    })
})
