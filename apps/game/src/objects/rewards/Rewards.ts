import type GUI from 'lil-gui'
import { REWARDS_CONFIG } from '../../common/gameConfig'
import type { GameEvent, State } from '../../game/logic'
import { comboPitch, follow, hitBoost, isBigMove, isMilestone, rewardIntensity, scaleBy, type HitZone } from '../../game/rewards'

/** What the rewards ask of the scene this frame (MilkingWorld.stage). Neutral values: no change. */
export interface StageFx {
    kick: number // times the camera's zoom kick
    bounce: number // times the udder's kick
    shake: number // camera shake to add (game shake units)
    calm: number // degrees of field of view taken off (the camera closes in)
}
export const NO_FX: StageFx = { kick: 1, bounce: 1, shake: 0, calm: 0 }

/** What the rewards need from the scene and the HUD. */
export interface RewardTargets {
    burst(count: number, speed: number, size: number): void
    flyers: { boost: { scale: number; bounce: number; rollTime: number } }
}

/**
 * Makes the game feel more rewarding the further you go (Émilien, 2026-12-17). One intensity,
 * 0 to 1, grows with the combo and the time survived (game/rewards.ts); every effect grows with it:
 * rising notes on the press and the squirt, milk bursts, a blink of hit-stop and a camera shake on
 * the bigger moves, a stronger udder bounce, bigger +N and a score that counts up. Every
 * `milestoneEvery` hits a cream flash; the mode's big hold closes the camera in, then releases.
 * Looks and sounds only: the rules and the score are untouched. Values in REWARDS_CONFIG.
 */
export default class Rewards {
    /** The intensity as shown (it follows the target smoothly), 0 to 1. */
    public intensity = 0
    public fx: StageFx = { ...NO_FX }

    private stop = 0 // seconds of hit-stop left
    private shake = 0
    private flash = 0
    private calm = 0
    private flashEl: HTMLElement | null

    constructor(flash: HTMLElement | null) {
        this.flashEl = flash
    }

    /** A new game: back to calm. */
    public reset() {
        this.intensity = this.stop = this.shake = this.flash = this.calm = 0
        this.fx = { ...NO_FX }
        this.showFlash()
    }

    /** Semitones for the press now: the note of the hit to come. */
    public pressPitch(S: State) {
        const R = REWARDS_CONFIG
        return R.on && R.pitchOn && S.phase === 'play' ? comboPitch(S.combo + 1, R.pitchNotes) : 0
    }

    /** Semitones for the squirt now: the note of the hit just made, an octave up on a milestone. */
    public squirtPitch(S: State) {
        const R = REWARDS_CONFIG
        if (!R.on || !R.pitchOn || S.phase !== 'play' || S.combo < 1) return 0
        return comboPitch(S.combo, R.pitchNotes) + (isMilestone(S.combo, R.milestoneEvery) ? 12 : 0)
    }

    /**
     * After the rules ran: `zone` is the zone that was being played before this frame (to weigh a
     * hit), `dt` the real frame time. Returns the time step for the picture (0 during a hit-stop).
     */
    public update(S: State, events: GameEvent[], zone: HitZone, dt: number, to: RewardTargets): number {
        const R = REWARDS_CONFIG
        const playing = S.phase === 'play' || S.phase === 'title'
        const target = R.on && playing ? rewardIntensity(S.combo, S.elapsed) : 0
        this.intensity = follow(this.intensity, target, R.riseRate, R.fallRate, dt)
        const k = this.intensity

        if (R.on) {
            for (const e of events) {
                if (e.type !== 'zoneHit' || e.points <= 0) continue
                const boost = hitBoost(zone, e.perfect)
                to.burst(Math.round(scaleBy(k, R.burstMin, R.burstMax) * boost), scaleBy(k, R.burstSpeedMin, R.burstSpeedMax), scaleBy(k, R.burstSizeMin, R.burstSizeMax))
                if (isBigMove(zone)) {
                    this.stop = Math.max(this.stop, scaleBy(k, R.hitStopMin, R.hitStopMax) * boost)
                    this.shake = Math.max(this.shake, scaleBy(k, R.shakeMin, R.shakeMax) * boost)
                }
                if (zone.big) {
                    // The release after the calm of the big hold.
                    to.burst(R.releaseBurst, R.burstSpeedMax, R.burstSizeMax)
                    this.stop = Math.max(this.stop, R.releaseStop)
                    this.shake = Math.max(this.shake, R.releaseShake)
                    this.flash = Math.max(this.flash, R.releaseFlash)
                } else if (isMilestone(e.combo, R.milestoneEvery)) {
                    to.burst(R.milestoneBurst, R.burstSpeedMax, R.burstSizeMax)
                    this.stop = Math.max(this.stop, R.milestoneStop)
                    this.flash = Math.max(this.flash, R.milestoneFlash)
                }
            }
        }

        // Calm before the big hold: the camera closes in slowly while it waits, and lets go at once after.
        const waiting = R.on && S.phase === 'play' && !!S.zone.big
        this.calm = waiting ? Math.min(1, this.calm + R.calmRate * dt) : 0

        this.stop = Math.max(0, this.stop - dt)
        this.shake = Math.max(0, this.shake - dt * 2.5)
        this.flash = Math.max(0, this.flash - dt / Math.max(0.01, R.flashTime))
        this.showFlash()

        this.fx = R.on
            ? { kick: scaleBy(k, R.kickMin, R.kickMax), bounce: scaleBy(k, R.bounceMin, R.bounceMax), shake: this.shake, calm: R.calmZoom * this.calm }
            : { ...NO_FX }
        to.flyers.boost.scale = R.on ? scaleBy(k, R.flyerScaleMin, R.flyerScaleMax) : 1
        to.flyers.boost.bounce = R.on ? scaleBy(k, R.scoreBounceMin, R.scoreBounceMax) : 1
        to.flyers.boost.rollTime = R.on ? R.rollTime : 0
        return this.stop > 0 ? 0 : dt
    }

    private showFlash() {
        if (this.flashEl) this.flashEl.style.opacity = String(this.flash)
    }

    public addGui(parent: GUI) {
        const R = REWARDS_CONFIG, folder = parent.addFolder('rewards')
        folder.add(R, 'on').name('rewards on')
        folder.add(this, 'intensity', 0, 1, 0.01).name('intensity now (read only)').listen().disable()
        const range: Partial<Record<keyof typeof R, [number, number, number]>> = {
            comboFull: [1, 60, 1], timeFull: [10, 400, 1], comboWeight: [0, 1, 0.01], timeWeight: [0, 1, 0.01],
            riseRate: [0.1, 20, 0.1], fallRate: [0.1, 10, 0.1], pitchNotes: [1, 11, 1],
            burstMin: [0, 60, 1], burstMax: [0, 100, 1], burstSpeedMin: [0.2, 4, 0.05], burstSpeedMax: [0.2, 4, 0.05], burstSizeMin: [0.2, 4, 0.05], burstSizeMax: [0.2, 4, 0.05],
            bigMoveBoost: [0, 2, 0.05], perfectBoost: [0, 2, 0.05],
            hitStopMin: [0, 0.3, 0.005], hitStopMax: [0, 0.3, 0.005],
            kickMin: [0, 4, 0.05], kickMax: [0, 4, 0.05], shakeMin: [0, 2, 0.01], shakeMax: [0, 2, 0.01],
            bounceMin: [0, 4, 0.05], bounceMax: [0, 4, 0.05],
            flyerScaleMin: [0.3, 3, 0.05], flyerScaleMax: [0.3, 3, 0.05], scoreBounceMin: [0, 4, 0.05], scoreBounceMax: [0, 4, 0.05],
            rollTime: [0, 1.5, 0.01],
            milestoneEvery: [0, 50, 1], milestoneFlash: [0, 1, 0.01], milestoneBurst: [0, 120, 1], milestoneStop: [0, 0.4, 0.005], flashTime: [0.05, 2, 0.01],
            calmZoom: [0, 20, 0.5], calmRate: [0.1, 10, 0.1], releaseFlash: [0, 1, 0.01], releaseBurst: [0, 120, 1], releaseStop: [0, 0.5, 0.005], releaseShake: [0, 3, 0.05],
        }
        folder.add(R, 'pitchOn').name('rising notes')
        for (const key of Object.keys(range) as (keyof typeof R)[]) {
            const [min, max, step] = range[key]!
            folder.add(R, key, min, max, step)
        }
        return folder
    }
}
