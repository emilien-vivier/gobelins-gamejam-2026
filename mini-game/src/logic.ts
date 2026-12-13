import { CFG } from './config'

// Pure game rules, ported from the 2D prototype. No DOM, no audio, no three.js: the caller
// feeds the controller values and reads the state and the events back (rule T1).

export type Phase = 'idle' | 'intro' | 'play' | 'result' | 'rest' | 'over'
export type KickPhase = 0 | 1 | 2 // 0 none, 1 warning, 2 the hoof lands

export type GameEvent =
    | { type: 'roundStart' }
    | { type: 'zoneHit'; perfect: boolean; combo: number }
    | { type: 'zoneDirty'; lostCombo: boolean }
    | { type: 'zoneMiss'; lostCombo: boolean }
    | { type: 'kickWarn' }
    | { type: 'kickLand' }
    | { type: 'kickHit' }
    | { type: 'tantrum' }
    | { type: 'win'; points: number }
    | { type: 'lose' }

export interface Zone {
    center: number
    prev: number // where the ring was expected to come from
    next: number // preview of the following box
    half: number
    dir: 1 | -1 // 1 = squeeze going down, -1 = release going up
    duration: number
    left: number
    dirty: boolean
    hold: number
}

export interface Float {
    text: string
    good: boolean
    life: number
}

export interface State {
    phase: Phase
    t: number
    level: number
    score: number
    best: number
    lives: number
    milk: number
    target: number
    time: number
    timeLeft: number
    agit: number
    win: boolean
    shake: number
    msg: string
    msgLife: number
    flow: number
    combo: number
    kick: KickPhase
    kickT: number
    nextKick: number
    kickHit: boolean
    floats: Float[]
    zone: Zone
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
        phase: 'idle', t: 0, level: 0, score: 0, best: 0, lives: CFG.round.lives,
        milk: 0, target: CFG.round.targetBase, time: CFG.round.timeBase, timeLeft: CFG.round.timeBase,
        agit: 0, win: false, shake: 0, msg: '', msgLife: 0, flow: 0, combo: 0,
        kick: 0, kickT: 0, nextKick: 2, kickHit: false, floats: [],
        zone: { center: 0.7, prev: 0, next: 0.3, half: 0.1, dir: 1, duration: 1.2, left: 1.2, dirty: false, hold: 0 },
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

function setZone(S: State, extra: number) {
    const z = CFG.zone, Z = S.zone
    Z.half = Math.max(z.halfMin, z.halfBase - z.halfPerLevel * S.level)
    Z.dir = Z.center > Z.prev ? 1 : -1
    Z.duration = Math.max(z.durMin, z.durBase + z.durPerDistance * Math.abs(Z.center - Z.prev) - z.durPerLevel * S.level) + extra
    Z.left = Z.duration
    Z.dirty = false
    Z.hold = 0
}

function initZones(S: State, rng: Rng) {
    S.zone.prev = 0
    S.zone.center = rnd(rng, 0.45, 0.9)
    S.zone.next = pickCenter(S.zone.center, rng)
    setZone(S, CFG.zone.firstExtra)
}

function advanceZone(S: State, rng: Rng) {
    S.zone.prev = S.zone.center
    S.zone.center = S.zone.next
    S.zone.next = pickCenter(S.zone.center, rng)
    setZone(S, 0)
}

const addFloat = (S: State, text: string, good: boolean) => S.floats.push({ text, good, life: 0.9 })

export function startRound(S: State, ev: GameEvent[], rng: Rng = Math.random) {
    const r = CFG.round, k = CFG.kick
    S.target = Math.min(r.targetMax, r.targetBase + r.targetPerLevel * S.level)
    S.time = Math.max(r.timeMin, r.timeBase - r.timePerLevel * S.level)
    S.timeLeft = S.time
    S.milk = 0
    S.agit = 0
    S.flow = 0
    S.phase = 'intro'
    S.t = 0
    S.combo = 0
    S.kick = 0
    S.kickHit = false
    S.floats.length = 0
    initZones(S, rng)
    S.nextKick = Math.max(k.firstGapMin, (k.gapBase + rng() * k.gapRand) * (1 - k.gapLevelFactor * S.level)) + k.firstGapExtra
    ev.push({ type: 'roundStart' })
}

export function resetGame(S: State, rng: Rng = Math.random): GameEvent[] {
    const ev: GameEvent[] = []
    S.level = 0
    S.score = 0
    S.lives = CFG.round.lives
    startRound(S, ev, rng)
    return ev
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

    S.t += dt
    S.shake = Math.max(0, S.shake - dt * 2.5)
    S.msgLife = Math.max(0, S.msgLife - dt)
    let flow = 0

    if (S.phase === 'intro') {
        if (S.t > CFG.round.introTime) { S.phase = 'play'; S.t = 0 }
    } else if (S.phase === 'play') {
        S.timeLeft -= dt
        const d = S.pos - prev
        const mult = comboMultiplier(S.combo)
        if (q > M.pressMin && vs > M.velMin && d > 0) {
            const sp = Math.max(M.speedMin, Math.min(M.speedMax, vs / M.speedDiv))
            const g = d * q * sp * mult
            S.milk += g
            flow = g / dt
        }
        if (q > M.pressMin && vs < A.upSqueezeVel) S.agit += -vs * dt * A.upSqueezeRate
        S.agit = Math.max(0, S.agit - dt * A.decay)

        // Clean trajectory: squeezed going down, released going up.
        const Zo = S.zone
        const span = Zo.center - Zo.prev
        const prog = span !== 0 ? (S.pos - Zo.prev) / span : 0
        if (Zo.dir === 1) {
            if (prog > Z.downProgMin && prog < Z.downProgMax && vs > Z.downVelMin && q < Z.downPressMax) Zo.dirty = true
        } else if (prog > Z.upProgMin && vs < Z.upVelMax && q > Z.upPressMin) Zo.dirty = true

        Zo.left -= dt
        if (Math.abs(S.pos - Zo.center) < Zo.half && S.kick !== 2) Zo.hold += dt
        else Zo.hold = Math.max(0, Zo.hold - dt * 2)
        if (Zo.hold >= Z.holdTime) {
            const frac = Math.max(0, Zo.left / Zo.duration)
            if (Zo.dirty) {
                S.milk += Z.dirtyMilk * mult
                ev.push({ type: 'zoneDirty', lostCombo: S.combo > 0 })
                S.combo = 0
                addFloat(S, Zo.dir === 1 ? 'SQUEEZE GOING DOWN' : 'RELEASE GOING UP', false)
            } else {
                S.milk += (Z.okMilk + Z.perfectBonus * frac) * mult
                S.combo++
                S.shake = Math.max(S.shake, 0.25)
                const perfect = frac > Z.perfectFrac
                addFloat(S, (perfect ? 'PERFECT x' : 'OK x') + mult.toFixed(2), true)
                ev.push({ type: 'zoneHit', perfect, combo: S.combo })
            }
            advanceZone(S, rng)
        } else if (Zo.left <= 0) {
            ev.push({ type: 'zoneMiss', lostCombo: S.combo > 0 })
            S.combo = 0
            S.agit = Math.min(A.cap + 0.05, S.agit + A.missAdd)
            addFloat(S, 'COMBO LOST', false)
            advanceZone(S, rng)
        }

        // Hoof kicks: announced, then you must be released when it lands.
        S.nextKick -= dt
        if (S.kick === 0 && S.nextKick <= 0) {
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
                Zo.hold = 0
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
        if (S.milk >= S.target) {
            S.milk = S.target
            S.win = true
            const pts = CFG.round.winPoints + Math.round(S.timeLeft * CFG.round.pointsPerSecondLeft)
            S.score += pts
            S.best = Math.max(S.best, S.score)
            S.msg = '+' + pts
            S.phase = 'result'
            S.t = 0
            ev.push({ type: 'win', points: pts })
        } else if (S.timeLeft <= 0) {
            S.timeLeft = 0
            S.win = false
            S.lives--
            S.msg = 'TIME!'
            S.phase = 'result'
            S.t = 0
            ev.push({ type: 'lose' })
        }
    } else if (S.phase === 'result') {
        if (S.t > CFG.round.resultTime) {
            if (S.lives <= 0) { S.phase = 'over'; S.t = 0 }
            else {
                if (S.win) S.level++
                S.phase = 'rest'
                S.t = 0
            }
        }
    } else if (S.phase === 'rest') {
        if (S.t > CFG.round.restMin && isNeutral(S)) startRound(S, ev, rng)
    }

    for (let i = S.floats.length - 1; i >= 0; i--) {
        S.floats[i].life -= dt
        if (S.floats[i].life <= 0) S.floats.splice(i, 1)
    }
    S.flow += (flow - S.flow) * Math.min(1, dt * 25)
    return ev
}

/** Ring back at the top and released: ready for the next round. */
export const isNeutral = (S: State) => S.pos < 0.15 && S.press < 0.15
