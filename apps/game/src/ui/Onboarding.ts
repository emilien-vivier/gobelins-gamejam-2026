import { springPop } from '../game/rewards'
import { TUTORIAL, zoneAim, type State, type Tier } from '../game/logic'
import { TIER_ART, TIER_COLORS } from './TierBadge'

// Émilien's onboarding (2026-12-17, his mock-up): during the first game's three moves, his word for
// the move ("PRESS", "HOLD", "HOLD AND PRESS") in a milk cloud on the left of the zone, in a
// gradient as the tier badges. It pops in with each move and pops out once the move is done.

/** Looks, in the debug panel ("onboarding (looks)"). Claude's values from his mock-up, to confirm. */
export const ONBOARDING = {
    size: 0.9, // the cloud's size: times the screen's width / 1440 (his mock-up: PRESS's cloud about 14% of the width)
    sideOffset: -0.14, // its centre from the zone's: share of the screen's width (negative: on the left)
    yOffset: 0, // px: its centre above (negative) or below the zone's
    popFreq: 17, // the pop spring (as the tier badges)
    popDamp: 6.5,
    outTime: 0.18, // s it takes to shrink away once the move is done
    wordFit: 0.62, // the word's width, share of its cloud's ...
    wordMax: 30, // ... but its letters at most this size (px, before scaling): short words stay as small as PRESS on his mock-up
    tilt: 4, // degrees: a random tilt, as the badges
}

/** Each step's cloud and colours, from his mock-up: PRESS gold, HOLD purple, HOLD AND PRESS red. */
const LOOK: { art: Tier; colors: Tier }[] = [
    { art: 'timide', colors: 'timide' },
    { art: 'chauffe', colors: 'infatigable' },
    { art: 'infatigable', colors: 'chauffe' },
]

interface Bubble { el: HTMLElement; word: HTMLElement; w: number; fit: boolean; t: number; out: number; tilt: number }

export default class Onboarding {
    private layer: HTMLElement
    private bubble: Bubble | null = null
    private leaving: Bubble[] = []
    private step = -1

    constructor(layer: HTMLElement) {
        this.layer = layer
    }

    /** Each frame: the state and where a point of the teat (0..1) is on screen. */
    update(S: State, dt: number, toScreen: (pos: number) => { x: number; y: number }) {
        const step = S.phase === 'tutorial' ? S.tutorial : -1
        if (step !== this.step) {
            // The move changed (done, or the onboarding is over): this cloud leaves, the next one pops.
            if (this.bubble) this.leaving.push(this.bubble)
            this.bubble = step >= 0 && TUTORIAL[step] ? this.make(step) : null
            this.step = step
        }
        const O = ONBOARDING, W = innerWidth, unit = (W / 1440) * O.size
        const at = toScreen(zoneAim(S.zone))
        const x = at.x + O.sideOffset * W, y = at.y + O.yOffset
        for (const b of [...this.leaving, ...(this.bubble ? [this.bubble] : [])]) {
            b.t += dt
            if (b.fit) this.fitWord(b)
            if (b !== this.bubble) b.out = Math.min(1, b.out + dt / Math.max(0.01, O.outTime))
            const s = unit * Math.max(0, springPop(b.t, O.popFreq, O.popDamp)) * (1 - b.out ** 3)
            // A leaving cloud stays where it was: only the current one follows the zone.
            if (b === this.bubble) b.el.dataset.at = `${x},${y}`
            const [bx, by] = (b.el.dataset.at ?? `${x},${y}`).split(',').map(Number)
            b.el.style.transform = `translate(${bx}px, ${by}px) translate(-50%, -50%) rotate(${b.tilt}deg) scale(${s})`
        }
        this.leaving = this.leaving.filter((b) => {
            if (b.out < 1) return true
            b.el.remove()
            return false
        })
    }

    reset() {
        for (const b of [...this.leaving, ...(this.bubble ? [this.bubble] : [])]) b.el.remove()
        this.leaving = []
        this.bubble = null
        this.step = -1
    }

    private make(step: number): Bubble {
        const look = LOOK[step % LOOK.length], art = TIER_ART[look.art], [a, b, c] = TIER_COLORS[look.colors]
        const el = document.createElement('div')
        el.className = 'badge art onboarding'
        el.innerHTML = `<img class="bg" src="${art.src}" alt="" width="${art.w}" height="${art.h}">
<span class="word" style="left:${art.cx * 100}%;top:${art.cy * 100}%;font-weight:300;background-image:linear-gradient(90deg,${a},${b} 45%,${c})">${TUTORIAL[step].label}</span>`
        el.style.transform = 'scale(0)'
        this.layer.append(el)
        return { el, word: el.querySelector('.word') as HTMLElement, w: art.w, fit: true, t: 0, out: 0, tilt: (Math.random() * 2 - 1) * ONBOARDING.tilt }
    }

    /** The word sized to fit its cloud; retried until it is laid out. */
    private fitWord(b: Bubble) {
        if (b.word.offsetWidth <= 0) return
        b.word.style.fontSize = Math.min(ONBOARDING.wordMax, (parseFloat(getComputedStyle(b.word).fontSize) * ONBOARDING.wordFit * b.w) / b.word.offsetWidth) + 'px'
        b.fit = false
    }
}
