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
    fadeIn: 0.3, // s the buttons take to fade in when a screen opens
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

interface Button { el: HTMLElement; word: HTMLElement; fit: boolean; w: number; k: number } // k: 0 (other) to 1 (selected), eased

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
            this.buttons.push({ el, word: el.querySelector('.word') as HTMLElement, fit: true, w: art.w, k: i === 0 ? 1 : 0 })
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
        this.selected = moveSelection(this.selected, this.buttons.length, direction)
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
        // His mock-ups are 16:9: the buttons follow the screen's width. The selection eases between
        // the two states (scale, opacity, halo): no spring, no breathing (Émilien: sober).
        const unit = (W / 1440) * M.size, appear = Math.min(1, this.t / Math.max(0.01, M.fadeIn))
        const ease = 1 - Math.exp(-dt / Math.max(0.01, M.ease / 3))
        this.buttons.forEach((b, i) => {
            if (b.fit) this.fitWord(b)
            const at = i === 0 ? [M.firstX, M.firstY] : [M.secondX, M.secondY]
            b.k += ((i === this.selected ? 1 : 0) - b.k) * ease
            const s = unit * (M.other + (M.selected - M.other) * b.k)
            b.el.style.transform = `translate(${at[0] * W}px, ${at[1] * H}px) translate(-50%, -50%) scale(${s})`
            b.el.style.opacity = String(appear * (M.otherOpacity + (1 - M.otherOpacity) * b.k))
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
