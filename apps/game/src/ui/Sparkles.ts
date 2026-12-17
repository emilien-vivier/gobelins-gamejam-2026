/**
 * Small light particles round the zone icon during a bonus (Émilien, 2026-12-17: gold for x10,
 * blue for slow-mo, the same particles). A 2D canvas over the page, just above the icons: soft
 * glowing dots that appear round the icon's ring, drift up and outwards, twinkle and fade.
 * Real time, so they keep their pace in slow-mo.
 */

interface Spark { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; phase: number }

export interface SparkleLook {
    perSecond: number // new particles per second at the bonus's full strength
    size: number // px, radius of a particle's bright core
    life: number // s
    rise: number // px per second upwards
    spread: number // where they appear: times the ring's radius from its centre
    twinkle: number // twinkles per second
}

export default class Sparkles {
    private canvas: HTMLCanvasElement
    private ctx: CanvasRenderingContext2D | null
    private sparks: Spark[] = []
    private owed = 0 // fraction of a particle carried to the next frame
    private last = performance.now()

    constructor(after: Element) {
        this.canvas = document.createElement('canvas')
        this.canvas.setAttribute('aria-hidden', 'true')
        this.canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none'
        this.ctx = this.canvas.getContext('2d')
        after.after(this.canvas)
    }

    /** Each frame: `at` the icon's centre and `radius` its ring (px), or null when no zone shows; `amount` 0 to 1. */
    update(at: { x: number; y: number } | null, radius: number, amount: number, color: string, look: SparkleLook) {
        const now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000)
        this.last = now
        const ctx = this.ctx
        if (!ctx) return
        if (amount <= 0 && this.sparks.length === 0) {
            if (this.canvas.width) this.canvas.width = this.canvas.height = 0 // nothing to draw: no full-screen canvas to composite
            return
        }
        const ratio = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio)
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w
            this.canvas.height = h
        }

        if (at && amount > 0) {
            this.owed += look.perSecond * amount * dt
            for (; this.owed >= 1; this.owed--) {
                const angle = Math.random() * Math.PI * 2, d = radius * look.spread * (0.75 + Math.random() * 0.4)
                const out = 10 + Math.random() * 20
                this.sparks.push({
                    x: at.x + Math.cos(angle) * d, y: at.y + Math.sin(angle) * d,
                    vx: Math.cos(angle) * out, vy: Math.sin(angle) * out - look.rise,
                    life: 0, max: look.life * (0.6 + Math.random() * 0.8), size: look.size * (0.5 + Math.random()), phase: Math.random() * Math.PI * 2,
                })
            }
        } else this.owed = 0

        ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        ctx.clearRect(0, 0, innerWidth, innerHeight)
        ctx.globalCompositeOperation = 'lighter'
        for (let i = this.sparks.length - 1; i >= 0; i--) {
            const s = this.sparks[i]
            s.life += dt
            if (s.life >= s.max) { this.sparks.splice(i, 1); continue }
            s.x += s.vx * dt
            s.y += s.vy * dt
            s.vx *= 1 - dt * 1.5
            const t = s.life / s.max
            const twinkle = 0.65 + 0.35 * Math.sin(s.phase + s.life * look.twinkle * Math.PI * 2)
            const alpha = Math.sin(Math.PI * t) * twinkle // in, then out
            const r = s.size * (1 - 0.4 * t)
            // A soft halo in the bonus's colour round a white core: light, not confetti.
            const halo = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r * 4)
            halo.addColorStop(0, color)
            halo.addColorStop(1, color + '00') // the same colour, see-through: 'transparent' is black and greys the edge
            ctx.globalAlpha = alpha * 0.6
            ctx.fillStyle = halo
            ctx.beginPath()
            ctx.arc(s.x, s.y, r * 4, 0, Math.PI * 2)
            ctx.fill()
            ctx.globalAlpha = alpha
            ctx.fillStyle = '#fffdf2'
            ctx.beginPath()
            ctx.arc(s.x, s.y, r * 0.6, 0, Math.PI * 2)
            ctx.fill()
        }
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
    }

    clear() { this.sparks = []; this.owed = 0 }
}
