import { GAME_CONFIG } from '../common/gameConfig'

// Pure game rules, ported from the 2D prototype. No DOM, no audio, no three.js: the caller
// feeds the controller values and reads the state and the events back (rule T1).

// Endless (Émilien, 2026-12-15): no rounds and no round timer, play as long as you can. A missed or
// failed zone costs a life; the game is over when none is left.
export type Phase = 'idle' | 'tutorial' | 'intro' | 'play' | 'title' | 'over' // title: a mode's title card, the game waits

/**
 * click: bring the ring in, then press. Pressing is only ever needed inside a zone. slide: press at `center`, stay pressed down to `end`, let go there.
 * double: two click zones, `center` then `end`, that only pay once both are validated.
 * Each point is a click or a hold (PointKind).
 */
export type ZoneType = 'click' | 'slide' | 'double'

/**
 * What one point of a zone asks (Émilien's variants, 2026-12-15). click: a new press inside it.
 * hold: a new press inside it, then stay pressed there for GAME_CONFIG.zoneTypes.holdPointTime. A second
 * point is always reached by sliding down from the first one, still pressed: see pointKind.
 * A zone of type click is one point; a slide starts from one; a double links two.
 */
export type PointKind = 'click' | 'hold'

/** How fast a zone was validated (Émilien, 2026-12-17): TIMIDE (slowest), ÇA CHAUFFE, INFATIGABLE (fastest). */
export type Tier = 'timide' | 'chauffe' | 'infatigable'

/** The words on his badges. */
export const TIER_LABEL: Record<Tier, string> = { timide: 'TIMIDE', chauffe: 'ÇA CHAUFFE', infatigable: 'INFATIGABLE' }

/** The speed tier of a zone validated with `left` of its `duration` seconds still to go. Pure, for tests. */
export function speedTier(left: number, duration: number): Tier {
    const T = GAME_CONFIG.tiers, frac = duration > 0 ? Math.max(0, left / duration) : 1
    return frac >= T.infatigableAt ? 'infatigable' : frac >= T.chauffeAt ? 'chauffe' : 'timide'
}

/** The milk a tier adds to a validated zone's base (GAME_CONFIG.tiers). */
export function tierBonus(tier: Tier): number {
    const T = GAME_CONFIG.tiers
    return tier === 'infatigable' ? T.infatigableBonus : tier === 'chauffe' ? T.chauffeBonus : T.timideBonus
}

/**
 * The INFATIGABLE streak's multiplier after `streak` INFATIGABLE in a row (Émilien, 2026-12-17): 1
 * before GAME_CONFIG.tiers.streakFrom, then streakStart, plus streakStep every streakEvery more, up to streakMax.
 * Rounded to a tenth of a step so 1.3 + 0.1 shows 1.4, not 1.4000000000000001. Pure, for tests.
 */
export function streakMultiplier(streak: number): number {
    const T = GAME_CONFIG.tiers
    if (streak < T.streakFrom) return 1
    const steps = Math.floor((streak - T.streakFrom) / Math.max(1, T.streakEvery))
    return Math.min(T.streakMax, Math.round((T.streakStart + T.streakStep * steps) * 100) / 100)
}

export type GameEvent =
    | { type: 'start' }
    | { type: 'zoneStep' } // a slide has started, or the first half of a double is validated
    // points scored, at this teat height; perfect = the INFATIGABLE tier (kept for the effects that weigh it)
    // streak: the INFATIGABLE streak's multiplier on these points (1 = none, no badge)
    | { type: 'zoneHit'; perfect: boolean; tier: Tier; streak: number; combo: number; points: number; at: number }
    | { type: 'zoneDirty'; lostCombo: boolean }
    | { type: 'zoneMiss'; lostCombo: boolean }
    | { type: 'stressUp'; stress: number }
    | { type: 'lose' } // no life left: game over
    | { type: 'tutorialDone' } // every variant was shown and done once
    | { type: 'modeUp'; mode: number } // a mode ended (its big hold): the next one's title card starts

export interface ZoneSpec {
    type: ZoneType
    center: number
    end: number // second point of a slide or a double; same as `center` for a click
    first?: PointKind // the point at `center` (default click)
    second?: PointKind // a double's point at `end` (default click)
}

export interface Zone extends ZoneSpec {
    stage: 0 | 1 // 1 = the first point is done, `end` is the one to reach
    prev: number // where the ring was expected to come from
    next: ZoneSpec // preview of the following zone
    half: number
    duration: number
    left: number
    held: number // seconds pressed in the hold point to reach now
    big?: boolean // the big hold that ends a mode
}

export interface Float {
    text: string
    good: boolean
    life: number
}

export interface State {
    phase: Phase
    t: number
    level: number // whole difficulty level, for the logs
    diff: number // difficulty, rising smoothly with the time survived
    mode: number // 0 easy, 1 medium, 2 hard, 3 "La laitière" (Émilien's modes, with their backgrounds)
    elapsed: number // seconds survived in this game
    score: number
    best: number
    bestTime: number
    milk: number // milk collected in this game; the score follows it
    stress: number // the cow's stress, 0 and up; past GAME_CONFIG.stress.limit the game is lost
    shake: number
    // Extra tolerance round every point, as a share of the run: the milking ring's half height, unseen
    // by the player (Émilien, 2026-12-17). The world sets it each frame; 0 in the simulations.
    grace: number
    flow: number
    jet: number // seconds of milk jet left after a validated zone
    combo: number
    streak: number // INFATIGABLE in a row; anything else (another tier, a miss, a failure) sets it back to 0
    squeezed: boolean // pressed or not, with a margin so a noisy sensor cannot flicker
    floats: Float[]
    zone: Zone
    tutorial: number // the tutorial's step: the variant shown now
    // smoothed controller
    pos: number
    press: number
    vel: number
}

export interface Controls {
    pos: number // target ring position 0..1
    press: number // target pressure 0..1
    serial: boolean // a real controller drives it (faster smoothing)
}

type Rng = () => number
const rnd = (rng: Rng, a: number, b: number) => a + rng() * (b - a)

export function createState(): State {
    return {
        phase: 'idle', t: 0, level: 0, diff: 0, mode: 0, elapsed: 0, score: 0, best: 0, bestTime: 0,
        milk: 0, stress: 0, shake: 0, grace: 0, flow: 0, jet: 0, combo: 0, streak: 0,
        squeezed: false, floats: [], tutorial: 0,
        zone: { type: 'click', center: 0.7, end: 0.7, stage: 0, prev: 0, next: { type: 'click', center: 0.3, end: 0.3 }, half: 0.1, duration: 1.2, left: 1.2, held: 0, first: 'click', second: 'click' },
        pos: 0, press: 0, vel: 0,
    }
}

export const comboMultiplier = (combo: number) => 1 + GAME_CONFIG.milk.comboStep * Math.min(GAME_CONFIG.milk.comboMax, combo)

/** A box centre anywhere on the teat, at least `minGap` away from the previous one. */
export function pickCenter(from: number, rng: Rng): number {
    const z = GAME_CONFIG.zone
    let c = 0
    for (let i = 0; i < 40; i++) {
        c = rnd(rng, z.centerMin, z.centerMax)
        if (Math.abs(c - from) >= z.minGap) break
    }
    return c
}

const click = (center: number): ZoneSpec => ({ type: 'click', center, end: center, first: 'click', second: 'click' })
const plainPoints = { first: 'click', second: 'click' } as const

/**
 * The kind of the point to reach now, or undefined during a run down that ends by letting go.
 * Linked zones are all slides (Émilien, 2026-12-15): from the first point you stay pressed down to
 * the second. A slide ends by letting go at its tip; a double ending on a click ends with a new click
 * there (let go inside it, press again); a double ending on a hold ends by holding there.
 */
export function pointKind(Z: Zone): PointKind | undefined {
    if (Z.stage === 0) return Z.first ?? 'click'
    return Z.type === 'double' ? Z.second ?? 'click' : undefined
}

/** Half height of the area where a slide ends by letting go. */
export const endHalf = (Z: Zone) => Z.half * GAME_CONFIG.zoneTypes.slideEndTolerance
/** Whether the ring is close enough to a point at `at` whose zone spans `half` either side: the zone plus the ring's grace. */
export const near = (S: State, at: number, half: number) => Math.abs(S.pos - at) < half + S.grace

/**
 * The six variants, and when each comes in: `rank` 0 from the start, then one new move every
 * `variants.unlockEvery` seconds, in the order of Émilien's difficulty sheet (2026-12-15): click,
 * slide click, hold; slide hold; double click-hold; hold to hold. No tiers (Émilien, 2026-12-16).
 */
export type Variant = 'click' | 'slideClick' | 'hold' | 'slideHold' | 'clickHold' | 'holdHold'
export const VARIANTS: Record<Variant, { type: ZoneType; first: PointKind; second: PointKind; rank: number }> = {
    click: { type: 'click', first: 'click', second: 'click', rank: 0 },
    slideClick: { type: 'slide', first: 'click', second: 'click', rank: 0 },
    hold: { type: 'click', first: 'hold', second: 'click', rank: 0 },
    slideHold: { type: 'slide', first: 'hold', second: 'click', rank: 1 },
    clickHold: { type: 'double', first: 'click', second: 'hold', rank: 2 },
    holdHold: { type: 'double', first: 'hold', second: 'hold', rank: 3 },
}

/**
 * Each variant's weight after `elapsed` seconds survived: 0 before it comes in, then it fades in
 * to its base weight over `fadeIn` seconds and keeps growing by `growPerLevel` per `levelTime`
 * (up to `growMax` times). Smooth: the longer you last, the more of the harder moves come.
 */
export function variantWeights(elapsed: number): Record<Variant, number> {
    const V = GAME_CONFIG.variants
    const out = {} as Record<Variant, number>
    for (const v of Object.keys(VARIANTS) as Variant[]) {
        const rank = VARIANTS[v].rank, since = elapsed - rank * V.unlockEvery
        if (rank === 0) out[v] = V[v]
        else if (since <= 0) out[v] = 0
        else out[v] = V[v] * Math.min(V.growMax, Math.min(1, since / V.fadeIn) + V.growPerLevel * since / GAME_CONFIG.endless.levelTime)
    }
    return out
}

/** The zone after one that ends at `from`: its variant by weight after `elapsed` s survived, then a place for it. Links go down the teat. */
export function pickZone(from: number, rng: Rng, elapsed = 0): ZoneSpec {
    const z = GAME_CONFIG.zone, T = GAME_CONFIG.zoneTypes, weights = variantWeights(elapsed)
    const total = Object.values(weights).reduce((a, b) => a + b, 0)
    let roll = rng() * total, variant: Variant = 'click'
    for (const v of Object.keys(weights) as Variant[]) {
        if (weights[v] <= 0) continue
        variant = v
        if ((roll -= weights[v]) < 0) break
    }
    const { type, first, second } = VARIANTS[variant]
    if (type !== 'click') {
        // The length first, at random between linkMin and linkMax (Émilien, 2026-12-16: longer, random
        // slides), then a place on the teat that fits it, so long slides are as likely as short ones.
        for (let i = 0; i < 40; i++) {
            const length = rnd(rng, T.linkMin, Math.min(T.linkMax, z.centerMax - z.centerMin))
            const center = rnd(rng, z.centerMin, z.centerMax - length)
            if (Math.abs(center - from) < z.minGap) continue
            return { type, center, end: center + length, first, second }
        }
    }
    return { ...click(pickCenter(from, rng)), first, second }
}

/** The height to reach now. */
export const zoneAim = (Z: Zone) => (Z.stage === 1 ? Z.end : Z.center)

function setZone(S: State, extra: number) {
    const z = GAME_CONFIG.zone, Z = S.zone
    Z.half = Math.max(z.halfMin, z.halfBase - z.halfPerLevel * S.diff) * (Z.big ? GAME_CONFIG.modes.bigHalf : 1)
    // The time limit is only to reach the first point: after it, the slide goes at the player's pace (Émilien).
    Z.duration = Math.max(z.durMin, z.durBase + z.durPerDistance * Math.abs(Z.center - Z.prev) - z.durPerLevel * S.diff) + extra
    Z.stage = 0
    Z.held = 0
    if (Z.big) Z.duration = GAME_CONFIG.modes.bigDuration
    Z.left = Z.duration
}

/** The mode a difficulty belongs to (Émilien's four modes). Pure, for tests. */
export function modeFor(diff: number): number {
    const m = GAME_CONFIG.modes
    return diff >= m.milkmaidAt ? 3 : diff >= m.hardAt ? 2 : diff >= m.mediumAt ? 1 : 0
}

/** Seconds to hold the hold point to reach now. */
export const holdTimeOf = (Z: Zone) => (Z.big ? GAME_CONFIG.modes.bigHoldTime : GAME_CONFIG.zoneTypes.holdPointTime)

function initZones(S: State, rng: Rng) {
    S.zone.prev = 0
    Object.assign(S.zone, click(rnd(rng, 0.45, 0.9)))
    S.zone.next = pickZone(S.zone.end, rng, S.elapsed)
    setZone(S, GAME_CONFIG.zone.firstExtra)
}

function advanceZone(S: State, rng: Rng) {
    S.zone.prev = S.zone.type === 'click' ? S.zone.center : S.zone.end
    // The mode is over: a big hold in the middle of the teat ends it; the planned zone comes after.
    if (S.phase === 'play' && modeFor(S.diff) > S.mode && !S.zone.big) {
        Object.assign(S.zone, { type: 'click', center: 0.5, end: 0.5, first: 'hold', second: 'click', big: true })
        setZone(S, 0)
        return
    }
    S.zone.big = false
    Object.assign(S.zone, plainPoints, S.zone.next)
    S.zone.next = pickZone(S.zone.type === 'click' ? S.zone.center : S.zone.end, rng, S.elapsed)
    setZone(S, 0)
}

/** One given zone on its own, with fresh milk, combo and timer: for the storybook page. */
export function practiceZone(S: State, spec: ZoneSpec) {
    Object.assign(S, { phase: 'play', milk: 0, combo: 0, streak: 0, stress: 0, jet: 0, level: 0, diff: 0, mode: 0 })
    S.zone.prev = 0
    S.zone.big = false
    Object.assign(S.zone, plainPoints, spec)
    setZone(S, 0)
}

/**
 * A validated zone pays (Émilien, 2026-12-17): its speed tier's milk (the faster, the more), times
 * `times` (the combo and the move's reward), times the INFATIGABLE streak's multiplier. The points
 * pop as the tier's badge, whose milk drops dive into the score (the HUD).
 */
function scoreHit(S: State, times: number, ev: GameEvent[]) {
    const Z = S.zone, tier = speedTier(Z.left, Z.duration)
    S.streak = tier === 'infatigable' ? S.streak + 1 : 0
    const streak = streakMultiplier(S.streak)
    S.milk += (GAME_CONFIG.zone.okMilk + tierBonus(tier)) * times * streak
    S.combo++
    const score = Math.round(S.milk * GAME_CONFIG.endless.pointsPerMilk)
    ev.push({ type: 'zoneHit', perfect: tier === 'infatigable', tier, streak, combo: S.combo, points: score - S.score, at: zoneAim(Z) })
    S.score = score
    S.jet = GAME_CONFIG.milk.jetTime
}

/** First point done: the second one is now the target. */
function stepZone(S: State, ev: GameEvent[]) {
    S.zone.stage = 1
    S.zone.prev = S.zone.center
    S.zone.held = 0
    ev.push({ type: 'zoneStep' })
}

/** Follows the pressure in the current zone. Returns the result, if any. */
function updateZone(S: State, wasSqueezed: boolean, ev: GameEvent[], dt: number): 'done' | 'failed' | null {
    const Z = S.zone, T = GAME_CONFIG.zoneTypes
    // A real press inside the zone: arriving already pressed does not count.
    const inside = near(S, zoneAim(Z), Z.half)
    const pressedIn = S.squeezed && !wasSqueezed && inside
    const kind = pointKind(Z)
    if (kind) {
        let reached: boolean
        const slidIn = Z.stage === 1
        // No letting go on the way down; a hold at the end is not let go before it is full either.
        // A click at the end is a new click (Émilien): let go inside it, then press again.
        if (slidIn && !S.squeezed && (kind === 'hold' || !inside)) return 'failed'
        if (kind === 'click') reached = pressedIn
        else {
            // A hold starts with a new press inside, then counts while pressed there; it drains when let go.
            // The hold at the end of a run down is reached still pressed: no new press.
            if (S.squeezed && inside && (Z.held > 0 || pressedIn || slidIn)) Z.held += dt
            else Z.held = Math.max(0, Z.held - dt * T.holdPointDrain)
            reached = Z.held >= holdTimeOf(Z)
        }
        if (!reached) return null
        if (Z.type === 'click' || Z.stage === 1) return 'done'
        stepZone(S, ev)
        return null
    }
    if (S.squeezed) return null
    if (near(S, Z.end, endHalf(Z))) return 'done'
    return 'failed'
}

const addFloat = (S: State, text: string, good: boolean) => S.floats.push({ text, good, life: 0.9 })

/**
 * The tutorial (Émilien, 2026-12-15): before the first game, each variant comes once, in this
 * order, with no time limit and no life to lose. A failed try shakes and comes back.
 */
export const TUTORIAL: { name: string; spec: ZoneSpec }[] = [
    { name: 'Click', spec: { type: 'click', center: 0.5, end: 0.5, first: 'click' } },
    { name: 'Hold', spec: { type: 'click', center: 0.45, end: 0.45, first: 'hold' } },
    { name: 'Slide', spec: { type: 'slide', center: 0.25, end: 0.7, first: 'click' } },
    { name: 'Hold, then slide', spec: { type: 'slide', center: 0.25, end: 0.7, first: 'hold' } },
    { name: 'Click, slide, hold', spec: { type: 'double', center: 0.25, end: 0.7, first: 'click', second: 'hold' } },
    { name: 'Hold, slide, hold', spec: { type: 'double', center: 0.25, end: 0.7, first: 'hold', second: 'hold' } },
]

export function startTutorial(S: State) {
    Object.assign(S, { phase: 'tutorial', tutorial: 0, milk: 0, combo: 0, streak: 0, stress: 0, jet: 0, level: 0, diff: 0, mode: 0, elapsed: 0, score: 0 })
    S.zone.big = false
    S.floats.length = 0
    tutorialZone(S)
}

function tutorialZone(S: State) {
    S.zone.prev = 0
    Object.assign(S.zone, plainPoints, TUTORIAL[S.tutorial].spec)
    setZone(S, 0)
}

/** A new endless game: a calm cow, level 0, no milk. */
export function resetGame(S: State, rng: Rng = Math.random): GameEvent[] {
    const ev: GameEvent[] = []
    Object.assign(S, {
        level: 0, diff: 0, mode: 0, elapsed: 0, score: 0, stress: 0, milk: 0, flow: 0, jet: 0,
        phase: 'intro', t: 0, combo: 0, streak: 0,
    })
    S.zone.big = false
    S.floats.length = 0
    initZones(S, rng)
    ev.push({ type: 'start' })
    return ev
}

/** How full the bucket looks (and how high the milk stream sounds): it fills over `bucketMilk`, then stays full. */
export const bucketFill = (milk: number) => Math.min(1, Math.max(0, milk / GAME_CONFIG.endless.bucketMilk))

/**
 * The difficulty after `elapsed` seconds survived: it rises smoothly, one level's worth every
 * `levelTime`, up to `levelMax` (Émilien: progressive, no step, no announcement).
 */
export const difficultyAt = (elapsed: number) => Math.min(GAME_CONFIG.endless.levelMax, elapsed / GAME_CONFIG.endless.levelTime)
/** The whole level, for the logs and the analysis. */
export const levelAt = (elapsed: number) => Math.floor(difficultyAt(elapsed))

/** A missed or failed zone stresses the cow; past the limit, the game is lost (Émilien). */
function stressCow(S: State, ev: GameEvent[]) {
    S.score = Math.round(S.milk * GAME_CONFIG.endless.pointsPerMilk)
    S.stress += GAME_CONFIG.stress.perMiss
    S.shake = Math.max(S.shake, 0.5)
    ev.push({ type: 'stressUp', stress: S.stress })
    if (S.stress <= GAME_CONFIG.stress.limit) return
    S.best = Math.max(S.best, S.score)
    S.bestTime = Math.max(S.bestTime, S.elapsed)
    S.phase = 'over'
    S.t = 0
    ev.push({ type: 'lose' })
}

/** Advances the game by `dt` seconds and returns what happened (for sound and effects). */
export function update(S: State, c: Controls, dt: number, rng: Rng = Math.random): GameEvent[] {
    const ev: GameEvent[] = []
    const I = GAME_CONFIG.input, M = GAME_CONFIG.milk
    const prev = S.pos
    S.pos += (c.pos - S.pos) * Math.min(1, dt * I.posRate)
    const rate = c.serial ? I.pressRateSerial : c.press > 0 ? I.pressRateDown : I.pressRateUp
    S.press += (c.press - S.press) * Math.min(1, dt * rate)
    S.vel += ((S.pos - prev) / dt - S.vel) * Math.min(1, dt * I.velRate)
    const q = S.press, vs = S.vel
    const wasSqueezed = S.squeezed
    // Pressed or not follows the controller itself, not the smoothed pressure: the smoothing made a
    // press count a few frames late, which delayed the start of a hold (Émilien). The two
    // thresholds still keep a noisy sensor from flickering.
    S.squeezed = c.press > (wasSqueezed ? GAME_CONFIG.zoneTypes.pressOff : GAME_CONFIG.zoneTypes.pressOn)

    S.t += dt
    S.shake = Math.max(0, S.shake - dt * 2.5)
    let flow = 0

    if (S.phase === 'intro') {
        if (S.t > GAME_CONFIG.endless.introTime) { S.phase = 'play'; S.t = 0 }
    } else if (S.phase === 'title') {
        // The title card: time, difficulty and stress wait; then the zone planned before the big hold.
        if (S.t > GAME_CONFIG.modes.titleTime) {
            S.phase = 'play'
            S.t = 0
            advanceZone(S, rng)
        }
    } else if (S.phase === 'tutorial') {
        // No timer or life here: only the gesture counts, as many tries as needed.
        const result = updateZone(S, wasSqueezed, ev, dt)
        if (result === 'failed') {
            ev.push({ type: 'zoneDirty', lostCombo: false })
            addFloat(S, 'TRY AGAIN', false)
            tutorialZone(S)
        } else if (result === 'done') {
            ev.push({ type: 'zoneHit', perfect: false, tier: 'timide', streak: 1, combo: 0, points: 0, at: zoneAim(S.zone) })
            addFloat(S, 'WELL DONE', true)
            S.jet = M.jetTime
            if (++S.tutorial >= TUTORIAL.length) ev.push({ type: 'tutorialDone' })
            else tutorialZone(S)
        }
    } else if (S.phase === 'play') {
        S.elapsed += dt
        // No tiers and no transition: the difficulty just keeps rising (Émilien).
        S.diff = difficultyAt(S.elapsed)
        S.level = Math.floor(S.diff)
        const d = S.pos - prev
        const mult = comboMultiplier(S.combo)
        const Zo = S.zone
        const sliding = Zo.type !== 'click' && Zo.stage === 1
        // Going down pressed only gives milk during a slide, where it is asked for.
        if (sliding && q > M.pressMin && vs > M.velMin && d > 0) {
            const sp = Math.max(M.speedMin, Math.min(M.speedMax, vs / M.speedDiv))
            const g = d * q * sp * mult
            S.milk += g
            flow = g / dt
        }
        S.stress = Math.max(0, S.stress - dt * GAME_CONFIG.stress.decay)

        // The time limit is only to reach the first point (Émilien): it stops once a hold point is pressed
        // (only the hold counts) and once the first point is done (the slide goes at the player's pace).
        if (Zo.held === 0 && Zo.stage === 0) Zo.left -= dt
        const result = updateZone(S, wasSqueezed, ev, dt)
        if (Zo.big && (result || Zo.left <= 0)) {
            // The big hold that ends a mode: done, it pays like a bigger zone; missed, it costs no stress
            // and keeps the combo (Claude's choice, to confirm). Either way the next mode's title comes.
            if (result === 'done') {
                // Its tier too comes from how fast its hold was started (was always the full bonus before the tiers).
                scoreHit(S, mult * GAME_CONFIG.modes.bigReward, ev)
            } else {
                ev.push({ type: 'zoneMiss', lostCombo: false })
                S.streak = 0 // a miss ends the INFATIGABLE streak, even here (Claude's choice, to confirm)
            }
            S.mode = Math.min(3, S.mode + 1)
            ev.push({ type: 'modeUp', mode: S.mode })
            S.phase = 'title'
            S.t = 0
        } else if (result === 'failed') {
            ev.push({ type: 'zoneDirty', lostCombo: S.combo > 0 })
            S.combo = 0
            S.streak = 0
            addFloat(S, pointKind(Zo) === 'hold' ? 'HOLD UNTIL FULL' : 'LET GO AT THE END', false)
            advanceZone(S, rng)
            stressCow(S, ev)
        } else if (result === 'done') {
            const reward = Zo.type === 'slide' ? GAME_CONFIG.zoneTypes.slideReward : Zo.type === 'double' ? GAME_CONFIG.zoneTypes.doubleReward : 1
            scoreHit(S, mult * reward, ev)
            S.shake = Math.max(S.shake, 0.25)
            advanceZone(S, rng)
        } else if (Zo.left <= 0) {
            ev.push({ type: 'zoneMiss', lostCombo: S.combo > 0 })
            S.combo = 0
            S.streak = 0
            addFloat(S, 'MISSED', false)
            advanceZone(S, rng)
            stressCow(S, ev)
        }

        S.score = Math.round(S.milk * GAME_CONFIG.endless.pointsPerMilk)
    }

    for (let i = S.floats.length - 1; i >= 0; i--) {
        S.floats[i].life -= dt
        if (S.floats[i].life <= 0) S.floats.splice(i, 1)
    }
    S.jet = Math.max(0, S.jet - dt)
    if (S.jet > 0) flow = Math.max(flow, M.jetFlow)
    S.flow += (flow - S.flow) * Math.min(1, dt * 25)
    return ev
}
