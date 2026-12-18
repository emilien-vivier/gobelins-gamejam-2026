import { GAME_CONFIG } from '../common/gameConfig'
import type DifficultyBackdrops from '../objects/backdrop/DifficultyBackdrops'

/**
 * Émilien's title cards between modes (2026-12-16): each has two layers, his SVGs as he gave them
 * (public/titles/): the back one (solid cream gradient) is drawn behind the udder, over the
 * background (backdrops.ts), the front one (outline, faint fill) in front of everything, so the
 * udder and the hand pass between the two. Which title follows which mode change is Claude's
 * choice, to confirm: the title names the mode that starts, its background coming in with it.
 * Émilien replaced the three titles on 2026-12-17 ("Lait gendaire", "La crème", "Orgasmilk"), in the
 * order he gave them, with the outline layer still in front.
 */
export const TITLES: Record<number, { name: string; width: number; height: number }> = {
    1: { name: 'lait-gendaire', width: 896, height: 200 }, // "Lait gendaire": medium (hearts)
    2: { name: 'la-creme', width: 944, height: 201 }, // "La crème": hard (flames)
    3: { name: 'orgasmilk', width: 1006, height: 112 }, // "Orgasmilk": the milkmaid background
}

/** His "GO!" when a game starts (Émilien, 2026-12-17): the same two layers, shorter, with a camera shake. */
export const GO_CARD = { name: 'go', width: 336, height: 112 }

/** Looks of the title cards (debug panel). Claude's values, to confirm. */
export const TITLE_LOOK = {
    widthFrac: 0.62, // the title's width, as a share of the window's
    maxScale: 1.4, // never larger than this times the SVG's own size
    centerY: 0.52, // its centre, from the top (share of the window's height)
    inTime: 0.35, // seconds to come in (grows from popScale, fades in) ...
    outTime: 0.4, // ... and to go (fades out, shrinks a little)
    popScale: 1.35,
    goTime: 1.1, // s "GO!" stays, fades included (the game does not wait for it) ...
    goWidthFrac: 0.4, // ... its width, share of the window's ...
    goShake: 0.45, // ... and the camera shake it starts with (game shake units; a hit is 0.25, a miss 0.5)
}

const easeOutBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2

export default class TitleCards {
    private front: HTMLImageElement
    private images: Record<string, HTMLImageElement> = {}
    private t = -1 // seconds since the card started; -1 = none shown
    private current: (typeof TITLES)[number] | null = null
    private total = 0 // s the card shown stays

    private backdrops: DifficultyBackdrops

    constructor(backdrops: DifficultyBackdrops, layer: HTMLElement) {
        this.backdrops = backdrops
        this.front = document.createElement('img')
        this.front.alt = ''
        this.front.className = 'titleFront'
        this.front.hidden = true
        layer.append(this.front)
        // Load the back layers now, so a card can be drawn at once when its mode starts.
        for (const t of [...Object.values(TITLES), GO_CARD]) {
            const img = new Image()
            img.src = `/titles/${t.name}-back.svg`
            this.images[t.name] = img
        }
    }

    /** Where the title sits now, in pixels. */
    private rect(scale: number) {
        const c = this.current!, L = TITLE_LOOK
        const frac = c === GO_CARD ? L.goWidthFrac : L.widthFrac
        const w = Math.min(innerWidth * frac, c.width * L.maxScale) * scale, h = (w * c.height) / c.width
        return { x: innerWidth / 2 - w / 2, y: innerHeight * L.centerY - h / 2, w, h }
    }

    /** A mode starts: its title card. */
    show(mode: number) {
        const c = TITLES[mode]
        if (c) this.showCard(c, GAME_CONFIG.modes.titleTime)
    }

    /** A game starts: his "GO!". */
    go() {
        this.showCard(GO_CARD, TITLE_LOOK.goTime)
    }

    private showCard(c: (typeof TITLES)[number], total: number) {
        this.current = c
        this.total = total
        this.t = 0
        this.front.src = `/titles/${c.name}-front.svg`
        // The back layer, drawn once, stretched to the canvas: the canvas keeps one size (its GPU texture
        // cannot change size), and the shader maps it back onto the title's rectangle.
        const canvas = this.backdrops.titleCanvas
        const draw = () => {
            const g = canvas.getContext('2d')!
            g.clearRect(0, 0, canvas.width, canvas.height)
            g.drawImage(this.images[c.name], 0, 0, canvas.width, canvas.height)
            this.backdrops.setTitle(this.rect(1), 0, true)
        }
        const img = this.images[c.name]
        if (img.complete) draw()
        else img.onload = draw
    }

    /** Ends any card at once (a new game). */
    reset() {
        this.t = -1
        this.front.hidden = true
        this.backdrops.setTitle({ x: 0, y: 0, w: 1, h: 1 }, 0)
    }

    update(dt: number) {
        if (this.t < 0 || !this.current) return
        this.t += dt
        const L = TITLE_LOOK, total = this.total
        if (this.t >= total) return this.reset()
        const inTime = Math.min(L.inTime, total / 3), outTime = Math.min(L.outTime, total / 3)
        const tin = Math.min(1, this.t / inTime), tout = Math.max(0, (this.t - (total - outTime)) / outTime)
        const alpha = Math.min(tin * 1.5, 1) * (1 - tout)
        const scale = (L.popScale + (1 - L.popScale) * easeOutBack(tin)) * (1 - 0.1 * tout)
        const r = this.rect(scale)
        this.backdrops.setTitle(r, alpha)
        const f = this.front
        f.hidden = false
        f.style.left = r.x + 'px'
        f.style.top = r.y + 'px'
        f.style.width = r.w + 'px'
        f.style.opacity = String(alpha)
    }
}
