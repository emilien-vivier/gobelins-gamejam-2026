import { REWARDS_CONFIG, type RewardsCfg } from '../common/gameConfig'

// Pure helpers for the reward effects (objects/rewards/Rewards.ts): no DOM, no audio, no three.js (rule T1).

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

/** How rewarded the player should feel now, 0 to 1: grows with the combo and with the time survived. */
export function rewardIntensity(combo: number, elapsed: number, R: RewardsCfg = REWARDS_CONFIG): number {
    const comboPart = R.comboFull > 0 ? clamp01(combo / R.comboFull) : 0
    const timePart = R.timeFull > 0 ? clamp01(elapsed / R.timeFull) : 0
    return clamp01(R.comboWeight * comboPart + R.timeWeight * timePart)
}

/** One frame of `value` following `target`: at `rise` per second going up, `fall` per second going down. */
export function follow(value: number, target: number, rise: number, fall: number, dt: number): number {
    if (target > value) return Math.min(target, value + rise * dt)
    return Math.max(target, value - fall * dt)
}

/** An effect's value at this intensity, between its value at 0 and at 1. */
export const scaleBy = (intensity: number, min: number, max: number) => min + (max - min) * clamp01(intensity)

// Major pentatonic, in semitones: rising notes that always sound well together.
const PENTATONIC = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]

/** Semitones for the `combo`-th hit of a combo (1 = first hit, at its usual pitch), up to `notes` notes. */
export function comboPitch(combo: number, notes: number): number {
    const top = Math.max(1, Math.min(PENTATONIC.length, Math.round(notes)))
    const i = Math.min(top - 1, Math.max(0, combo - 1))
    return PENTATONIC[i]
}

/** Whether this combo count is a milestone (every `every` hits). */
export const isMilestone = (combo: number, every: number) => every > 0 && combo > 0 && combo % every === 0

/** What the validated zone asked, to weigh its reward. */
export interface HitZone {
    type: 'click' | 'slide' | 'double'
    first?: 'click' | 'hold'
    big?: boolean
}

/** A bigger move: anything but a plain click (a hold, a slide, a double, the mode's big hold). */
export const isBigMove = (z: HitZone) => !!z.big || z.type !== 'click' || z.first === 'hold'

/** How much more a hit gives than a plain click: 1, plus `bigMoveBoost` for a bigger move, plus `perfectBoost` for a perfect. */
export function hitBoost(z: HitZone, perfect: boolean, R: RewardsCfg = REWARDS_CONFIG): number {
    return 1 + (isBigMove(z) ? R.bigMoveBoost : 0) + (perfect ? R.perfectBoost : 0)
}

/**
 * The score shown, counting up towards `target`: fast first, then slowing down, nearly there after
 * `rollTime` seconds (0 = at once); at least one point a frame, never past it, never below it.
 */
export function rollScore(shown: number, target: number, rollTime: number, dt: number): number {
    if (rollTime <= 0 || shown >= target) return target
    const step = Math.max(1, (target - shown) * Math.min(1, (4 * dt) / rollTime))
    return Math.min(target, shown + step)
}

/**
 * A spring's pop-in, 0 at `t` = 0, then past 1 (the overshoot) and back, settling on 1: how the tier
 * badges appear. `freq` (rad/s) sets how fast it swings, `damp` (1/s) how fast it settles.
 */
export const springPop = (t: number, freq: number, damp: number) => (t <= 0 ? 0 : 1 - Math.exp(-damp * t) * Math.cos(freq * t))

/** `points` shared between `n` milk drops as evenly as whole numbers allow, the bigger shares first; they always add up to `points`. */
export function splitPoints(points: number, n: number): number[] {
    const count = Math.max(1, Math.floor(n)), base = Math.floor(points / count), extra = points - base * count
    return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0))
}
