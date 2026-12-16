import * as THREE from 'three/webgpu'
import { float, mix, screenUV, texture, uniform, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type GUI from 'lil-gui'

/**
 * Émilien's backgrounds by mode (2026-12-16): easy (cow spots), medium (hearts), hard
 * (flames), "La laitière" (the milkmaid, magenta). The background crossfades to the next mode's
 * when a mode ends (logic.ts: modes, CFG.modes). Drawn behind the 3D scene in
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

export class DifficultyBackdrops {
    on = true // off: the plain pink studio gradient
    fade = 2.5 // seconds of crossfade from one background to the next
    force = 'auto' // or one of BACKDROPS' names, to look at one (debug)

    private textures: THREE.Texture[]
    // One fixed texture node per image and a weight each: swapping a texture node's texture at run
    // time did not reliably show the new one in the WebGPU renderer, so nothing is swapped.
    private weights = BACKDROPS.map((_, i) => uniform(i === 0 ? 1 : 0))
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

    /** The background node: the images crossfading, or `fallback` (the studio gradient) when off. */
    node(fallback: Node<'vec3'>) {
        // "cover": keep the image's proportions, crop what sticks out of the window.
        const r = this.u.screenAspect
        const scale = vec2(r.div(IMAGE_ASPECT).min(1), float(IMAGE_ASPECT).div(r).min(1))
        const uv = screenUV.sub(0.5).mul(scale).add(0.5)
        let images = texture(this.textures[0]).sample(uv).rgb.mul(this.weights[0])
        for (let i = 1; i < this.textures.length; i++) images = images.add(texture(this.textures[i]).sample(uv).rgb.mul(this.weights[i]))
        const back = mix(fallback, images, this.u.images)
        // The title's back layer, in its rectangle of the screen (x, y, width, height in screen UV).
        const rect = this.u.titleRect, tuv = screenUV.sub(rect.xy).div(rect.zw)
        const title = texture(this.titleTexture).sample(tuv)
        const inside = tuv.x.greaterThanEqual(0).and(tuv.x.lessThanEqual(1)).and(tuv.y.greaterThanEqual(0)).and(tuv.y.lessThanEqual(1))
        const a = title.a.mul(this.u.titleAlpha).mul(inside.select(float(1), float(0)))
        return mix(back, title.rgb, a)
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
        const p = this.progress * this.progress * (3 - 2 * this.progress) // smooth in and out
        this.weights.forEach((w, i) => { w.value = (i === this.to ? p : 0) + (i === this.from ? 1 - p : 0) })
    }

    /** Each background's share of the screen now (they add up to 1). */
    currentWeights(): number[] {
        return this.weights.map((w) => w.value as number)
    }

    addGui(parent: GUI) {
        const f = parent.addFolder('difficulty backgrounds').close()
        f.add(this, 'on').name('backgrounds by difficulty')
        f.add(this, 'force', ['auto', ...BACKDROPS.map((b) => b.name)]).name('show')
        f.add(this, 'fade', 0, 10, 0.1).name('crossfade (s)')
    }
}
