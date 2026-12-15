import { pointKind, zoneAim, type Controls, type GameEvent, type State } from '../logic'

// A bot that plays the endless mini-game through the same controls as a player (position and
// pressure), for the balance runs (rule T2). Its skill is a few human-like limits: how long it
// takes to react to a new zone, how fast its hand moves, how precisely it aims, and how often it
// slips. These profiles are Claude's guesses, not measured players: tune them against real logs.

export interface Skill {
    name: string
    reaction: number // seconds before moving to a new zone
    speed: number // teat lengths per second the hand moves
    aimNoise: number // aim error, times the zone's half height (normal spread)
    slip: number // odds of letting go too early during a slide (per linked zone)
    kickReaction: number // seconds to let go after the hoof warning
    clickTime: number // seconds a click stays pressed
    kickMiss?: number // odds of not reacting to a hoof at all (stays pressed, gets hit)
    endHoldSlip?: number // odds of letting go on arriving at a hold at the end of a slide (thinks it is done)
}

export const SKILLS: Record<string, Skill> = {
    novice: { name: 'novice', reaction: 0.45, speed: 1.1, aimNoise: 0.7, slip: 0.12, kickReaction: 0.4, clickTime: 0.12 },
    average: { name: 'average', reaction: 0.32, speed: 1.6, aimNoise: 0.45, slip: 0.05, kickReaction: 0.28, clickTime: 0.1 },
    expert: { name: 'expert', reaction: 0.22, speed: 2.4, aimNoise: 0.25, slip: 0.01, kickReaction: 0.18, clickTime: 0.08 },
}

type Rng = () => number

/** Normal random number (Box-Muller). */
const gauss = (rng: Rng) => Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(2 * Math.PI * rng())

export class Bot {
    private pos = 0
    private press = 0
    private wait = 0 // reaction time left before moving
    private aim = 0
    private aimKey = '' // which zone and stage the aim is for
    private clickLeft = 0 // seconds the current click stays pressed
    private stuck = 0 // seconds at the aim with nothing happening
    private slipAt = -1 // the slide position where it will let go by mistake (-1: it won't)
    private kickWait = 0
    private kickSeen = false
    private zoneId = 0
    private ignoreKick = false // this hoof goes unnoticed
    private endSlip = false // will let go on arriving at the end hold

    private skill: Skill
    private rng: Rng

    constructor(skill: Skill, rng: Rng) {
        this.skill = skill
        this.rng = rng
    }

    /** Reads what happened in the last update. */
    events(events: GameEvent[]) {
        for (const e of events) {
            if (e.type === 'zoneHit' || e.type === 'zoneMiss' || e.type === 'zoneDirty' || e.type === 'start') this.zoneId++
        }
    }

    /** The controller values for the next update. */
    controls(S: State, dt: number): Controls {
        if (S.phase !== 'play' && S.phase !== 'intro' && S.phase !== 'tutorial') return { pos: 0, press: 0, serial: false }
        const k = this.skill, Z = S.zone
        const key = `${this.zoneId}:${Z.stage}`
        if (key !== this.aimKey) {
            this.aimKey = key
            this.setAim(Z, 1)
            // A new zone needs a reaction; the second point of a linked zone is a continued gesture.
            this.wait = Z.stage === 0 ? k.reaction : 0
            this.stuck = 0
            // A new zone: let go of the last one (a zone needs a new press inside it).
            if (Z.stage === 0) { this.press = 0; this.clickLeft = 0 }
            if (Z.stage === 1) this.endSlip = pointKind(Z) === 'hold' && this.rng() < (k.endHoldSlip ?? 0)
            if (Z.stage === 0) this.slipAt = Z.type !== 'click' && this.rng() < k.slip ? Z.center + (Z.end - Z.center) * this.rng() : -1
        }

        this.wait -= dt
        const step = k.speed * dt
        if (this.wait <= 0) this.pos += Math.max(-step, Math.min(step, this.aim - this.pos))

        // The hoof: let go after its reaction time and stay released until it is gone, still moving.
        if (S.kick !== 0 && !this.kickSeen) {
            this.kickSeen = true
            this.ignoreKick = this.rng() < (k.kickMiss ?? 0)
            this.kickWait = k.kickReaction
        }
        if (S.kick !== 0 && !this.ignoreKick) {
            this.kickWait -= dt
            if (this.kickWait <= 0) { this.press = 0; this.clickLeft = 0 }
            return this.out()
        }
        if (S.kick === 0) this.kickSeen = false
        if (this.wait > 0) return this.out()
        // Arrived once the game's own (smoothed) hand is there too, as a player sees it on screen.
        const arrived = Math.abs(this.pos - this.aim) < 1e-3 && Math.abs(S.pos - this.aim) < 0.01
        const kind = pointKind(Z)

        if (Z.stage === 1) {
            // Sliding down, still pressed; maybe a slip on the way.
            if (this.slipAt >= 0 && this.pos >= this.slipAt) { this.press = 0; this.slipAt = -1; return this.out() }
            if (!kind) { if (arrived) this.press = 0 } // the tail's end: let go
            else if (arrived && this.endSlip) this.press = 0 // thinks the zone is done on arrival
            else { this.press = 1; this.correct(Z, arrived, dt) } // a hold at the end: stay pressed until it is done
            return this.out()
        }
        if (!arrived) {
            // On the way: released, since a zone needs a new press inside it.
            if (this.clickLeft <= 0) this.press = 0
            return this.out()
        }
        if (kind === 'hold' || Z.type !== 'click') {
            // A hold, or the start of a slide: a new press, then stay pressed.
            if (this.press === 0) this.press = 1
            this.correct(Z, arrived, dt)
            return this.out()
        }
        // A click: press briefly, let go, and try again a bit closer if nothing happened.
        if (this.clickLeft > 0) {
            this.clickLeft -= dt
            if (this.clickLeft <= 0) this.press = 0
        } else if (this.press === 0) {
            this.press = 1
            this.clickLeft = k.clickTime
        } else this.press = 0
        this.correct(Z, arrived, dt)
        return this.out()
    }

    /** Aims at the point to reach now, with the skill's error (smaller on a second try). */
    private setAim(Z: State['zone'], noise: number) {
        this.aim = Math.min(1, Math.max(0, zoneAim(Z) + gauss(this.rng) * this.skill.aimNoise * noise * Z.half))
    }

    /** Arrived and nothing happens (aimed outside the zone): notice it, and aim again, closer. */
    private correct(Z: State['zone'], arrived: boolean, dt: number) {
        if (!arrived || Z.held > 0) { this.stuck = 0; return }
        this.stuck += dt
        if (this.stuck < 0.2 + this.skill.reaction * 0.5) return
        this.stuck = 0
        this.setAim(Z, 0.4)
        // Nothing happens: let go, so the next press is a new one (a point only counts a new press,
        // e.g. after staying pressed through a hoof). Not on the way down, where letting go fails.
        if (Z.stage === 0) { this.press = 0; this.clickLeft = 0 }
    }

    private out(): Controls {
        return { pos: this.pos, press: this.press, serial: false }
    }
}

/** Seeded random numbers (mulberry32), so a bot run can be replayed. */
export function seeded(seed: number): Rng {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

