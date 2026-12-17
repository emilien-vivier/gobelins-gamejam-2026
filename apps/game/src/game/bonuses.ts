import { BONUS_CONFIG, type BonusCfg } from '../common/gameConfig'

// The bonuses' state machine (Émilien, 2026-12-17: "x10" and "slow-mo", 10 s each). Pure: no DOM,
// no audio, no three.js, so it is tested in tests/bonuses.test.ts (rule T1). The game world
// (objects/bonuses/Bonuses.ts) runs it each frame and shows it.

export type BonusKind = 'x10' | 'slowmo'
export const BONUS_KINDS: BonusKind[] = ['x10', 'slowmo']

export interface BonusState {
    kind: BonusKind | null // the bonus running now, or none
    t: number // seconds (real time, while playing) since it started
    next: BonusKind // the one the next earned bonus gives, in 'alternate' order
}

export type BonusEvent = { type: 'bonusStart'; kind: BonusKind } | { type: 'bonusEnd'; kind: BonusKind }

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

export const createBonus = (): BonusState => ({ kind: null, t: 0, next: 'x10' })

/** Back to no bonus, for a new game; the order starts again with x10. */
export function resetBonus(B: BonusState) {
    B.kind = null
    B.t = 0
    B.next = 'x10'
}

/** Starts `kind` if no bonus runs (never two at once). Returns whether it started. */
export function startBonus(B: BonusState, kind: BonusKind, ev: BonusEvent[] = []): boolean {
    if (B.kind) return false
    B.kind = kind
    B.t = 0
    B.next = kind === 'x10' ? 'slowmo' : 'x10'
    ev.push({ type: 'bonusStart', kind })
    return true
}

/** Ends the running bonus now (a new game, or the debug panel). */
export function stopBonus(B: BonusState, ev: BonusEvent[] = []) {
    if (!B.kind) return
    ev.push({ type: 'bonusEnd', kind: B.kind })
    B.kind = null
    B.t = 0
}

/** Whether a hit that brought the combo to `combo` earns a bonus: every `earnEvery` hits. */
export const earnsBonus = (combo: number, C: BonusCfg = BONUS_CONFIG) =>
    C.on && C.earnEvery > 0 && combo > 0 && combo % C.earnEvery === 0

/** The bonus an earned one gives: in turn, or drawn at random. */
export const earnedKind = (B: BonusState, C: BonusCfg = BONUS_CONFIG, rng: () => number = Math.random): BonusKind =>
    C.order === 'random' ? BONUS_KINDS[Math.floor(rng() * BONUS_KINDS.length) % BONUS_KINDS.length] : B.next

/**
 * One frame. `dt` is real time; `playing` false (title card, pause, tutorial) holds the bonus
 * where it is. `combos` are the combo counts of this frame's validated zones: one that earns a
 * bonus starts the next one, unless one already runs. Returns what started and ended.
 */
export function updateBonus(B: BonusState, dt: number, playing: boolean, combos: number[] = [], C: BonusCfg = BONUS_CONFIG, rng: () => number = Math.random): BonusEvent[] {
    const ev: BonusEvent[] = []
    if (!playing) return ev
    if (B.kind) {
        B.t += dt
        if (B.t >= C.duration) stopBonus(B, ev)
    }
    for (const combo of combos) if (earnsBonus(combo, C)) startBonus(B, earnedKind(B, C, rng), ev)
    return ev
}

/** Seconds left in the running bonus (0 when none). */
export const bonusLeft = (B: BonusState, C: BonusCfg = BONUS_CONFIG) => (B.kind ? Math.max(0, C.duration - B.t) : 0)

/** How visible the bonus is, 0 to 1: fades in at its start and out at its end (icons, sparkles, spiral). */
export function bonusFade(B: BonusState, C: BonusCfg = BONUS_CONFIG): number {
    if (!B.kind) return 0
    const inn = C.fadeIn > 0 ? clamp01(B.t / C.fadeIn) : 1
    const out = C.fadeOut > 0 ? clamp01((C.duration - B.t) / C.fadeOut) : 1
    return Math.min(inn, out)
}

/** Points multiplier of a validated zone now: `multiplier` during x10, otherwise 1. */
export const scoreMultiplier = (B: BonusState, C: BonusCfg = BONUS_CONFIG) => (B.kind === 'x10' ? C.multiplier : 1)

/** Fast start, soft landing. */
const easeOutCubic = (x: number) => 1 - Math.pow(1 - clamp01(x), 3)
/** Soft start and end. */
const easeInOutSine = (x: number) => (1 - Math.cos(Math.PI * clamp01(x))) / 2

/**
 * How much slow motion there is, 0 (normal speed) to 1 (full), from the storybook prototype: a fast
 * ease in with a punch (`slowEnter`), a hold, then a slow ease out (`slowExit`) that ends with the bonus.
 */
export function slowAmount(B: BonusState, C: BonusCfg = BONUS_CONFIG): number {
    if (B.kind !== 'slowmo') return 0
    const t = B.t
    if (t < C.slowEnter) return easeOutCubic(t / C.slowEnter)
    const out = t - (C.duration - C.slowExit)
    if (out <= 0) return 1
    return 1 - easeInOutSine(out / C.slowExit)
}

/** Speed of one layer (1 = normal) for a slow-motion `amount` and the layer's speed at full slow motion. */
export const layerSpeed = (amount: number, slowSpeed: number) => 1 + (slowSpeed - 1) * clamp01(amount)
