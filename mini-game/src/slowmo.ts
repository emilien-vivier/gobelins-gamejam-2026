// Slow motion ("heightened senses"), pure logic: no DOM or three.js, so it is tested in slowmo.test.ts.
//
// The idea (industry practice, Max Payne, Superhot, Sekiro): not everything slows the same. The world
// (milk, cow, scenery) slows a lot, the udder a little, the player's hand not at all. A fast ease in with
// a punch, a hold, then a slow ease out; a constant slow-down without curves feels sluggish.

export interface SlowMoTiming {
    /** Seconds (real time) to reach full slow motion. Short, so it lands like a hit. */
    enter: number
    /** Seconds at full slow motion, for a timed slow motion. */
    hold: number
    /** Seconds (real time) to come back to normal speed. Longer, so it fades out. */
    exit: number
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** Fast start, soft landing. */
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3)
/** Soft start and end. */
export const easeInOutSine = (x: number) => (1 - Math.cos(Math.PI * clamp01(x))) / 2

/**
 * How much slow motion there is (0 = normal speed, 1 = full) `t` seconds after it was triggered.
 * With `hold` infinite, it stays at 1 until released (see `releaseTime`).
 */
export function slowMoAmount(t: number, T: SlowMoTiming): number {
    if (t <= 0) return 0
    if (t < T.enter) return easeOutCubic(t / T.enter)
    const out = t - T.enter - T.hold
    if (out <= 0) return 1
    if (out >= T.exit) return 0
    return 1 - easeInOutSine(out / T.exit)
}

/** The time to jump to when slow motion is triggered again while `amount` is still on, so it never pops. */
export function retriggerTime(amount: number, T: SlowMoTiming): number {
    if (amount <= 0) return 0
    if (amount >= 1) return T.enter
    // inverse of easeOutCubic
    return T.enter * (1 - Math.cbrt(1 - amount))
}

/**
 * When a held (endless) slow motion is let go at `amount`: the time to jump to, for the same timing with
 * a `hold` of 0, so its ease out starts from that amount.
 */
export function releaseTime(amount: number, T: SlowMoTiming): number {
    if (amount <= 0) return T.enter + T.exit
    // inverse of 1 - easeInOutSine: amount = (1 + cos(pi u)) / 2
    const u = Math.acos(Math.max(-1, Math.min(1, 2 * amount - 1))) / Math.PI
    return T.enter + u * T.exit
}

/** Speed of one layer (1 = normal) for a slow motion `amount` and the layer's full slow-motion speed. */
export const layerSpeed = (amount: number, slowSpeed: number) => 1 + (slowSpeed - 1) * clamp01(amount)
