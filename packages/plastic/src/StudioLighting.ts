import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import { createStudioEnvScene } from './studioEnv'
import type { PlasticScene, StudioEnv } from './types'

/**
 * The lighting the plastic look was tuned under (Plastic look tuner, `scene` block of the
 * look file): a soft studio environment map, a warm shadow-casting sun, a cool sky fill
 * from behind and a warm bounce from below. Only lit materials see it; the grass and the
 * painted ground are unlit.
 *
 * The tuner's background colour is not applied: the game's clear colour stays the
 * renderer's. A shadow catcher on the ground keeps the tuner's soft drop shadow.
 */
export default class StudioLighting {
    // Shadow framing, from the tuner (visual values as named properties, dev rule C6).
    public shadow = {
        sunDistance: 14,
        halfSize: 4,
        mapSize: 2048,
        bias: -0.0004,
        normalBias: 0.025,
        catcherOpacity: 0.28,
        envBlur: 0.035,
    }

    public sun = new THREE.DirectionalLight()
    public skyFill = new THREE.DirectionalLight()
    public bounce = new THREE.DirectionalLight()
    public catcher: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowNodeMaterial>
    /** When set, called instead of replacing `scene.environment` directly (used by MoodLighting's pre-baked PMREM blend). */
    public onEnvRebuild: (() => void) | null = null

    private scene: THREE.Scene
    private settings: PlasticScene
    private pmrem: THREE.PMREMGenerator
    private envTarget: THREE.RenderTarget | null = null
    private envTimer = 0
    private disposed = false

    /**
     * `settings` is the look file's `scene` block, edited in place by the GUI. Takes the
     * scene and renderer (not the Experience) so the Plastic look tuner can use it too.
     */
    constructor(
        scene: THREE.Scene,
        renderer: THREE.WebGPURenderer,
        settings: PlasticScene,
        ground: { width: number; depth: number },
        options?: { autoEnv?: boolean },
    ) {
        this.scene = scene
        this.settings = settings

        const { sun, shadow } = this
        sun.castShadow = true
        sun.shadow.mapSize.set(shadow.mapSize, shadow.mapSize)
        Object.assign(sun.shadow.camera, { left: -shadow.halfSize, right: shadow.halfSize, top: shadow.halfSize, bottom: -shadow.halfSize, near: 1, far: 30 })
        sun.shadow.bias = shadow.bias
        sun.shadow.normalBias = shadow.normalBias
        this.skyFill.position.set(-6, 5, -4)
        this.bounce.position.set(3, -2, 4)
        scene.add(sun, sun.target, this.skyFill, this.bounce)

        // Just above the painted ground, which is unlit and so can't receive shadows itself.
        const catcherMaterial = new THREE.ShadowNodeMaterial({ opacity: shadow.catcherOpacity, transparent: true })
        catcherMaterial.depthWrite = false
        this.catcher = new THREE.Mesh(new THREE.PlaneGeometry(ground.width, ground.depth), catcherMaterial)
        this.catcher.rotation.x = -Math.PI / 2
        this.catcher.position.y = 0.002
        this.catcher.receiveShadow = true
        scene.add(this.catcher)

        this.pmrem = new THREE.PMREMGenerator(renderer)
        // PMREM needs the WebGPU backend, which starts asynchronously.
        if (options?.autoEnv !== false) renderer.init().then(() => this.rebuildEnv())
        this.apply()
    }

    /** Centres the sun (and its shadow frame) on what it lights, e.g. the tractor. */
    public setTarget(position: THREE.Vector3) {
        this.sun.target.position.copy(position)
        this.apply()
    }

    public apply() {
        const s = this.settings
        const scene = this.scene
        scene.environmentIntensity = s.envIntensity
        scene.environmentRotation.y = THREE.MathUtils.degToRad(s.envRotation)

        const azimuth = THREE.MathUtils.degToRad(s.sun.azimuth)
        const elevation = THREE.MathUtils.degToRad(s.sun.elevation)
        this.sun.position
            .set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
            .multiplyScalar(this.shadow.sunDistance)
            .add(this.sun.target.position)
        this.sun.color.set(s.sun.color)
        this.sun.intensity = s.sun.intensity
        this.skyFill.color.set(s.skyFill.color)
        this.skyFill.intensity = s.skyFill.intensity
        this.bounce.color.set(s.bounce.color)
        this.bounce.intensity = s.bounce.intensity
        this.catcher.material.opacity = this.shadow.catcherOpacity
    }

    /** Rebuilds the environment map, debounced: GUI colour pickers fire on every move. */
    public envChanged() {
        clearTimeout(this.envTimer)
        this.envTimer = window.setTimeout(() => this.rebuildEnv(), 120)
    }

    /** Builds a PMREM render target for the given studio environment colours. Caller owns disposal. */
    public bakeEnv(env: StudioEnv = this.settings.env): THREE.RenderTarget {
        const envScene = createStudioEnvScene(env)
        const target = this.pmrem.fromScene(envScene, this.shadow.envBlur)
        envScene.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            object.geometry.dispose()
            object.material.dispose()
        })
        return target
    }

    public rebuildEnv() {
        if (this.disposed) return
        if (this.onEnvRebuild) {
            this.onEnvRebuild()
            return
        }
        const target = this.bakeEnv(this.settings.env)
        this.scene.environment = target.texture
        this.envTarget?.dispose()
        this.envTarget = target
    }

    public addGui(parent: GUI) {
        const s = this.settings
        const apply = () => this.apply()
        const env = () => this.envChanged()

        const folder = parent.addFolder('lights & environment')
        folder.add(s, 'envIntensity', 0, 3, 0.01).name('env intensity').onChange(apply)
        folder.add(s, 'envRotation', -180, 180, 1).name('env rotation °').onChange(apply)

        const envFolder = folder.addFolder('environment colours')
        envFolder.addColor(s.env, 'horizon').onChange(env)
        envFolder.addColor(s.env, 'sky').onChange(env)
        envFolder.addColor(s.env, 'ground').onChange(env)
        envFolder.add(s.env, 'softboxes', 0, 12, 0.1).name('softbox strength').onChange(env)
        envFolder.add(this.shadow, 'envBlur', 0, 0.2, 0.005).name('env blur').onChange(env)

        const sun = folder.addFolder('sun')
        sun.addColor(s.sun, 'color').onChange(apply)
        sun.add(s.sun, 'intensity', 0, 10, 0.05).onChange(apply)
        sun.add(s.sun, 'azimuth', -180, 180, 1).onChange(apply)
        sun.add(s.sun, 'elevation', 5, 89, 1).onChange(apply)
        sun.add(this.shadow, 'catcherOpacity', 0, 1, 0.01).name('shadow opacity').onChange(apply)
        sun.add(this.sun.shadow, 'bias', -0.005, 0.005, 0.0001).name('shadow bias')
        sun.add(this.sun.shadow, 'normalBias', 0, 0.1, 0.001).name('shadow normal bias')

        const fill = folder.addFolder('sky fill & bounce')
        fill.addColor(s.skyFill, 'color').name('sky colour').onChange(apply)
        fill.add(s.skyFill, 'intensity', 0, 4, 0.01).name('sky strength').onChange(apply)
        fill.addColor(s.bounce, 'color').name('bounce colour').onChange(apply)
        fill.add(s.bounce, 'intensity', 0, 4, 0.01).name('bounce strength').onChange(apply)
        return folder
    }

    public dispose() {
        this.disposed = true
        clearTimeout(this.envTimer)
        this.sun.removeFromParent()
        this.sun.target.removeFromParent()
        this.skyFill.removeFromParent()
        this.bounce.removeFromParent()
        this.catcher.geometry.dispose()
        this.catcher.material.dispose()
        this.catcher.removeFromParent()
        if (this.scene.environment === this.envTarget?.texture) this.scene.environment = null
        this.envTarget?.dispose()
        this.pmrem.dispose()
    }
}
