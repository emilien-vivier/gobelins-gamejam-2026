import { BADGES } from './juicy'
import { splitPoints, springPop } from '../game/rewards'
import { TIER_LABEL, type Tier } from '../game/logic'

// Émilien's speed tier badges (2026-12-17): the tier's word in his font (Modulator) with a left-to-right
// gradient, on his background SVG for that tier (public/rewards/<Name>BG.svg, unchanged), with milk
// drops that dive into the score. The streak's "x 1.3" has no SVG of his yet: a cloud traced from his mock-up.

/** His background SVG for each tier, its own size (px, from its viewBox) and where the word's centre goes on it (share of its size: the cloud's body, not its small drops). */
export const TIER_ART: Record<Tier, { src: string; w: number; h: number; cx: number; cy: number }> = {
    timide: { src: '/rewards/TimideBG.svg', w: 214, h: 163, cx: 0.46, cy: 0.52 },
    chauffe: { src: '/rewards/CachauffeBG.svg', w: 281, h: 175, cx: 0.5, cy: 0.5 },
    infatigable: { src: '/rewards/InfatigableBG.svg', w: 281, h: 155, cx: 0.52, cy: 0.52 },
}

/** The lettering's gradient of each tier, left to right (picked from his mock-up). */
export const TIER_COLORS: Record<Tier, [string, string, string]> = {
    timide: ['#7a260c', '#b8641c', '#f2b83c'], // brown to gold
    chauffe: ['#e02a2a', '#ec4b3a', '#f6a173'], // red to orange
    infatigable: ['#6c0f8f', '#9b2db0', '#f2b2f8'], // purple to pink
}

/** The INFATIGABLE streak's multiplier lettering, top left to bottom right (his "x 1.5" mock-up): red to orange. */
export const STREAK_COLORS: [string, string, string] = ['#e8302c', '#ec4636', '#f29a60']

// The cloud of his mock-ups, traced from his "x 1.5" badge in a 100 x 100 box (clockwise from the top
// left): round lobes, a dent on the right and a notch underneath. Each tier flips it its own way.
const CLOUD: [number, number][] = [
    [8, 14], [33, 1], [44, 5], [61, 9], [83, 14], [91, 34], [92, 44], [99, 62], [98, 81], [85, 100],
    [68, 94], [62, 78], [54, 75], [46, 83], [29, 92], [8, 83], [0, 55], [3, 31],
]
const FLIP: Record<Tier | 'streak', [boolean, boolean]> = { timide: [false, false], chauffe: [true, false], infatigable: [false, true], streak: [false, false] }

/** The cloud as a smooth closed path (Catmull-Rom through its points, as cubic Béziers: no corner), flipped if asked. */
export function blobPath(flipX = false, flipY = false): string {
    const p = CLOUD.map(([x, y]) => [flipX ? 100 - x : x, flipY ? 100 - y : y])
    const n = p.length, at = (i: number) => p[(i + n) % n]
    let d = `M${at(0)[0]} ${at(0)[1]}`
    for (let i = 0; i < n; i++) {
        const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]
        const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]
        d += `C${c1[0].toFixed(2)} ${c1[1].toFixed(2)} ${c2[0].toFixed(2)} ${c2[1].toFixed(2)} ${p2[0]} ${p2[1]}`
    }
    return d + 'Z'
}

/** A badge's inner HTML: the cream cloud (stretched to the words) and the words in a gradient. */
function cloudHtml(kind: Tier | 'streak', words: string, gradient: string): string {
    const id = 'tb' + kind
    return `<svg class="blob" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fbe6cf"/><stop offset="0.48" stop-color="#ffffff"/><stop offset="1" stop-color="#fbe4d0"/></linearGradient></defs>
<path fill="url(#${id})" d="${blobPath(...FLIP[kind])}"/></svg>
<span class="word" style="background-image:${gradient}">${words}</span>`
}

/** A tier badge's HTML: his background SVG, and his word for it on top, left to right in its colours, in its weight. */
export function badgeHtml(tier: Tier): string {
    const [a, b, c] = TIER_COLORS[tier], art = TIER_ART[tier], B = BADGES
    const weight = tier === 'infatigable' ? B.weightInfatigable : tier === 'chauffe' ? B.weightChauffe : B.weightTimide
    return `<img class="bg" src="${art.src}" alt="" width="${art.w}" height="${art.h}">
<span class="word" style="left:${art.cx * 100}%;top:${art.cy * 100}%;font-weight:${weight};font-variation-settings:'wdth' ${B.fontWidth};background-image:linear-gradient(90deg,${a},${b} 45%,${c})">${TIER_LABEL[tier]}</span>`
}

/** The streak badge's HTML: a small "x", then the multiplier (one decimal, as in his "x 1.5"). */
export function streakHtml(multiplier: number): string {
    const [a, b, c] = STREAK_COLORS
    return cloudHtml('streak', `<small>x</small> ${multiplier.toFixed(1)}`, `linear-gradient(135deg,${a},${b} 40%,${c})`)
}

const easeIn = (t: number) => t * t * t

interface Drop { el: HTMLElement; points: number; x: number; y: number; size: number; delay: number; landed: boolean }

/** What a badge shows and carries. */
export interface BadgeSpec {
    html: string
    className: string
    points: number // shared between its drops
    drops: number
    scale: number
    delay: number // s before it pops (the streak badge comes just after the tier's)
    fit?: number // on his background SVGs: the word's width (px, before scaling)
}

/**
 * One badge's life: pops in with a spring where the zone was validated, stays, then shrinks away while
 * its milk drops dive into the score with an ease-in. `update` returns the points that landed this frame.
 */
export default class TierBadge {
    public t = 0
    public done = false
    private el: HTMLElement
    private drops: Drop[] = []
    public x: number
    public y: number
    /** Its full size on screen once popped (px). */
    public size = { w: 0, h: 0 }
    private scale: number
    private spin: number

    /** The badge for a tier: the faster, the bigger and the more drops. */
    static forTier(tier: Tier, points: number, boost: number): BadgeSpec {
        const B = BADGES
        const scale = B.size * boost * (tier === 'infatigable' ? B.sizeInfatigable : tier === 'chauffe' ? B.sizeChauffe : B.sizeTimide)
        const drops = tier === 'infatigable' ? B.dropsInfatigable : tier === 'chauffe' ? B.dropsChauffe : B.dropsTimide
        return { html: badgeHtml(tier), className: 'art ' + tier, points, drops, scale, delay: 0, fit: B.wordFit * TIER_ART[tier].w }
    }

    /** The INFATIGABLE streak's multiplier badge: looks only, its drops carry no points (the tier's carry them, multiplied). */
    static forStreak(multiplier: number, boost: number): BadgeSpec {
        const B = BADGES
        return { html: streakHtml(multiplier), className: 'streak', points: 0, drops: B.streakDrops, scale: B.size * boost * B.streakSize, delay: B.streakDelay }
    }

    private delay: number
    private fit: number // the word's width to reach (px), 0 once done or not asked
    private tilt: number // degrees, drawn once: the badge keeps it after its pop (Émilien, ±5°)

    constructor(layer: HTMLElement, spec: BadgeSpec, x: number, y: number) {
        const B = BADGES
        this.x = x
        this.y = y
        this.scale = spec.scale
        this.delay = spec.delay
        this.tilt = (Math.random() * 2 - 1) * B.tilt
        this.spin = (spec.points + Math.round(x)) % 2 ? 1 : -1 // which way it swings, so two in a row differ

        // The drops first, so they are behind the blob (they come out from behind it).
        const shares = splitPoints(spec.points, spec.drops)
        this.el = document.createElement('div')
        this.el.className = 'badge ' + spec.className
        this.el.innerHTML = spec.html
        const n = shares.length
        shares.forEach((share, i) => {
            const el = document.createElement('div')
            el.className = 'drop'
            layer.append(el)
            // Around the blob's edge, spread evenly from a tier-dependent start; small and big ones.
            const a = (i / n) * Math.PI * 2 + 0.6 + n * 0.3
            const size = 10 + ((i * 7 + n * 3) % 4) * 5
            el.style.width = el.style.height = size + 'px'
            this.drops.push({ el, points: share, x: Math.cos(a), y: Math.sin(a), size, delay: i * B.dropStagger, landed: false })
        })
        layer.append(this.el)
        this.fit = spec.fit ?? 0
        this.fitWord()
        // The blob's size (half), to place the drops on its edge.
        this.size = { w: this.el.offsetWidth * this.scale, h: this.el.offsetHeight * this.scale }
        const w = this.size.w * 0.62, h = this.size.h * 0.75
        for (const d of this.drops) {
            d.x = this.x + d.x * w
            d.y = this.y + d.y * h
        }
    }

    /** On his SVGs the word is sized to fit the cloud, whatever the font's width; retried until the word is laid out. */
    private fitWord() {
        const word = this.fit ? this.el.querySelector<HTMLElement>('.word') : null
        if (!word || word.offsetWidth <= 0) return
        word.style.fontSize = (parseFloat(getComputedStyle(word).fontSize) * this.fit) / word.offsetWidth + 'px'
        this.fit = 0
    }

    /** The points still on their way to the score. */
    get flying() {
        let p = 0
        for (const d of this.drops) if (!d.landed) p += d.points
        return p
    }

    /** One frame; (tx, ty): the score's digits on screen. Returns the points that landed this frame. */
    update(dt: number, tx: number, ty: number): number {
        const B = BADGES
        this.t += dt
        if (this.fit) this.fitWord()
        if (this.t < this.delay) {
            this.el.style.transform = 'scale(0)'
            for (const d of this.drops) d.el.style.transform = 'scale(0)'
            return 0
        }
        const t = this.t - this.delay
        const pop = springPop(t, B.popFreq, B.popDamp)
        const leave = t - B.holdTime - 0.25 // the pop has mostly settled after about 0.25 s
        const out = Math.min(1, Math.max(0, leave / Math.max(0.01, B.outTime)))
        // The badge: spring in (with a swing), then shrink away fast.
        const s = this.scale * pop * (1 - easeIn(out))
        const rot = this.tilt + B.wobble * this.spin * Math.exp(-B.popDamp * t) * Math.sin(B.popFreq * t)
        this.el.style.transform = `translate(${this.x}px, ${this.y}px) translate(-50%, -50%) rotate(${rot}deg) scale(${Math.max(0, s)})`
        this.el.style.opacity = out >= 1 ? '0' : '1'

        // The drops: out from behind the blob with the same spring, then each dives into the score, accelerating.
        let landed = 0, alive = false
        for (const d of this.drops) {
            if (d.landed) continue
            const fly = (leave - d.delay) / Math.max(0.01, B.dropFlyTime)
            if (fly >= 1) {
                d.landed = true
                d.el.remove()
                landed += d.points
                continue
            }
            alive = true
            const appear = springPop(t - d.delay * 0.5, B.popFreq, B.popDamp)
            // From the badge's centre to the drop's place on the edge (the pop) ...
            let x = this.x + (d.x - this.x) * appear, y = this.y + (d.y - this.y) * appear, k = 0
            if (fly > 0) {
                // ... then a straight dive into the score: ease-in (slow start, faster and faster).
                k = easeIn(fly)
                x += (tx - x) * k
                y += (ty - y) * k
            }
            const ds = Math.max(0, appear) * (1 + (B.dropEndScale - 1) * k) * this.scale
            d.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${ds})`
        }
        if (!alive && out >= 1) {
            this.el.remove()
            this.done = true
        }
        return landed
    }

    remove() {
        this.el.remove()
        for (const d of this.drops) d.el.remove()
        this.done = true
    }
}
