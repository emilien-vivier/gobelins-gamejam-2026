import { BADGES } from './juicy'
import { springPop } from '../game/rewards'
import { GAME_CONFIG } from '../common/gameConfig'

// The INFATIGABLE streak's multiplier (Émilien, 2026-12-17): his purple badge (public/rewards/
// MultiplicateurBG.svg, unchanged) with "x 1.5" in cream on top. It pops like the tier badges (same
// spring and swing, Émilien preferred it) beside the tier badge of the hit that starts the streak,
// and stays there as long as the streak lasts (Émilien): it bounces each time the multiplier grows,
// and shrinks away when the streak ends (another tier, a miss or a failure).

const ART = { src: '/rewards/MultiplicateurBG.svg', w: 206, h: 166 }

/** "1.3" for 1.3, "2.0" for 2: one decimal, as in his "x 1.5". */
export const streakText = (multiplier: number) => multiplier.toFixed(1)

/**
 * The badge's growth at this multiplier (Émilien: x`grow` for each +step since the streak's start),
 * at most `max` so it never fills the screen. Pure, for tests.
 */
export function streakGrowth(multiplier: number, start: number, step: number, grow: number, max: number): number {
    const steps = step > 0 ? Math.max(0, Math.round((multiplier - start) / step)) : 0
    return Math.min(max, grow ** steps)
}

/** Where the tier badge of the last hit popped: the streak's badge appears beside the one that starts it. */
export interface Anchor { x: number; y: number; w: number; h: number }

export default class StreakBadge {
    private el: HTMLElement
    private value: HTMLElement
    private shown = 1 // the multiplier on the badge (1 = none)
    private t = 0 // s since it started popping (negative: still waiting for its delay)
    private x = 0
    private y = 0
    private tilt = 0
    private spin = 1
    private out = 1 // 0 while the streak lasts, then 0 to 1 as it shrinks away
    private bump = 0 // the bounce when it grows: a small spring on top of the pop
    private bumpVel = 0
    private word: HTMLElement
    private last = 1

    constructor(layer: HTMLElement) {
        this.el = document.createElement('div')
        this.el.className = 'badge art multiplier'
        this.el.innerHTML = `<img class="bg" src="${ART.src}" alt="" width="${ART.w}" height="${ART.h}">
<span class="word"><small>x</small> <b>1.3</b></span>`
        this.value = this.el.querySelector('b')!
        this.word = this.el.querySelector('.word')!
        this.el.style.transform = 'scale(0)'
        layer.append(this.el)
    }

    /** Back to no streak, at once (a new game). */
    reset() {
        this.shown = 1
        this.out = 1
        this.bump = this.bumpVel = 0
        this.el.style.transform = 'scale(0)'
    }

    /** Each frame: the streak's multiplier now (1 = no streak); `anchor`: the last tier badge, where a new streak's badge appears. */
    update(dt: number, multiplier: number, anchor: Anchor | null) {
        const B = BADGES
        if (multiplier > 1 && multiplier !== this.shown) {
            if (this.shown <= 1 || this.out > 0) {
                // A new streak: pops beside the tier badge that started it, with a fresh tilt (±5°, Émilien).
                const a = anchor ?? { x: B.streakX, y: B.streakY, w: 0, h: 0 }
                this.x = a.x + a.w * B.streakOffsetX
                this.y = a.y + a.h * B.streakOffsetY
                this.tilt = (Math.random() * 2 - 1) * B.tilt
                this.spin = Math.random() < 0.5 ? 1 : -1
                this.t = -B.streakDelay
                this.out = 0
                this.bump = this.bumpVel = 0
                // The text's place in his violet blob (Émilien: a bit left and lower than its centre).
                this.word.style.left = B.streakTextX * 100 + '%'
                this.word.style.top = B.streakTextY * 100 + '%'
            } else if (multiplier > this.shown) this.bumpVel += B.streakBump // it grew: a small bounce
            this.value.textContent = streakText(multiplier)
        }
        if (multiplier > 1) this.last = multiplier // keeps its size while it shrinks away
        this.shown = multiplier
        if (multiplier <= 1 && this.out < 1) this.out = Math.min(1, this.out + dt / Math.max(0.01, B.outTime))
        if (this.out >= 1) {
            this.el.style.transform = 'scale(0)'
            return
        }
        this.t += dt
        const h = Math.min(dt, 1 / 30)
        this.bumpVel += (-B.popFreq * B.popFreq * this.bump - 2 * B.popDamp * this.bumpVel) * h
        this.bump += this.bumpVel * h
        const t = Math.max(0, this.t)
        // The tier badges' pop: a spring with overshoot and a swing around its tilt; then it stays.
        const T = GAME_CONFIG.tiers, grow = streakGrowth(this.shown > 1 ? this.shown : this.last, T.streakStart, T.streakStep, B.streakGrow, B.streakGrowMax)
        const s = springPop(t, B.popFreq, B.popDamp) * (1 + this.bump) * (1 - this.out ** 3) * B.size * B.streakSize * grow
        const rot = this.tilt + B.wobble * this.spin * Math.exp(-B.popDamp * t) * Math.sin(B.popFreq * t)
        this.el.style.transform = `translate(${this.x}px, ${this.y}px) translate(-50%, -50%) rotate(${rot}deg) scale(${Math.max(0, s)})`
    }
}
