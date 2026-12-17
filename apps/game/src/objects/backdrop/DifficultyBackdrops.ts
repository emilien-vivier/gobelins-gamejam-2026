import * as THREE from 'three/webgpu'
import { Fn, If, float, mix, screenUV, texture, uniform, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type GUI from 'lil-gui'

/**
 * Émilien's backgrounds by mode (2026-12-16): easy (cow spots), medium (hearts), hard
 * (flames), "La laitière" (the milkmaid, magenta). The background crossfades to the next mode's
 * when a mode ends (logic.ts: modes, GAME_CONFIG.modes). Drawn behind the 3D scene in
 * screen space, cropped to fill the window ("cover"). Files: public/backgrounds/ (his images,
 * their blurred white rims cropped off).
 */
export const BACKDROPS = [
    { name: 'easy', url: '/backgrounds/easy.jpg' },
    { name: 'medium', url: '/backgrounds/medium.jpg' },
    { name: 'hard', url: '/backgrounds/hard.jpg' },
    { name: 'milkmaid', url: '/backgrounds/milkmaid.jpg' },
] as const
const IMAGE_ASPECT = 1536 / 1064

/**
 * How the next background comes down, 0 -> 1 (where its bottom edge is). Claude's pick, to confirm:
 * outBack, fast then a small overshoot past the bottom and back. Pure, for tests. `outBack` takes
 * the overshoot strength as a second argument (`DifficultyBackdrops.overshoot`, debug panel); the
 * others ignore a second argument.
 */
export const EASINGS = {
    outBack: (t: number, overshoot = 1.2) => 1 + (overshoot + 1) * (t - 1) ** 3 + overshoot * (t - 1) ** 2,
    outBounce: (t: number) => {
        const n = 7.5625, d = 2.75
        if (t < 1 / d) return n * t * t
        if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75
        if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375
        return n * (t -= 2.625 / d) * t + 0.984375
    },
    inOutCubic: (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
    outExpo: (t: number) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
}

export default class DifficultyBackdrops {
    on = true // off: the plain pink studio gradient
    fade = 0.5 // seconds for the next background to come down (Émilien, 2026-12-16, to confirm)
    easing: keyof typeof EASINGS = 'outExpo' // how it comes down (Émilien, 2026-12-16, to confirm; debug panel)
    overshoot = 3 // outBack's overshoot strength, past the bottom before it settles (debug panel)
    force = 'auto' // or one of BACKDROPS' names, to look at one (debug)

    private textures: THREE.Texture[]
    // One fixed texture node per image and a weight each: swapping a texture node's texture at run
    // time did not reliably show the new one in the WebGPU renderer, so nothing is swapped.
    private weights = BACKDROPS.map((_, i) => uniform(i === 0 ? 1 : 0)) // for the lights (moods.ts)
    // The new background comes down from the top (Émilien, 2026-12-16): per image, whether it is the
    // one coming in (1) or the one it covers (1 at `from`), and where the newcomer's bottom edge is.
    private isTo = BACKDROPS.map((_, i) => uniform(i === 0 ? 1 : 0))
    private isFrom = BACKDROPS.map(() => uniform(0))
    private edge = uniform(1) // screen UV, from the top: the newcomer covers above it
    private u = { images: uniform(1), screenAspect: uniform(1), titleAlpha: uniform(0), titleRect: uniform(new THREE.Vector4(0, 0, 1, 1)) }
    /** The title card's back layer (Émilien's SVG drawn into a canvas): behind the udder, over the background. */
    readonly titleCanvas = Object.assign(document.createElement('canvas'), { width: 2048, height: 768 })
    private titleTexture = Object.assign(new THREE.CanvasTexture(this.titleCanvas), { flipY: false, colorSpace: THREE.SRGBColorSpace })
    private from = 0
    private to = 0
    private progress = 1

    constructor() {
        const loader = new THREE.TextureLoader()
        this.textures = BACKDROPS.map((b) => {
            const t = loader.load(b.url)
            t.colorSpace = THREE.SRGBColorSpace
            t.flipY = false // sampled with screenUV, whose y runs from the top
            return t
        })
    }

    /** The background node: the images (the next one sliding down over the last), or `fallback` (the studio gradient) when off. */
    node(fallback: Node<'vec3'>) {
        // Only the images on screen are read (performance audit, 2026-12-17): each read sits in a branch
        // on its uniform, so a pixel reads one image (two during a slide) instead of eight, and the title
        // card only while it shows. The branches depend on uniforms only, so every pixel takes the same
        // one (no cost from divergence, mipmaps unaffected) and the result is the same as summing them all.
        return Fn(() => {
            const back = vec3(fallback).toVar()
            If(this.u.images.greaterThan(0), () => {
                // "cover": keep the image's proportions, crop what sticks out of the window.
                const r = this.u.screenAspect
                const scale = vec2(r.div(IMAGE_ASPECT).min(1), float(IMAGE_ASPECT).div(r).min(1))
                const uv = screenUV.sub(0.5).mul(scale).add(0.5)
                // The newcomer slides down: it is drawn above `edge`, shifted so its bottom sits on the edge.
                const covered = screenUV.y.lessThan(this.edge).select(float(1), float(0))
                const slid = vec2(uv.x, uv.y.sub(this.edge).add(1))
                const images = vec3(0).toVar()
                for (let i = 0; i < this.textures.length; i++) {
                    const t = texture(this.textures[i])
                    If(this.isTo[i].greaterThan(0), () => { images.addAssign(t.sample(slid).rgb.mul(this.isTo[i]).mul(covered)) })
                    If(this.isFrom[i].greaterThan(0), () => { images.addAssign(t.sample(uv).rgb.mul(this.isFrom[i]).mul(covered.oneMinus())) })
                }
                back.assign(mix(fallback, images, this.u.images))
            })
            // The title's back layer, in its rectangle of the screen (x, y, width, height in screen UV).
            If(this.u.titleAlpha.greaterThan(0), () => {
                const rect = this.u.titleRect, tuv = screenUV.sub(rect.xy).div(rect.zw)
                const title = texture(this.titleTexture).sample(tuv)
                const inside = tuv.x.greaterThanEqual(0).and(tuv.x.lessThanEqual(1)).and(tuv.y.greaterThanEqual(0)).and(tuv.y.lessThanEqual(1))
                const a = title.a.mul(this.u.titleAlpha).mul(inside.select(float(1), float(0)))
                back.assign(mix(back, title.rgb, a))
            })
            return back
        })()
    }

    /** The title's back layer: where it is on screen (pixels) and how visible; call after drawing into titleCanvas. */
    setTitle(rect: { x: number; y: number; w: number; h: number }, alpha: number, redrawn = false) {
        this.u.titleRect.value.set(rect.x / innerWidth, rect.y / innerHeight, rect.w / innerWidth, rect.h / innerHeight)
        this.u.titleAlpha.value = alpha
        if (redrawn) this.titleTexture.needsUpdate = true
    }

    /** Each frame: aim at the mode's background and crossfade to it. */
    update(mode: number, dt: number) {
        this.u.images.value = this.on ? 1 : 0
        this.u.screenAspect.value = innerWidth / innerHeight
        const forced = BACKDROPS.findIndex((b) => b.name === this.force)
        const target = forced >= 0 ? forced : Math.max(0, Math.min(BACKDROPS.length - 1, mode))
        if (this.progress >= 1 && target !== this.to) {
            this.from = this.to
            this.to = target
            this.progress = 0
        }
        this.progress = Math.min(1, this.progress + dt / Math.max(0.01, this.fade))
        const e = this.easing === 'outBack' ? EASINGS.outBack(this.progress, this.overshoot) : EASINGS[this.easing](this.progress)
        this.edge.value = e
        this.isTo.forEach((u, i) => { u.value = i === this.to ? 1 : 0 })
        this.isFrom.forEach((u, i) => { u.value = i === this.from && this.progress < 1 ? 1 : 0 })
        const p = Math.max(0, Math.min(1, e)) // the lights follow how much of the screen the newcomer covers
        this.weights.forEach((w, i) => { w.value = (i === this.to ? p : 0) + (i === this.from ? 1 - p : 0) })
    }

    /** Each background's share of the screen now (they add up to 1). */
    currentWeights(): number[] {
        return this.weights.map((w) => w.value as number)
    }

    addGui(parent: GUI) {
        const f = parent.addFolder('difficulty backgrounds') // open: Émilien is tuning the slide (fade, easing, overshoot)
        f.add(this, 'on').name('backgrounds by difficulty')
        f.add(this, 'force', ['auto', ...BACKDROPS.map((b) => b.name)]).name('show')
        f.add(this, 'fade', 0, 10, 0.05).name('slide down (s)')
        f.add(this, 'easing', Object.keys(EASINGS)).name('slide easing')
        f.add(this, 'overshoot', 0, 3, 0.05).name('outBack overshoot')
    }
}
