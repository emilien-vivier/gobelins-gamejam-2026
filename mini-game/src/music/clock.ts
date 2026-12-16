// The musical clock: beats and bars from a time in seconds, and the grid the game snaps to.
// Pure (no Web Audio), so the rhythm rules can be tested (rule T1). A beat is a quarter note; a bar is 4 beats.

export const BEATS_PER_BAR = 4

/** A tempo anchored in time: `origin` is when beat 0 falls (seconds), `bpm` beats per minute. */
export interface Tempo {
    origin: number
    bpm: number
}

/** Seconds per beat. */
export const beatSeconds = (bpm: number) => 60 / bpm

/** The position in beats at time `t` (may be fractional, negative before the origin). */
export const beatAt = (tempo: Tempo, t: number) => ((t - tempo.origin) * tempo.bpm) / 60

/** The time (s) when beat `b` falls. */
export const timeOfBeat = (tempo: Tempo, b: number) => tempo.origin + (b * 60) / tempo.bpm

/**
 * A new tempo that keeps the beat position at time `t` unchanged: changing the BPM in the debug
 * panel neither jumps nor restarts the bar.
 */
export function retime(tempo: Tempo, t: number, bpm: number): Tempo {
    const b = beatAt(tempo, t)
    return { bpm, origin: t - (b * 60) / bpm }
}

/** The next grid line at or after beat position `pos`, for a grid of `step` beats (1 = beat, 0.5 = eighth, 4 = bar). */
export function nextGrid(pos: number, step: number): number {
    const k = Math.ceil(pos / step - 1e-9)
    return k * step
}

/** Seconds from beat position `pos` to the next grid line of `step` beats, at `bpm`. 0 when right on it. */
export const secondsToGrid = (pos: number, step: number, bpm: number) => ((nextGrid(pos, step) - pos) * 60) / bpm

/**
 * A zone's time limit, so it runs out on a grid line too (it starts on one): the nearest whole
 * number of steps, at least one step. `seconds` the limit the rules asked for.
 */
export function snapDuration(seconds: number, step: number, bpm: number): number {
    const s = (step * 60) / bpm
    return Math.max(1, Math.round(seconds / s)) * s
}

/**
 * How long the title card lasts so that play comes back on a downbeat: the bar line nearest to
 * `pos + wanted` (in beats), but never less than `minFrac` of the wanted time. Seconds.
 */
export function titleLength(pos: number, wanted: number, bpm: number, minFrac = 0.6): number {
    const bar = BEATS_PER_BAR, wantedBeats = (wanted * bpm) / 60
    let end = Math.round((pos + wantedBeats) / bar) * bar
    const minEnd = pos + wantedBeats * minFrac
    while (end < minEnd - 1e-9) end += bar
    return ((end - pos) * 60) / bpm
}

/**
 * Sound quantisation: seconds to wait so a sound lands on the next grid line, if that line is
 * close enough. `strength` 0 plays at once, 1 always waits for the line (up to one step).
 */
export function quantizeDelay(pos: number, step: number, bpm: number, strength: number): number {
    const wait = secondsToGrid(pos, step, bpm)
    return wait <= strength * ((step * 60) / bpm) + 1e-9 ? wait : 0
}

/**
 * The nearest note of a scale to `semitones` (relative to the key's root, may be fractional or
 * negative). `scale` lists the degrees in one octave (0..11). Used to keep random sound pitches in key.
 */
export function snapToScale(semitones: number, scale: readonly number[]): number {
    let best = 0, bestDist = Infinity
    const oct = Math.floor(semitones / 12)
    for (let o = oct - 1; o <= oct + 1; o++) {
        for (const d of scale) {
            const n = o * 12 + d, dist = Math.abs(n - semitones)
            if (dist < bestDist) { best = n; bestDist = dist }
        }
    }
    return best
}
