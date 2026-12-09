import * as THREE from 'three/webgpu'
import { Inspector } from 'three/addons/inspector/Inspector.js'
import type Experience from '../Experience'

// Renders the scene straight to the canvas: no post-processing and no tone mapping, only
// the sRGB output conversion, so the painted (unlit) materials show their colours as
// authored. The renderer's own MSAA (antialias) applies, since there is no offscreen pass.
export default class Renderer {
    public instance: THREE.WebGPURenderer
    public initialized = false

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
        this.instance.render(this.experience.scene, this.experience.camera.instance)
    }
}
