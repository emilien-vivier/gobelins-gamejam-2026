import { BADGES } from './juicy'

// The INFATIGABLE streak's multiplier (Émilien, 2026-12-17): his purple badge (public/rewards/
// MultiplicateurBG.svg, unchanged) with "x 1.5" in cream on top. It stays on screen as long as the
// streak lasts: it springs in when the streak starts, bounces each time the multiplier grows, and
// shrinks away when the streak ends (another tier, a miss or a failure). It sits under the score, top
// left, so it never covers the tier badges that pop by the zone (Claude's choice, to confirm).

const ART = { src: '/rewards/MultiplicateurBG.svg', w: 206, h: 166, cx: 0.47, cy: 0.5 }

/** "1.3" for 1.3, "2.0" for 2: one decimal, as in his "x 1.5". */
export const streakText = (multiplier: number) => multiplier.toFixed(1)

export default class StreakBadge {
    private el: HTMLElement
    private value: HTMLElement
    private shown = 1 // the multiplier on the badge (1 = none)
    private scale = 0 // a spring towards 1 while the streak lasts, 0 once it ended
    private vel = 0
    private tilt = 0

    constructor(layer: HTMLElement) {
        this.el = document.createElement('div')
        this.el.className = 'badge art multiplier'
        this.el.innerHTML = `<img class="bg" src="${ART.src}" alt="" width="${ART.w}" height="${ART.h}">
<span class="word" style="left:${ART.cx * 100}%;top:${ART.cy * 100}%"><small>x</small> <b>1.3</b></span>`
        this.value = this.el.querySelector('b')!
        this.el.style.transform = 'scale(0)'
        layer.append(this.el)
    }

    /** Back to no streak, at once (a new game). */
    reset() {
        this.shown = 1
        this.scale = this.vel = 0
        this.el.style.transform = 'scale(0)'
    }

    /** Each frame: the streak's multiplier now (1 = no streak). */
    update(dt: number, multiplier: number) {
        const B = BADGES, h = Math.min(dt, 1 / 30)
        if (multiplier > 1 && multiplier !== this.shown) {
            if (this.shown <= 1) {
                // A new streak: a fresh tilt (±5°, Émilien) and a pop from nothing.
                this.tilt = (Math.random() * 2 - 1) * B.tilt
                this.scale = 0
                this.vel = 0
            } else if (multiplier > this.shown) this.vel += B.streakBump // it grew: a small bounce
            this.value.textContent = streakText(multiplier)
        }
        this.shown = multiplier
        // The same spring as the tier badges' pop (stiffness popFreq², damping 2 x popDamp).
        const target = multiplier > 1 ? 1 : 0
        this.vel += (B.popFreq * B.popFreq * (target - this.scale) - 2 * B.popDamp * this.vel) * h
        this.scale += this.vel * h
        if (target === 0 && this.scale < 0.02) this.scale = this.vel = 0
        const s = Math.max(0, this.scale) * B.size * B.streakSize
        this.el.style.transform = `translate(${B.streakX}px, ${B.streakY}px) translate(-50%, -50%) rotate(${this.tilt}deg) scale(${s})`
    }
}
