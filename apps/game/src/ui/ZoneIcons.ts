import type GUI from 'lil-gui'
import Sparkles, { type SparkleLook } from './Sparkles'

/**
 * The target zones as flat 2D icons over the canvas (Émilien's icon sheet, 2026-12-15): a ring
 * round a disc for a click, a disc with a tapering tail for a slide, a big and a small disc joined
 * by a neck for a double, a rounded hexagon for a hold. Pink, half see-through, with a dot on the
 * point to reach now that grows, as its time runs out, until it fills its disc.
 *
 * Shapes are drawn in the sheet's own units: the main disc has radius 100 and its ring 113.5, so
 * the scene only gives a centre, a ring radius in pixels and, for a slide or a double, where the
 * second point is. A first point already done stays full.
 */

const SVG = 'http://www.w3.org/2000/svg'

/** `a` blended towards `b` by `k` (0..1), both '#rrggbb'. */
export function mixHex(a: string, b: string, k: number) {
    const ca = parseInt(a.slice(1, 7), 16), cb = parseInt(b.slice(1, 7), 16)
    const ch = (c: number, s: number) => (c >> s) & 255
    const out = [16, 8, 0].map((s) => Math.round(ch(ca, s) + (ch(cb, s) - ch(ca, s)) * Math.min(1, Math.max(0, k))))
    return '#' + out.map((v) => v.toString(16).padStart(2, '0')).join('')
}
const RING = 113.5 // ring radius, sheet units (main disc: 100)
const DOT = 32 // centre dot radius (12 for a 37.4 disc in the colour sheet)
const SMALL = 61 // second disc of a double
const SMALL_RING = 74.5
const SMALL_HEX = 0.732 // a hold as second point: hexagon scale (sheet "hold 2 hold")
const JOIN = 82.521 // height where the tail or the neck leaves the main disc

const disc = (cy = 0, r = 100) => `M${r} ${cy}A${r} ${r} 0 1 1 ${-r} ${cy}A${r} ${r} 0 1 1 ${r} ${cy}Z`
const ARC_RIGHT = 'M100 0C100 34.263 82.769 64.501 56.5 82.521'
const ARC_BACK = 'C-82.769 64.501 -100 34.263 -100 0C-100 -55.228 -55.228 -100 0 -100C55.228 -100 100 -55.228 100 0Z'

/** Disc with a tail whose tip is `tip` units below the centre (286.5 in the sheet). */
function slidePath(tip: number) {
    const k = (Math.max(tip, 120) - JOIN) / (286.5 - JOIN), y = (v: number) => JOIN + (v - JOIN) * k
    return `${ARC_RIGHT}C25.359 ${y(100.5)} 20.966 ${y(286.5)} 0 ${y(286.5)}C-20.966 ${y(286.5)} -28.823 ${y(98.5)} -56.5 ${JOIN}${ARC_BACK}`
}

/** Big disc, neck and the bottom of the small disc whose centre is `d` units below (232 in the sheet). */
function doublePath(d: number) {
    d = Math.max(d, 150)
    const k = (d - 40 - JOIN) / (192 - JOIN), n = (v: number) => JOIN + (v - JOIN) * k, s = (v: number) => v + d - 232
    return `${ARC_RIGHT}C39.779 ${n(92.17)} 15 ${n(162.5)} 46 ${s(192)}`
        + `C39.097 ${s(236.62)} 9.709 ${s(286.5)} 0 ${s(286.5)}C-9.659 ${s(286.5)} -38.686 ${s(236.6)} -46 ${s(192)}`
        + `C-10 ${n(154)} -41.573 ${n(91.14)} -56.5 ${JOIN}${ARC_BACK}`
}

const HEX = 'M44.175 -100C52.733 -100 60.643 -95.45 64.936 -88.05L109.016 -12.05C113.335 -4.6 113.335 4.59 109.016 12.04'
    + 'L64.936 88.04C60.643 95.44 52.733 100 44.175 100H-44.175C-52.733 100 -60.643 95.44 -64.936 88.04L-109.016 12.04'
    + 'C-113.335 4.59 -113.335 -4.6 -109.016 -12.05L-64.936 -88.05C-60.643 -95.45 -52.733 -100 -44.175 -100Z'
const HEX_RING = 'M43.118 -112C56.663 -112 69.185 -104.79 75.984 -93.08L118.93 -19.08C125.774 -7.28 125.774 7.27 118.93 19.07'
    + 'L75.984 93.07C69.185 104.79 56.663 112 43.118 112H-43.118C-56.663 112 -69.185 104.79 -75.984 93.07L-118.93 19.07'
    + 'C-125.775 7.27 -125.775 -7.28 -118.93 -19.08L-75.984 -93.08C-69.185 -104.79 -56.663 -112 -43.118 -112Z'

/** Scales a path of absolute commands (M L C H Z) by `k` and moves it down by `dy`. */
function moved(path: string, k: number, dy: number) {
    let cmd = '', i = 0
    return path.replace(/[A-Za-z]|-?\d*\.?\d+/g, (t) => {
        if (/[A-Za-z]/.test(t)) { cmd = t; i = 0; return t }
        const y = cmd !== 'H' && i++ % 2 === 1
        return ' ' + (+t * k + (y ? dy : 0)).toFixed(3)
    })
}

export type IconKind = 'click' | 'slide' | 'double' | 'hold'
export type PointShape = 'click' | 'hold' // disc or rounded hexagon

export interface Point { x: number; y: number }

export interface ZoneView {
    kind: IconKind
    at: Point // centre of the main disc, px
    radius: number // ring radius, px
    to?: Point // slide: where to let go; double: centre of the second disc (px)
    stage: 0 | 1 // 1: the first point is done, `to` is the one to reach
    fill: number // 0..1, share of the time used: the dot grows from its size to its disc's
    first?: PointShape // the point at `at` (default click)
    second?: PointShape // a double's point at `to` (default click)
    held?: number // 0..1, progress of the hold point to reach now: its ring disappears
    inside: boolean // the hand is in the part to reach now
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element) {
    const e = document.createElementNS(SVG, tag)
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v))
    parent?.append(e)
    return e
}

let ids = 0

const lengths = new Map<string, number>()
/** Length of a ring path in sheet units, cached by its shape. */
function ringLength(path: SVGPathElement) {
    const d = path.getAttribute('d') ?? ''
    let len = lengths.get(d)
    if (len === undefined) { len = d ? path.getTotalLength() : 0; lengths.set(d, len) }
    return len
}

/** One zone icon: body, the fills clipped to its parts, ring outlines and the centre dot. */
class Icon {
    readonly g: SVGGElement
    private body: SVGGElement
    private bodyPath: SVGPathElement
    private fills: SVGGElement
    private clips: { path: SVGPathElement; rect: SVGRectElement }[] = []
    private rings: SVGGElement
    private ring: SVGPathElement
    private ring2: SVGPathElement
    private dot: SVGPathElement

    constructor(svg: SVGSVGElement, defs: SVGDefsElement) {
        this.g = el('g', {}, svg)
        this.body = el('g', {}, this.g)
        this.bodyPath = el('path', {}, this.body)
        // Opaque children in a see-through group: where two parts overlap, the colour does not add up.
        this.fills = el('g', {}, this.g)
        for (let i = 0; i < 2; i++) {
            const id = `zoneIconClip${ids++}`
            const clip = el('clipPath', { id, clipPathUnits: 'userSpaceOnUse' }, defs)
            const g = el('g', { 'clip-path': `url(#${id})` }, this.fills)
            this.clips.push({ path: el('path', {}, clip), rect: el('rect', { x: -200, width: 400 }, g) })
        }
        this.rings = el('g', { fill: 'none' }, this.g)
        this.ring = el('path', { 'vector-effect': 'non-scaling-stroke' }, this.rings)
        this.ring2 = el('path', { 'vector-effect': 'non-scaling-stroke' }, this.rings)
        this.dot = el('path', {}, this.g)
    }

    hide() { this.g.setAttribute('display', 'none') }

    /**
     * `parts`: the clip shape and the band [top, bottom] that fills, per part (at most two).
     * `dot`: the timer, a disc or a hexagon (hold) at height `y` that grows from the dot's size to `r`.
     * `left`: share of each ring still drawn (a hold's ring disappears as it is held).
     */
    draw(at: Point, scale: number, angle: number, style: IconStyle, color: string, shape: string, ring: string, ring2: string,
        parts: { clip: string; top: number; bottom: number; fill: number }[], dot: { y: number; r: number; hex: boolean }, grow: number,
        left: [number, number] = [1, 1]) {
        this.g.removeAttribute('display')
        this.g.setAttribute('transform', `translate(${at.x} ${at.y}) rotate(${angle}) scale(${scale})`)
        this.body.setAttribute('opacity', String(style.body))
        this.body.setAttribute('fill', color)
        this.bodyPath.setAttribute('d', shape)
        this.fills.setAttribute('opacity', String(style.fill))
        this.fills.setAttribute('fill', color)
        this.clips.forEach((c, i) => {
            const p = parts[i], h = p ? (p.bottom - p.top) * Math.max(0, Math.min(1, p.fill)) : 0
            c.path.setAttribute('d', p?.clip ?? '')
            c.rect.setAttribute('y', String(p ? p.bottom - h : 0))
            c.rect.setAttribute('height', String(h))
        })
        this.rings.setAttribute('stroke', color)
        this.rings.setAttribute('stroke-opacity', String(style.ringOpacity))
        this.rings.setAttribute('stroke-width', String(style.ring))
        this.ring.setAttribute('d', ring)
        this.ring2.setAttribute('d', ring2)
        // A non-scaling stroke is dashed in screen pixels, so the dash is the ring's length on screen
        // times the share left. (pathLength mixed both units: the ring stayed whole until the very end.)
        const dash = (path: SVGPathElement, v: number) => {
            if (v >= 1) return path.setAttribute('stroke-dasharray', 'none')
            const len = ringLength(path) * scale
            path.setAttribute('stroke-dasharray', `${Math.max(0, v) * len} ${len}`)
        }
        dash(this.ring, left[0])
        dash(this.ring2, left[1])
        const r = DOT + (Math.max(DOT, dot.r) - DOT) * Math.max(0, Math.min(1, grow))
        this.dot.setAttribute('d', dot.hex ? moved(HEX, r / 100, dot.y) : disc(dot.y, r))
        this.dot.setAttribute('fill', color)
        this.dot.setAttribute('opacity', String(style.dot))
    }
}

interface IconStyle { body: number; fill: number; dot: number; ring: number; ringOpacity: number }

export default class ZoneIcons {
    // Colours and opacities from the colour sheet; tweakable in the debug GUI (rule C7).
    color = '#ffb2c2' // the zone to do now
    nextColor = '#ffccdd' // the zone after it
    bodyOpacity = 0.4
    fillOpacity = 0.8 // a first point already done
    dotOpacity = 0.8
    nextOpacity = 1 // the whole next zone
    showNext = false // Émilien: one indicator only, so the next zone is not previewed
    ringWidth = 2 // px
    ringWidthInside = 4 // px, when the hand is in the part to reach
    size = 1 // ring radius, times the height of the zone that counts
    tailOver = 30 // sheet units: the slide's tip goes this far past the point to let go
    shakeTime = 0.4 // s: a missed or failed zone shakes sideways while it fades out
    shakeAmount = 10 // px, at the start
    shakeSpeed = 9 // shakes per second
    /**
     * The bonuses (Émilien, 2026-12-17), set each frame by the game: the icon turns `color` (gold for
     * x10, blue for slow-mo) as `amount` goes 0 to 1, glows, and light particles rise round it.
     */
    bonus = { amount: 0, color: '#ffc83d', glow: 10 }
    sparkleLook: SparkleLook = { perSecond: 30, size: 3.2, life: 1.1, rise: 45, spread: 1.05, twinkle: 3 }

    private svg: SVGSVGElement
    private current: Icon
    private next: Icon
    private ghost?: { g: SVGGElement; start: number } // the zone that was just missed, shaking out
    private sparkles: Sparkles

    constructor(after: Element) {
        this.svg = el('svg', { 'aria-hidden': 'true' })
        this.svg.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;overflow:visible'
        const defs = el('defs', {}, this.svg)
        this.next = new Icon(this.svg, defs)
        this.current = new Icon(this.svg, defs)
        after.after(this.svg)
        this.sparkles = new Sparkles(this.svg)
        this.hide()
    }

    hide() {
        this.current.hide()
        this.next.hide()
        this.shake()
        this.svg.style.filter = ''
        this.sparkles.update(null, 0, 0, this.bonus.color, this.sparkleLook)
    }

    /** The zone on screen was missed or failed: a copy of it shakes and fades out instead of vanishing. */
    fail() {
        this.ghost?.g.remove()
        if (this.current.g.getAttribute('display') === 'none') return (this.ghost = undefined)
        const g = el('g', {}, this.svg)
        g.append(this.current.g.cloneNode(true))
        this.ghost = { g, start: performance.now() }
    }

    private shake() {
        if (!this.ghost) return
        const t = (performance.now() - this.ghost.start) / 1000 / this.shakeTime
        if (t >= 1) { this.ghost.g.remove(); this.ghost = undefined; return }
        const dx = this.shakeAmount * (1 - t) * Math.sin(t * this.shakeTime * this.shakeSpeed * 2 * Math.PI)
        this.ghost.g.setAttribute('transform', `translate(${dx} 0)`)
        this.ghost.g.setAttribute('opacity', String(1 - t * t))
    }

    update(zone: ZoneView | null, next: { at: Point; radius: number } | null) {
        this.shake()
        if (!zone) return this.hide()
        const scale = zone.radius / RING
        // The bonus's tint, glow and particles.
        const b = this.bonus, color = b.amount > 0 ? mixHex(this.color, b.color, b.amount) : this.color
        this.svg.style.filter = b.amount > 0 && b.glow > 0 ? `drop-shadow(0 0 ${(b.glow * b.amount).toFixed(1)}px ${b.color})` : ''
        this.sparkles.update(zone.at, zone.radius, b.amount, b.color, this.sparkleLook)
        const style: IconStyle = {
            body: this.bodyOpacity, fill: this.fillOpacity, dot: this.dotOpacity,
            ring: zone.inside ? this.ringWidthInside : this.ringWidth, ringOpacity: 1,
        }
        // The icon is turned so its second point lies on the line to `to` (straight down on screen if the teat is).
        let angle = 0, d = 0
        if (zone.to) {
            const dx = zone.to.x - zone.at.x, dy = zone.to.y - zone.at.y
            angle = -Math.atan2(dx, dy) * 180 / Math.PI
            d = Math.hypot(dx, dy) / scale
        }
        // A hexagon holds the disc of the same size, so a tail or a neck joins it the same way.
        const firstHold = zone.kind === 'hold' || zone.first === 'hold', secondHold = zone.second === 'hold'
        const big = firstHold ? HEX : disc(), bigRing = firstHold ? HEX_RING : disc(0, RING)
        const done = zone.stage === 1
        // A hold's ring disappears as it is held; its timer is a hexagon growing inside it.
        const held = 1 - (zone.held ?? 0)
        const parts = done ? [{ clip: big, top: -100, bottom: 100, fill: 1 }] : []
        const left: [number, number] = done ? [1, secondHold ? held : 1] : [firstHold ? held : 1, 1]
        const dot = done ? { y: d, r: secondHold ? SMALL_HEX * 100 : SMALL, hex: secondHold } : { y: 0, r: 100, hex: firstHold }
        switch (zone.kind) {
            case 'click':
            case 'hold':
                this.current.draw(zone.at, scale, 0, style, color, big, bigRing, '', parts, { ...dot, y: 0 }, zone.fill, left)
                break
            case 'slide': {
                const shape = slidePath(d + this.tailOver) + (firstHold ? HEX : '')
                this.current.draw(zone.at, scale, angle, style, color, shape, bigRing, '', parts, { ...dot, hex: !done && firstHold }, zone.fill, left)
                break
            }
            case 'double': {
                d = Math.max(d, 150)
                dot.y = done ? d : 0
                const small = secondHold ? moved(HEX, SMALL_HEX, d) : disc(d, SMALL)
                const smallRing = secondHold ? moved(HEX_RING, SMALL_HEX, d) : disc(d, SMALL_RING)
                const shape = doublePath(d) + small + (firstHold ? HEX : '')
                this.current.draw(zone.at, scale, angle, style, color, shape, bigRing, smallRing, parts, dot, zone.fill, left)
                break
            }
        }
        if (!next || !this.showNext) return this.next.hide()
        const n = next.radius / RING
        const nextStyle: IconStyle = { body: this.bodyOpacity * this.nextOpacity, fill: 0, dot: this.dotOpacity * this.nextOpacity, ring: this.ringWidth, ringOpacity: this.nextOpacity }
        this.next.draw(next.at, n, 0, nextStyle, this.nextColor, disc(), disc(0, RING), '', [], { y: 0, r: 100, hex: false }, 0)
    }

    addGui(parent: GUI) {
        const f = parent.addFolder('zone icons')
        f.addColor(this, 'color').name('zone colour')
        f.addColor(this, 'nextColor').name('next zone colour')
        f.add(this, 'bodyOpacity', 0, 1, 0.01).name('body opacity')
        f.add(this, 'fillOpacity', 0, 1, 0.01).name('done point opacity')
        f.add(this, 'dotOpacity', 0, 1, 0.01).name('dot opacity')
        f.add(this, 'showNext').name('show the next zone')
        f.add(this, 'nextOpacity', 0, 1, 0.01).name('next zone opacity')
        f.add(this, 'ringWidth', 0.5, 8, 0.1).name('ring width (px)')
        f.add(this, 'ringWidthInside', 0.5, 10, 0.1).name('ring width, hand in (px)')
        f.add(this, 'size', 0.3, 3, 0.01).name('size (x zone height)')
        f.add(this, 'tailOver', 0, 120, 1).name('slide tip past the end')
        f.add(this, 'shakeTime', 0.05, 1.5, 0.01).name('error shake time (s)')
        f.add(this, 'shakeAmount', 0, 40, 0.5).name('error shake (px)')
        f.add(this, 'shakeSpeed', 1, 30, 0.5).name('error shakes per second')
        return f
    }
}
