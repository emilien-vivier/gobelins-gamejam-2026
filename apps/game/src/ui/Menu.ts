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
    titleTime: 2.5, // s the title stays before the menu (A1 skips it)
    titleSize: 0.12, // the title's letters: share of the screen's height
    titleWeight: 450, // his font's weight axis (25 to 500)
    firstX: 0.378, // the first button's centre: share of the screen's width ...
    firstY: 0.684, // ... and height (from his mock-ups)
    secondX: 0.542,
    secondY: 0.875,
    size: 1, // the buttons' size: 1 = his mock-ups' (a START cloud 15% of the screen's width)
    selected: 1.12, // the selected button's scale ...
    other: 0.88, // ... the other's ...
    otherOpacity: 0.7, // ... and its opacity
    pulse: 0.04, // the selected button breathes by this much ...
    pulseHz: 1.3, // ... this often
    popFreq: 17, // the pop-in spring (as the tier badges)
    popDamp: 6.5,
    stagger: 0.08, // s between two buttons popping in
    wordFit: 0.62, // the word's width, share of its cloud's
}

/** Which of his clouds and colours each button wears: the first as TIMIDE (gold), the second as ÇA CHAUFFE (red), as on his mock-ups. */
const LOOK: Tier[] = ['timide', 'chauffe']

interface Button { el: HTMLElement; word: HTMLElement; fit: boolean; w: number }

export default class Menu {
    public screen: Screen | null = null
    public selected = 0
    private layer: HTMLElement
    private title: HTMLElement
    private buttons: Button[] = []
    private t = 0

    constructor(layer: HTMLElement) {
        this.layer = layer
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
            this.buttons.push({ el, word: el.querySelector('.word') as HTMLElement, fit: true, w: art.w })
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
        if (!this.screen) return
        this.t += dt
        const M = MENU, W = innerWidth, H = innerHeight
        if (this.screen === 'title') {
            const s = Math.max(0, springPop(this.t, M.popFreq, M.popDamp))
            this.title.style.fontSize = M.titleSize * H + 'px'
            this.title.style.fontWeight = String(M.titleWeight)
            this.title.style.transform = `translate(-50%, -50%) scale(${s})`
        }
        // His mock-ups are 16:9: the buttons follow the screen's width.
        const unit = (W / 1440) * M.size
        this.buttons.forEach((b, i) => {
            if (b.fit) this.fitWord(b)
            const at = i === 0 ? [M.firstX, M.firstY] : [M.secondX, M.secondY]
            const on = i === this.selected
            const pop = Math.max(0, springPop(this.t - i * M.stagger, M.popFreq, M.popDamp))
            const breathe = on ? 1 + M.pulse * Math.sin(this.t * Math.PI * 2 * M.pulseHz) : 1
            const s = unit * pop * (on ? M.selected : M.other) * breathe
            b.el.style.transform = `translate(${at[0] * W}px, ${at[1] * H}px) translate(-50%, -50%) scale(${s})`
            b.el.style.opacity = String(on ? 1 : M.otherOpacity)
            b.el.style.zIndex = on ? '3' : '2'
        })
    }

    /** The word sized to fit its cloud, whatever its length; retried until it is laid out. */
    private fitWord(b: Button) {
        if (b.word.offsetWidth <= 0) return
        b.word.style.fontSize = (parseFloat(getComputedStyle(b.word).fontSize) * MENU.wordFit * b.w) / b.word.offsetWidth + 'px'
        b.fit = false
    }
}
