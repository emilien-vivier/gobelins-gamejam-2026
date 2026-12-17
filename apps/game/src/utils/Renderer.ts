import * as THREE from 'three/webgpu'
import PostFx from '@gob/post/PostFx'
import { addPostGui } from '@gob/post/postGui'
import { withDefaults } from '@gob/post/preset'
import presetFile from '@gob/post/game.post.json'
import type Experience from '../Experience'

// No tone mapping, only the sRGB output conversion: the plastic materials tone-map themselves
// (AgX in their look). The post-processing preset (packages/post/src/game.post.json) adds bloom,
// colour grading and a vignette when it is enabled; while it is off (now) the scene is drawn
// straight to the canvas.
export default class Renderer {
    public instance: THREE.WebGPURenderer
    public initialized = false
    /** Resolves once the GPU backend is ready: the world is built after it (the lighting needs it). */
    public ready: Promise<void>
    public post: PostFx

    // Visual values (dev rule C6), each with a GUI control (C7).
    public params = {
        clearColor: '#c9cdd3',
        // Pixels drawn per CSS pixel, at most (performance audit, 2026-12-17): the frame's cost grows with
        // its square, x2.6 from 1 to 2. 1.5 still looks sharp on a Retina screen; a screen at 1 (the
        // arcade cabinet's, most PC monitors) is not affected. Set by the quality level (utils/Quality.ts,
        // GUI folder "quality").
        maxPixelRatio: 1.5,
    }

    private experience: Experience

    constructor(experience: Experience) {
        this.experience = experience

        this.instance = new THREE.WebGPURenderer({
            canvas: experience.canvas,
            antialias: true,
        })
        this.instance.toneMapping = THREE.NoToneMapping
        this.instance.outputColorSpace = THREE.SRGBColorSpace
        // No shadows at all (Émilien, 2026-12-17: not needed); the studio lighting's sun casts none either (MilkingWorld).
        this.instance.shadowMap.enabled = false
        this.instance.setClearColor(this.params.clearColor, 1)
        this.resize()

        const folder = experience.helpers.GUI.addFolder('renderer')
        folder.addColor(this.params, 'clearColor').name('clear colour').onChange((hex: string) => this.instance.setClearColor(hex))

        this.post = new PostFx(this.instance, experience.scene, experience.camera.instance, withDefaults(presetFile as never))
        addPostGui(experience.helpers.GUI, this.post)

        this.ready = this.instance.init().then(() => {
            this.initialized = true
        })
    }

    public resize() {
        const { width, height, pixelRatio } = this.experience.sizes
        this.instance.setSize(width, height)
        this.instance.setPixelRatio(Math.min(pixelRatio, this.params.maxPixelRatio))
    }

    public update() {
        if (!this.initialized) return
        this.post.render()
    }
}
