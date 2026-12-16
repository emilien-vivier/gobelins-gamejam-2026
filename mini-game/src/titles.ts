import { CFG } from './config'
import type { DifficultyBackdrops } from './backdrops'

/**
 * Émilien's title cards between modes (2026-12-16): each has two layers, his SVGs as he gave them
 * (public/titles/): the back one (solid cream gradient) is drawn behind the udder, over the
 * background (backdrops.ts), the front one (outline, faint fill) in front of everything, so the
 * udder and the hand pass between the two. Which title follows which mode change is Claude's
 * choice, to confirm: the title names the mode that starts, its background coming in with it.
 */
export const TITLES: Record<number, { name: string; width: number; height: number }> = {
    1: { name: 'traiteur', width: 900, height: 200 }, // "Le traiteur": medium (hearts)
    2: { name: 'trayeuse', width: 944, height: 200 }, // "La trayeuse": hard (flames)
    3: { name: 'laitiere', width: 812, height: 289 }, // "La laitière ultime": the milkmaid background
}

/** Looks of the title cards (debug panel). Claude's values, to confirm. */
export const TITLE_LOOK = {
    widthFrac: 0.62, // the title's width, as a share of the window's
    maxScale: 1.4, // never larger than this times the SVG's own size
    centerY: 0.52, // its centre, from the top (share of the window's height)
    inTime: 0.35, // seconds to come in (grows from popScale, fades in) ...
    outTime: 0.4, // ... and to go (fades out, shrinks a little)
    popScale: 1.35,
}

const easeOutBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2

export class TitleCards {
    private front: HTMLImageElement
    private images: Record<string, HTMLImageElement> = {}
    private t = -1 // seconds since the card started; -1 = none shown
    private current: (typeof TITLES)[number] | null = null
    private total = CFG.modes.titleTime // seconds this card lasts

    private backdrops: DifficultyBackdrops

    constructor(backdrops: DifficultyBackdrops, layer: HTMLElement) {
        this.backdrops = backdrops
        this.front = document.createElement('img')
        this.front.alt = ''
        this.front.className = 'titleFront'
        this.front.hidden = true
        layer.append(this.front)
        // Load the back layers now, so a card can be drawn at once when its mode starts.
        for (const t of Object.values(TITLES)) {
            const img = new Image()
            img.src = `/titles/${t.name}-back.svg`
            this.images[t.name] = img
        }
    }

    /** Where the title sits now, in pixels. */
    private rect(scale: number) {
        const c = this.current!, L = TITLE_LOOK
        const w = Math.min(innerWidth * L.widthFrac, c.width * L.maxScale) * scale, h = (w * c.height) / c.width
        return { x: innerWidth / 2 - w / 2, y: innerHeight * L.centerY - h / 2, w, h }
    }

    /** A mode starts: its title card, for `total` seconds (up to a downbeat with the music rhythm). */
    show(mode: number, total = CFG.modes.titleTime) {
        const c = TITLES[mode]
        if (!c) return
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
        const tin = Math.min(1, this.t / L.inTime), tout = Math.max(0, (this.t - (total - L.outTime)) / L.outTime)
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
