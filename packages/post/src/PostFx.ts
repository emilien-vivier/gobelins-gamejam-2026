import * as THREE from 'three/webgpu'
import { float, luminance, mix, pass, saturation, screenUV, smoothstep, step, uniform, vec4 } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { whiteBalance } from './preset'
import type { PostPreset } from './types'

/** Linear mid grey: contrast pivots here, so mid tones keep their brightness. */
const MID_GREY = 0.18
/** Distance from the screen centre to a corner, in screen UV. */
const CORNER = Math.SQRT1_2

/**
 * The game's final image: bloom, then colour grading, then a vignette, all from one preset.
 *
 * When the preset is off, `render()` draws the scene straight to the canvas, exactly like the
 * renderer did before (Émilien removed post-processing on 2026-12-09 so the game keeps its painted
 * colours). Sliders only update uniforms; turning bloom on or off rebuilds the graph once.
 */
export default class PostFx {
    public preset: PostPreset
    /** Tool only, never saved: screen x (0 to 1) right of which the raw scene shows. 1 = all graded. */
    public readonly split = uniform(1)
    /** Tool only: draw through the post chain even while the preset is off in game. */
    public preview = false

    private renderer: THREE.WebGPURenderer
    private scene: THREE.Scene
    private camera: THREE.Camera
    private pipeline: THREE.RenderPipeline
    private bloomEnabled: boolean | null = null

    private u = {
        exposure: uniform(1),
        balance: uniform(new THREE.Vector3(1, 1, 1)),
        contrast: uniform(1),
        saturation: uniform(1),
        lift: uniform(0),
        liftColor: uniform(new THREE.Color()),
        bloomStrength: uniform(0),
        bloomRadius: uniform(0),
        bloomThreshold: uniform(0),
        vignetteAmount: uniform(0),
        vignetteSoftness: uniform(0.5),
        vignetteColor: uniform(new THREE.Color()),
    }

    constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, preset: PostPreset) {
        this.renderer = renderer
        this.scene = scene
        this.camera = camera
        this.preset = preset
        this.pipeline = new THREE.RenderPipeline(renderer)
        this.apply()
    }

    /** Pushes the preset into the uniforms; call after any change to it. */
    public apply() {
        const { grade, bloom: glow, vignette } = this.preset
        this.u.exposure.value = Math.pow(2, grade.exposure)
        this.u.balance.value.set(...whiteBalance(grade.warmth, grade.tint))
        this.u.contrast.value = grade.contrast
        this.u.saturation.value = grade.saturation
        this.u.lift.value = grade.lift
        this.u.liftColor.value.set(grade.liftColor)
        this.u.bloomStrength.value = glow.strength
        this.u.bloomRadius.value = glow.radius
        this.u.bloomThreshold.value = glow.threshold
        this.u.vignetteAmount.value = vignette.amount
        this.u.vignetteSoftness.value = vignette.softness
        this.u.vignetteColor.value.set(vignette.color)
        if (this.bloomEnabled !== glow.enabled) this.build()
    }

    public render() {
        if (this.preset.enabled || this.preview) this.pipeline.render()
        else this.renderer.render(this.scene, this.camera)
    }

    public dispose() {
        this.pipeline.dispose()
    }

    private build() {
        const u = this.u
        this.bloomEnabled = this.preset.bloom.enabled
        // The scene pass keeps the renderer's MSAA (its samples default to the renderer's).
        const scene = pass(this.scene, this.camera).getTextureNode('output')
        let color = scene.rgb
        // Bloom is measured on the scene as drawn, before grading, so grading also tints the glow.
        if (this.bloomEnabled) color = color.add(bloom(scene, u.bloomStrength, u.bloomRadius, u.bloomThreshold).rgb)

        color = color.mul(u.exposure).mul(u.balance)
        color = color.max(0).div(MID_GREY).pow(u.contrast).mul(MID_GREY)
        color = saturation(color, u.saturation)
        // Lift: the darker the pixel, the more it moves towards the lift colour (soft, milky shadows).
        const shade = float(1).sub(luminance(color).clamp(0, 1))
        color = mix(color, u.liftColor.rgb, u.lift.mul(shade.mul(shade)))

        // Vignette: an ellipse that follows the screen's shape, fully applied in the corners.
        const distance = screenUV.sub(0.5).length().div(CORNER)
        const edge = smoothstep(float(1).sub(u.vignetteSoftness), float(1), distance)
        color = mix(color, color.mul(u.vignetteColor.rgb), edge.mul(u.vignetteAmount))

        const graded = vec4(color, 1)
        this.pipeline.outputNode = mix(graded, vec4(scene.rgb, 1), step(this.split, screenUV.x))
        this.pipeline.needsUpdate = true
    }
}
