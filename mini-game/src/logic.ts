import { CFG } from './config'

// Pure game rules, ported from the 2D prototype. No DOM, no audio, no three.js: the caller
// feeds the controller values and reads the state and the events back (rule T1).

// Endless (Émilien, 2026-12-15): no rounds and no round timer, play as long as you can. A missed or
// failed zone costs a life; the game is over when none is left.
export type Phase = 'idle' | 'tutorial' | 'intro' | 'play' | 'over'
export type KickPhase = 0 | 1 | 2 // 0 none, 1 warning, 2 the hoof lands

/**
 * click: bring the ring in, then press. Pressing is only ever needed inside a zone. slide: press at `center`, stay pressed down to `end`, let go there.
 * double: two click zones, `center` then `end`, that only pay once both are validated.
 * Each point is a click or a hold (PointKind).
 */
export type ZoneType = 'click' | 'slide' | 'double'

/**
 * What one point of a zone asks (Émilien's variants, 2026-12-15). click: a new press inside it.
 * hold: a new press inside it, then stay pressed there for CFG.zoneTypes.holdPointTime. A second
 * point is always reached by sliding down from the first one, still pressed: see pointKind.
 * A zone of type click is one point; a slide starts from one; a double links two.
 */
export type PointKind = 'click' | 'hold'

export type GameEvent =
    | { type: 'start' }
    | { type: 'zoneStep' } // a slide has started, or the first half of a double is validated
    | { type: 'levelUp' }
    | { type: 'zoneHit'; perfect: boolean; combo: number }
    | { type: 'zoneDirty'; lostCombo: boolean }
    | { type: 'zoneMiss'; lostCombo: boolean }
    | { type: 'kickWarn' }
    | { type: 'kickLand' }
    | { type: 'kickHit' }
    | { type: 'tantrum' }
    | { type: 'lifeLost'; lives: number }
    | { type: 'lose' } // no life left: game over
    | { type: 'tutorialDone' } // every variant was shown and done once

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
}

export interface Float {
    text: string
    good: boolean
    life: number
}

export interface State {
    phase: Phase
    t: number
    level: number // difficulty, from the time survived
    elapsed: number // seconds survived in this game
    score: number
    best: number
    bestTime: number
    lives: number
    milk: number // milk collected in this game; the score follows it
    agit: number
    shake: number
    msg: string
    msgLife: number
    flow: number
    jet: number // seconds of milk jet left after a validated zone
    combo: number
    kick: KickPhase
    kickT: number
    nextKick: number
    kickHit: boolean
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
        phase: 'idle', t: 0, level: 0, elapsed: 0, score: 0, best: 0, bestTime: 0, lives: CFG.endless.lives,
        milk: 0, agit: 0, shake: 0, msg: '', msgLife: 0, flow: 0, jet: 0, combo: 0,
        kick: 0, kickT: 0, nextKick: 2, kickHit: false, squeezed: false, floats: [], tutorial: 0,
        zone: { type: 'click', center: 0.7, end: 0.7, stage: 0, prev: 0, next: { type: 'click', center: 0.3, end: 0.3 }, half: 0.1, duration: 1.2, left: 1.2, held: 0, first: 'click', second: 'click' },
        pos: 0, press: 0, vel: 0,
    }
}

export const comboMultiplier = (combo: number) => 1 + CFG.milk.comboStep * Math.min(CFG.milk.comboMax, combo)

/** A box centre anywhere on the teat, at least `minGap` away from the previous one. */
export function pickCenter(from: number, rng: Rng): number {
    const z = CFG.zone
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
export const endHalf = (Z: Zone) => Z.half * CFG.zoneTypes.slideEndTolerance

/**
 * The six variants and the difficulty tier that brings each in (Émilien's sheet, 2026-12-15):
 * Easy = click, slide click, hold; Medium adds slide hold; Hard adds double click-hold;
 * the Milkmaid adds hold to hold. A variant's weight is in CFG.variants.
 */
export type Variant = 'click' | 'slideClick' | 'hold' | 'slideHold' | 'clickHold' | 'holdHold'
export const VARIANTS: Record<Variant, { type: ZoneType; first: PointKind; second: PointKind; tier: number }> = {
    click: { type: 'click', first: 'click', second: 'click', tier: 0 },
    slideClick: { type: 'slide', first: 'click', second: 'click', tier: 0 },
    hold: { type: 'click', first: 'hold', second: 'click', tier: 0 },
    slideHold: { type: 'slide', first: 'hold', second: 'click', tier: 1 },
    clickHold: { type: 'double', first: 'click', second: 'hold', tier: 2 },
    holdHold: { type: 'double', first: 'hold', second: 'hold', tier: 3 },
}
export const TIERS = ['EASY', 'MEDIUM', 'HARD', 'MILKMAID']

/** The level each tier starts at. */
const tierStarts = () => [0, CFG.tiers.mediumLevel, CFG.tiers.hardLevel, CFG.tiers.milkmaidLevel]

/** The difficulty tier at a level: 0 Easy, 1 Medium, 2 Hard, 3 Milkmaid. */
export const tierAt = (level: number) => tierStarts().filter((start) => level >= start).length - 1

/**
 * Each variant's weight at a level: 0 before its tier, then its base weight, which grows by
 * `growPerLevel` (up to `growMax` times) for every level since it came in. So the longer you
 * last, the more of the harder variants come.
 */
export function variantWeights(level: number): Record<Variant, number> {
    const V = CFG.variants, starts = tierStarts()
    const out = {} as Record<Variant, number>
    for (const v of Object.keys(VARIANTS) as Variant[]) {
        const tier = VARIANTS[v].tier, since = level - starts[tier]
        out[v] = since < 0 ? 0 : V[v] * (tier === 0 ? 1 : Math.min(V.growMax, 1 + V.growPerLevel * since))
    }
    return out
}

/** The zone after one that ends at `from`: its variant by weight at this level, then a place for it. Links go down the teat. */
export function pickZone(from: number, rng: Rng, level = 0): ZoneSpec {
    const z = CFG.zone, T = CFG.zoneTypes, weights = variantWeights(level)
    const total = Object.values(weights).reduce((a, b) => a + b, 0)
    let roll = rng() * total, variant: Variant = 'click'
    for (const v of Object.keys(weights) as Variant[]) {
        if (weights[v] <= 0) continue
        variant = v
        if ((roll -= weights[v]) < 0) break
    }
    const { type, first, second } = VARIANTS[variant]
    if (type !== 'click') {
        for (let i = 0; i < 40; i++) {
            const center = rnd(rng, z.centerMin, z.centerMax - T.linkMin)
            if (Math.abs(center - from) < z.minGap) continue
            return { type, center, end: rnd(rng, center + T.linkMin, Math.min(z.centerMax, center + T.linkMax)), first, second }
        }
    }
    return { ...click(pickCenter(from, rng)), first, second }
}

/** The height to reach now. */
export const zoneAim = (Z: Zone) => (Z.stage === 1 ? Z.end : Z.center)

function setZone(S: State, extra: number) {
    const z = CFG.zone, Z = S.zone
    Z.half = Math.max(z.halfMin, z.halfBase - z.halfPerLevel * S.level)
    // The time limit is only to reach the first point: after it, the slide goes at the player's pace (Émilien).
    Z.duration = Math.max(z.durMin, z.durBase + z.durPerDistance * Math.abs(Z.center - Z.prev) - z.durPerLevel * S.level) + extra
    Z.stage = 0
    Z.held = 0
    Z.left = Z.duration
}

function initZones(S: State, rng: Rng) {
    S.zone.prev = 0
    Object.assign(S.zone, click(rnd(rng, 0.45, 0.9)))
    S.zone.next = pickZone(S.zone.end, rng, S.level)
    setZone(S, CFG.zone.firstExtra)
}

function advanceZone(S: State, rng: Rng) {
    S.zone.prev = S.zone.type === 'click' ? S.zone.center : S.zone.end
    Object.assign(S.zone, plainPoints, S.zone.next)
    S.zone.next = pickZone(S.zone.type === 'click' ? S.zone.center : S.zone.end, rng, S.level)
    setZone(S, 0)
}

/** One given zone on its own, with fresh milk, combo and timer: for the storybook page. */
export function practiceZone(S: State, spec: ZoneSpec) {
    Object.assign(S, { phase: 'play', milk: 0, combo: 0, agit: 0, jet: 0, kick: 0, level: 0 })
    S.zone.prev = 0
    Object.assign(S.zone, plainPoints, spec)
    setZone(S, 0)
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
    const Z = S.zone, T = CFG.zoneTypes
    // A real press inside the zone: arriving already pressed does not count.
    const inside = Math.abs(S.pos - zoneAim(Z)) < Z.half
    const pressedIn = S.squeezed && !wasSqueezed && inside
    const kind = pointKind(Z)
    if (kind) {
        let reached: boolean
        const slidIn = Z.stage === 1
        // No letting go on the way down; a hold at the end is not let go before it is full either.
        // A click at the end is a new click (Émilien): let go inside it, then press again.
        if (slidIn && !S.squeezed && (kind === 'hold' || !inside)) {
            if (S.kick === 0) return 'failed'
            Z.stage = 0 // let go for a hoof: start again
            Z.held = 0
            return null
        }
        // No run down starts while a hoof is coming.
        if (kind === 'click') reached = pressedIn && S.kick !== 2 && (Z.type === 'click' || S.kick === 0)
        else {
            // A hold starts with a new press inside, then counts while pressed there; it drains when let go.
            // The hold at the end of a run down is reached still pressed: no new press.
            if (S.squeezed && inside && S.kick !== 2 && (Z.held > 0 || pressedIn || slidIn)) Z.held += dt
            else Z.held = Math.max(0, Z.held - dt * T.holdPointDrain)
            reached = Z.held >= T.holdPointTime
        }
        if (!reached) return null
        if (Z.type === 'click' || Z.stage === 1) return 'done'
        stepZone(S, ev)
        return null
    }
    if (S.squeezed) return null
    if (Math.abs(S.pos - Z.end) < endHalf(Z)) return 'done'
    if (S.kick === 0) return 'failed'
    Z.stage = 0 // let go for a hoof: not a mistake, start the slide again
    return null
}

const addFloat = (S: State, text: string, good: boolean) => S.floats.push({ text, good, life: 0.9 })

/**
 * The tutorial (Émilien, 2026-12-15): before the first game, each variant comes once, in this
 * order, with no time limit, no hoof and no life to lose. A failed try shakes and comes back.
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
    Object.assign(S, { phase: 'tutorial', tutorial: 0, milk: 0, combo: 0, agit: 0, jet: 0, kick: 0, level: 0, elapsed: 0, score: 0, lives: CFG.endless.lives })
    S.floats.length = 0
    tutorialZone(S)
}

function tutorialZone(S: State) {
    S.zone.prev = 0
    Object.assign(S.zone, plainPoints, TUTORIAL[S.tutorial].spec)
    setZone(S, 0)
}

/** A new endless game: full lives, level 0, no milk. */
export function resetGame(S: State, rng: Rng = Math.random): GameEvent[] {
    const ev: GameEvent[] = []
    const k = CFG.kick
    Object.assign(S, {
        level: 0, elapsed: 0, score: 0, lives: CFG.endless.lives, milk: 0, agit: 0, flow: 0, jet: 0,
        phase: 'intro', t: 0, combo: 0, kick: 0, kickHit: false,
    })
    S.floats.length = 0
    initZones(S, rng)
    S.nextKick = k.firstGapMin + k.firstGapExtra + rng() * k.gapRand
    ev.push({ type: 'start' })
    return ev
}

/** How full the bucket looks (and how high the milk stream sounds): it fills over `bucketMilk`, then stays full. */
export const bucketFill = (milk: number) => Math.min(1, Math.max(0, milk / CFG.endless.bucketMilk))

/** The difficulty after `elapsed` seconds survived: one level every `levelTime`, up to `levelMax`. */
export const levelAt = (elapsed: number) => Math.min(CFG.endless.levelMax, Math.floor(elapsed / CFG.endless.levelTime))

/** A missed or failed zone: one life less, and the end of the game at zero. */
function loseLife(S: State, ev: GameEvent[]) {
    S.score = Math.round(S.milk * CFG.endless.pointsPerMilk)
    S.lives--
    S.shake = Math.max(S.shake, 0.5)
    ev.push({ type: 'lifeLost', lives: S.lives })
    if (S.lives > 0) return
    S.lives = 0
    S.best = Math.max(S.best, S.score)
    S.bestTime = Math.max(S.bestTime, S.elapsed)
    S.phase = 'over'
    S.t = 0
    S.kick = 0
    ev.push({ type: 'lose' })
}

/** Advances the game by `dt` seconds and returns what happened (for sound and effects). */
export function update(S: State, c: Controls, dt: number, rng: Rng = Math.random): GameEvent[] {
    const ev: GameEvent[] = []
    const I = CFG.input, M = CFG.milk, A = CFG.agitation, Z = CFG.zone, K = CFG.kick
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
    S.squeezed = c.press > (wasSqueezed ? CFG.zoneTypes.pressOff : CFG.zoneTypes.pressOn)

    S.t += dt
    S.shake = Math.max(0, S.shake - dt * 2.5)
    S.msgLife = Math.max(0, S.msgLife - dt)
    let flow = 0

    if (S.phase === 'intro') {
        if (S.t > CFG.endless.introTime) { S.phase = 'play'; S.t = 0 }
    } else if (S.phase === 'tutorial') {
        // No timer, hoof or life here: only the gesture counts, as many tries as needed.
        const result = updateZone(S, wasSqueezed, ev, dt)
        if (result === 'failed') {
            ev.push({ type: 'zoneDirty', lostCombo: false })
            addFloat(S, 'TRY AGAIN', false)
            tutorialZone(S)
        } else if (result === 'done') {
            ev.push({ type: 'zoneHit', perfect: false, combo: 0 })
            addFloat(S, 'WELL DONE', true)
            S.jet = M.jetTime
            if (++S.tutorial >= TUTORIAL.length) ev.push({ type: 'tutorialDone' })
            else tutorialZone(S)
        }
    } else if (S.phase === 'play') {
        S.elapsed += dt
        const level = levelAt(S.elapsed)
        if (level > S.level) {
            const tier = tierAt(level)
            addFloat(S, tier > tierAt(S.level) ? TIERS[tier] + '!' : 'FASTER!', true)
            S.level = level
            ev.push({ type: 'levelUp' })
        }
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
        S.agit = Math.max(0, S.agit - dt * A.decay)

        // The time limit is only to reach the first point (Émilien): it stops once a hold point is pressed
        // (only the hold counts) and once the first point is done (the slide goes at the player's pace).
        // `kick.pauseZoneTimer` (off by default) also stops it during a hoof, a rule under test.
        if (Zo.held === 0 && Zo.stage === 0 && !(CFG.kick.pauseZoneTimer && S.kick !== 0)) Zo.left -= dt
        const result = updateZone(S, wasSqueezed, ev, dt)
        if (result === 'failed') {
            ev.push({ type: 'zoneDirty', lostCombo: S.combo > 0 })
            S.combo = 0
            addFloat(S, pointKind(Zo) === 'hold' ? 'HOLD UNTIL FULL' : 'LET GO AT THE END', false)
            advanceZone(S, rng)
            loseLife(S, ev)
        } else if (result === 'done') {
            const reward = Zo.type === 'slide' ? CFG.zoneTypes.slideReward : Zo.type === 'double' ? CFG.zoneTypes.doubleReward : 1
            const frac = Math.max(0, Zo.left / Zo.duration)
            S.milk += (Z.okMilk + Z.perfectBonus * frac) * mult * reward
            S.combo++
            S.shake = Math.max(S.shake, 0.25)
            const perfect = frac > Z.perfectFrac
            addFloat(S, (perfect ? 'PERFECT x' : 'OK x') + mult.toFixed(2), true)
            ev.push({ type: 'zoneHit', perfect, combo: S.combo })
            S.jet = M.jetTime
            advanceZone(S, rng)
        } else if (Zo.left <= 0) {
            ev.push({ type: 'zoneMiss', lostCombo: S.combo > 0 })
            S.combo = 0
            S.agit = Math.min(A.cap + 0.05, S.agit + A.missAdd)
            addFloat(S, 'MISSED', false)
            advanceZone(S, rng)
            loseLife(S, ev)
        }

        // Hoof kicks: announced, then you must be released when it lands.
        S.nextKick -= dt
        // No hoof while you must stay pressed.
        if (S.phase === 'play' && S.kick === 0 && S.nextKick <= 0 && !(Zo.type !== 'click' && Zo.stage === 1) && Zo.held === 0) {
            S.kick = 1; S.kickT = K.warnTime
            ev.push({ type: 'kickWarn' })
        } else if (S.kick === 1) {
            S.kickT -= dt
            if (S.kickT <= 0) {
                S.kick = 2; S.kickT = K.hitTime
                S.shake = Math.max(S.shake, 0.6)
                ev.push({ type: 'kickLand' })
            }
        } else if (S.kick === 2) {
            S.kickT -= dt
            if (q > K.pressHit && !S.kickHit) {
                S.kickHit = true
                S.milk *= K.milkKept
                S.agit = Math.min(K.agitCap, S.agit + K.agitAdd)
                S.combo = 0
                addFloat(S, 'OUCH!', false)
                ev.push({ type: 'kickHit' })
            }
            if (S.kickT <= 0) {
                S.kick = 0
                S.kickHit = false
                S.nextKick = Math.max(K.afterGapMin, (K.afterGapBase + rng() * K.afterGapRand) * (1 - K.gapLevelFactor * S.level))
            }
        }

        if (S.agit >= A.tantrumAt) {
            S.milk *= A.tantrumMilkKept
            S.agit = A.tantrumReset
            S.shake = 1
            S.msg = 'MOO!'
            S.msgLife = 0.7
            ev.push({ type: 'tantrum' })
        }
        S.score = Math.round(S.milk * CFG.endless.pointsPerMilk)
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
