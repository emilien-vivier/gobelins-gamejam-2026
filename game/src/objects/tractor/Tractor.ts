import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import PlasticLook, { TONE_MAPPINGS } from '../../materials/plastic/PlasticLook'
import type { PlasticLookConfig } from '../../materials/plastic/types'

// Display names of the look file's roles in the debug GUI (same as the tuner).
const ROLE_LABELS: Record<string, string> = {
    red: 'red paint',
    cream: 'cream',
    slate: 'dark slate',
    steel: 'steel',
    rubber: 'rubber',
    soot: 'soot',
    headlamp: 'headlamp',
    taillamp: 'tail lamp',
}

/**
 * The plastic tractor `VH_Tractor_A` with its plastic look. The .glb comes from
 * models/production/ (front +Z, origin on the ground); the look file comes from the
 * Plastic look tuner and is edited live by the GUI.
 */
export default class Tractor {
    public model: THREE.Group
    public look: PlasticLook

    private defaults: PlasticLookConfig

    constructor(gltf: GLTF, config: PlasticLookConfig) {
        this.defaults = structuredClone(config)
        // The GUI edits a copy, so "reset" can go back to the file's values.
        this.look = new PlasticLook(structuredClone(config))

        this.model = gltf.scene as unknown as THREE.Group
        this.model.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            object.castShadow = true
            object.receiveShadow = true
        })
        this.look.apply(this.model)
    }

    /** `onSceneChange` re-applies the lighting when a `scene` value of the look changes. */
    public addGui(parent: GUI, onSceneChange: () => void) {
        const folder = parent.addFolder('tractor')
        const { model, look } = this
        const refresh = () => look.update()
        const config = look.config
        const g = config.global

        const placement = folder.addFolder('placement')
        placement.add(model, 'visible')
        placement.add(model.position, 'x', -8, 8, 0.01)
        placement.add(model.position, 'z', -5, 5, 0.01)
        placement.add(model.rotation, 'y', -Math.PI, Math.PI, 0.01).name('rotation y')

        const actions = {
            copyJSON: () => {
                const json = JSON.stringify(look.toJSON(), null, 1)
                console.log(json)
                navigator.clipboard?.writeText(json).catch(() => {})
            },
            reset: () => {
                deepAssign(config, structuredClone(this.defaults))
                folder.controllersRecursive().forEach((controller) => controller.updateDisplay())
                look.update()
                onSceneChange()
            },
        }
        folder.add(actions, 'copyJSON').name('copy look JSON (paste into tractor.look.json)')
        folder.add(actions, 'reset').name('reset look to file')

        const display = folder.addFolder('tone mapping (tractor only)')
        display.add(config.scene, 'toneMapping', Object.keys(TONE_MAPPINGS)).name('tone mapping').onChange(refresh)
        display.add(config.scene, 'exposure', 0.2, 2.5, 0.01).onChange(refresh)

        const global = folder.addFolder('global gloss')
        global.add(g, 'cheap').name('cheap mode (no clearcoat)').onChange(refresh)
        global.add(g, 'cheapCoatToRoughness', 0, 1, 0.01).name('cheap: coat → roughness').onChange(refresh)
        global.add(g, 'clearcoatMultiplier', 0, 1.5, 0.01).name('clearcoat ×').onChange(refresh)
        global.add(g, 'clearcoatRoughnessOffset', -0.2, 0.5, 0.01).name('coat roughness +').onChange(refresh)
        global.add(g, 'roughnessOffset', -0.3, 0.3, 0.01).name('roughness +').onChange(refresh)
        global.add(g, 'specularMultiplier', 0, 2, 0.01).name('specular ×').onChange(refresh)
        global.addColor(g, 'sheenColor').name('sheen tint').onChange(refresh)
        global.add(g, 'sheenRoughness', 0, 1, 0.01).name('sheen roughness').onChange(refresh)
        global.add(g, 'emissiveIntensity', 0, 4, 0.01).name('lamp glow').onChange(refresh)

        const parts = folder.addFolder('parts')
        for (const [name, role] of Object.entries(config.roles)) {
            const part = parts.addFolder(ROLE_LABELS[name] ?? name)
            part.add(role, 'roughness', 0, 1, 0.01).onChange(refresh)
            part.add(role, 'metalness', 0, 1, 0.01).onChange(refresh)
            part.add(role, 'clearcoat', 0, 1, 0.01).onChange(refresh)
            part.add(role, 'clearcoatRoughness', 0, 1, 0.01).name('coat roughness').onChange(refresh)
            part.add(role, 'specular', 0, 2, 0.01).onChange(refresh)
            part.add(role, 'sheen', 0, 1, 0.01).onChange(refresh)
        }
        return folder
    }

    public dispose() {
        this.model.traverse((object) => {
            if (object instanceof THREE.Mesh) object.geometry.dispose()
        })
        this.look.dispose()
        this.model.removeFromParent()
    }
}

// Copies existing keys only, so the GUI's bindings to nested objects stay valid.
function deepAssign(target: any, source: any) {
    for (const key of Object.keys(target)) {
        if (!(key in source)) continue
        if (target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) deepAssign(target[key], source[key])
        else target[key] = source[key]
    }
}
