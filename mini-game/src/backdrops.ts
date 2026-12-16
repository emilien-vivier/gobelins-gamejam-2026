import * as THREE from 'three/webgpu'
import { float, mix, screenUV, texture, uniform, vec2 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import type GUI from 'lil-gui'

/**
 * Émilien's backgrounds by difficulty (2026-12-16): easy (cow spots), medium (hearts), hard
 * (flames), "La laitière" (the milkmaid, magenta). No tiers on screen: the background just
 * crossfades to the next one as the difficulty grows, with no text. Drawn behind the 3D scene in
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
 * Which background a difficulty shows: 0 easy, 1 medium, 2 hard, 3 milkmaid. `at` are the
 * difficulty levels where each next one starts (Claude's values, to confirm: about when the
 * harder moves arrive, 0:30, 1:00, 1:30 with one level per 20 s). Pure, for tests.
 */
export function backdropIndex(diff: number, at: { medium: number; hard: number; milkmaid: number }): number {
    if (diff >= at.milkmaid) return 3
    if (diff >= at.hard) return 2
    if (diff >= at.medium) return 1
    return 0
}

export class DifficultyBackdrops {
    on = true // off: the plain pink studio gradient
    at = { medium: 1.5, hard: 3, milkmaid: 4.5 } // difficulty levels
    fade = 2.5 // seconds of crossfade from one background to the next
    force = 'auto' // or one of BACKDROPS' names, to look at one (debug)

    private textures: THREE.Texture[]
    // One fixed texture node per image and a weight each: swapping a texture node's texture at run
    // time did not reliably show the new one in the WebGPU renderer, so nothing is swapped.
    private weights = BACKDROPS.map((_, i) => uniform(i === 0 ? 1 : 0))
    private u = { images: uniform(1), screenAspect: uniform(1) }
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
        return mix(fallback, images, this.u.images)
    }

    /** Each frame: aim at the difficulty's background and crossfade to it. */
    update(diff: number, dt: number) {
        this.u.images.value = this.on ? 1 : 0
        this.u.screenAspect.value = innerWidth / innerHeight
        const forced = BACKDROPS.findIndex((b) => b.name === this.force)
        const target = forced >= 0 ? forced : backdropIndex(diff, this.at)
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
        f.add(this.at, 'medium', 0, 20, 0.1).name('medium from level')
        f.add(this.at, 'hard', 0, 20, 0.1).name('hard from level')
        f.add(this.at, 'milkmaid', 0, 20, 0.1).name('milkmaid from level')
        f.add(this, 'fade', 0, 10, 0.1).name('crossfade (s)')
    }
}
