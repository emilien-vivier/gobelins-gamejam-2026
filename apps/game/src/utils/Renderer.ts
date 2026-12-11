import * as THREE from 'three/webgpu'
import { Inspector } from 'three/addons/inspector/Inspector.js'
import PostFx from '@gob/post/PostFx'
import { addPostGui } from '@gob/post/postGui'
import { withDefaults } from '@gob/post/preset'
import { savePreset } from '@gob/post/presetStore'
import presetFile from '@gob/post/game.post.json'
import type Experience from '../Experience'

// No tone mapping, only the sRGB output conversion, so the painted (unlit) materials show their
// colours as authored. The post-processing preset (packages/post/src/game.post.json, tuned with
// `pnpm start:tools-post-tuner`) adds bloom, colour grading and a vignette when it is enabled;
// when it is off the scene is drawn straight to the canvas, as before.
export default class Renderer {
    public instance: THREE.WebGPURenderer
    public initialized = false
    public post: PostFx

    // Visual values (dev rule C6), each with a GUI control (C7).
    public params = {
        clearColor: '#c9cdd3',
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
        this.instance.shadowMap.enabled = true
        this.instance.shadowMap.type = THREE.PCFSoftShadowMap
        this.instance.setClearColor(this.params.clearColor, 1)
        this.resize()

        const folder = experience.helpers.GUI.addFolder('renderer')
        folder.addColor(this.params, 'clearColor').name('clear colour').onChange((hex: string) => this.instance.setClearColor(hex))

        this.post = new PostFx(this.instance, experience.scene, experience.camera.instance, withDefaults(presetFile as never))
        const postFolder = addPostGui(experience.helpers.GUI, this.post)
        if (import.meta.env.DEV) {
            const save = { 'save preset to repo': () => savePreset(this.post.preset).then((path) => console.info(`[post] saved ${path}`), console.error) }
            postFolder.add(save, 'save preset to repo')
        }

        if (experience.helpers.active) {
            const inspector = new Inspector()
            this.instance.inspector = inspector
            window.addEventListener('keydown', (event) => {
                if (event.key.toLowerCase() === 'h') inspector.setVisible(!inspector.getVisible())
            })
        }

        this.instance.init().then(() => {
            this.initialized = true
        })
    }

    public resize() {
        const { width, height, pixelRatio } = this.experience.sizes
        this.instance.setSize(width, height)
        this.instance.setPixelRatio(pixelRatio)
    }

    public update() {
        if (!this.initialized) return
        this.post.render()
    }
}
