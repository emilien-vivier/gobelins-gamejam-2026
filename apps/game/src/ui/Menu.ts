import { springPop } from '../game/rewards'
import { moveSelection, SCREEN_BUTTONS, type Direction, type Screen } from '../game/menu'
import { TIER_ART, TIER_COLORS } from './TierBadge'
import type { Tier } from '../game/logic'

// Émilien's title, menu and pause screens (2026-12-17, his mock-ups): over the frozen game, the title
// "BRANLE-BAS DE COMBAT" in his font, then the menu (START, LEADERBOARD), and in game the pause
// screen (RESUME, BACK TO MENU). The buttons are his badge clouds with the word in a gradient, as
// the speed tier badges. Joystick 1 moves the selection, A1 validates (GameWorld); the first button
// is selected when a screen opens.

/** Looks and timings, in the debug panel ("menu (looks)"). Claude's values from his mock-ups, to confirm. */
export const MENU = {
    titleTime: 2.5, // s the title stays before the menu (A1 skips it), fades included
    titleFade: 0.6, // s it takes to fade in, then out (Émilien: a plain fade, 2026-12-17)
    titleSize: 0.12, // the title's letters: share of the screen's height
    titleWeight: 450, // his font's weight axis (25 to 500)
    firstX: 0.378, // the first button's centre: share of the screen's width ...
    firstY: 0.684, // ... and height (from his mock-ups)
    secondX: 0.542,
    secondY: 0.875,
    size: 1, // the buttons' size: 1 = his mock-ups' (a START cloud 15% of the screen's width)
    popFreq: 17, // the pop-in spring (as the tier badges, Émilien 2026-12-18): how fast it swings (rad/s) ...
    popDamp: 6.5, // ... and how fast it settles
    wobble: 7, // degrees each button swings on its pop and when selected (as the tier badges)
    stagger: 0.08, // s between two buttons popping in
    selectPop: 0.4, // how hard a button bounces when selected (same spring & wobble as the pop-in)
    selected: 1.06, // the selected button's scale ...
    other: 0.94, // ... the other's ...
    otherOpacity: 0.65, // ... and its opacity
    glow: 0.8, // the selected button's soft cream halo (0: none)
    ease: 0.12, // s: how fast a button eases to its new state when the selection moves
    wordFit: 0.62, // the word's width, share of its cloud's
    // The overlay under every screen (Émilien, 2026-12-17): a warm dark veil and a light blur of the game.
    overlay: 0.35, // the veil's opacity (0: none)
    overlayBlur: 4, // px of blur on the game behind (0: none, cheaper)
    overlayFade: 0.3, // s it takes to fade in and out
}

/** Which of his clouds and colours each button wears: the first as TIMIDE (gold), the second as ÇA CHAUFFE (red), as on his mock-ups. */
const LOOK: Tier[] = ['timide', 'chauffe']

interface Button {
    el: HTMLElement
    word: HTMLElement
    fit: boolean
    w: number
    k: number // 0 (other) to 1 (selected), eased
    spin: number // which way it swings on pop
    selectT: number // s since it was selected (-1: not yet)
    selectSpin: number // which way it swings on select
}

export default class Menu {
    public screen: Screen | null = null
    public selected = 0
    private layer: HTMLElement
    private title: HTMLElement
    private veil: HTMLElement
    private veilOn = 0 // 0..1: the overlay's fade
    private buttons: Button[] = []
    private t = 0

    constructor(layer: HTMLElement) {
        this.layer = layer
        this.veil = document.createElement('div')
        this.veil.className = 'menuVeil'
        layer.append(this.veil)
        this.title = document.createElement('div')
        this.title.className = 'menuTitle'
        this.title.innerHTML = 'BRANLE-BAS<br>DE COMBAT'
        this.title.hidden = true
        layer.append(this.title)
    }

    /** Seconds since the screen opened. */
    get elapsed() { return this.t }

    /** The label of the selected button. */
    get choice(): string | undefined {
        return this.screen ? SCREEN_BUTTONS[this.screen][this.selected] : undefined
    }

    open(screen: Screen) {
        this.close()
        this.screen = screen
        this.selected = 0
        this.t = 0
        this.title.hidden = screen !== 'title'
        SCREEN_BUTTONS[screen].forEach((label, i) => {
            const tier = LOOK[i % LOOK.length], art = TIER_ART[tier], [a, b, c] = TIER_COLORS[tier]
            const el = document.createElement('div')
            el.className = 'badge art menuButton'
            el.innerHTML = `<img class="bg" src="${art.src}" alt="" width="${art.w}" height="${art.h}">
<span class="word" style="left:${art.cx * 100}%;top:${art.cy * 100}%;font-weight:300;background-image:linear-gradient(90deg,${a},${b} 45%,${c})">${label}</span>`
            el.style.transform = 'scale(0)'
            this.layer.append(el)
            this.buttons.push({
                el,
                word: el.querySelector('.word') as HTMLElement,
                fit: true,
                w: art.w,
                k: i === 0 ? 1 : 0,
                spin: i % 2 ? -1 : 1,
                selectT: -1,
                selectSpin: i % 2 ? -1 : 1,
            })
        })
    }

    close() {
        for (const b of this.buttons) b.el.remove()
        this.buttons = []
        this.title.hidden = true
        this.screen = null
    }

    move(direction: Direction) {
        if (!this.screen) return
        const next = moveSelection(this.selected, this.buttons.length, direction)
        if (next === this.selected) return
        this.selected = next
        const b = this.buttons[next]
        if (b) {
            b.selectT = 0
            b.selectSpin = -b.selectSpin
        }
    }

    update(dt: number) {
        // The overlay fades in with any screen and out once it closes.
        const M0 = MENU
        this.veilOn = Math.max(0, Math.min(1, this.veilOn + (this.screen ? 1 : -1) * dt / Math.max(0.01, M0.overlayFade)))
        this.veil.style.opacity = String(this.veilOn)
        this.veil.style.background = `rgba(40, 18, 30, ${M0.overlay})`
        const blur = M0.overlayBlur * this.veilOn
        this.veil.style.backdropFilter = blur > 0.05 ? `blur(${blur}px)` : 'none'
        this.veil.hidden = this.veilOn <= 0
        if (!this.screen) return
        this.t += dt
        const M = MENU, W = innerWidth, H = innerHeight
        if (this.screen === 'title') {
            // A plain fade in, then out before the menu (Émilien).
            const f = Math.max(0.01, M.titleFade), a = Math.min(1, this.t / f, (M.titleTime - this.t) / f)
            this.title.style.fontSize = M.titleSize * H + 'px'
            this.title.style.fontWeight = String(M.titleWeight)
            this.title.style.opacity = String(Math.max(0, a))
        }
        // His mock-ups are 16:9: the buttons follow the screen's width. They pop in and bounce on
        // select like the tier badges (spring overshoot and rotation wobble, Émilien 2026-12-18).
        const unit = (W / 1440) * M.size
        const ease = 1 - Math.exp(-dt / Math.max(0.01, M.ease / 3))
        this.buttons.forEach((b, i) => {
            if (b.fit) this.fitWord(b)
            const at = i === 0 ? [M.firstX, M.firstY] : [M.secondX, M.secondY]
            b.k += ((i === this.selected ? 1 : 0) - b.k) * ease
            const bt = Math.max(0, this.t - i * M.stagger)
            const pop = Math.max(0, springPop(bt, M.popFreq, M.popDamp))
            let rot = M.wobble * b.spin * Math.exp(-M.popDamp * bt) * Math.sin(M.popFreq * bt)
            let bounce = 1
            if (b.selectT >= 0) {
                b.selectT += dt
                const wave = Math.exp(-M.popDamp * b.selectT) * Math.sin(M.popFreq * b.selectT)
                bounce += M.selectPop * wave
                rot += M.wobble * b.selectSpin * wave
            }
            const s = Math.max(0, unit * pop * bounce * (M.other + (M.selected - M.other) * b.k))
            b.el.style.transform = `translate(${at[0] * W}px, ${at[1] * H}px) translate(-50%, -50%) rotate(${rot}deg) scale(${s})`
            b.el.style.opacity = pop > 0 ? String(M.otherOpacity + (1 - M.otherOpacity) * b.k) : '0'
            b.el.style.filter = `drop-shadow(0 0 ${22 * b.k}px rgba(255,236,214,${M.glow * b.k}))`
            b.el.style.zIndex = i === this.selected ? '3' : '2'
        })
    }

    /** The word sized to fit its cloud, whatever its length; retried until it is laid out. */
    private fitWord(b: Button) {
        if (b.word.offsetWidth <= 0) return
        b.word.style.fontSize = (parseFloat(getComputedStyle(b.word).fontSize) * MENU.wordFit * b.w) / b.word.offsetWidth + 'px'
        b.fit = false
    }
}
