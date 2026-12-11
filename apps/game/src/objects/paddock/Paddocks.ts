import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import PlasticLook from '@gob/plastic/PlasticLook'
import { lookFor, lookNames } from '@gob/plastic/looks'
import type TerrainMask from '../terrain/TerrainMask'
import { PADDOCK_CONFIG } from '../../common/paddockConfig'
import { layoutPaddocks, type FenceVariant, type PaddockLayout, type PaddockParams } from './layout'

const VARIANTS: FenceVariant[] = ['PR_Fence_A', 'PR_Fence_B']

/**
 * The blue zones of the terrain map are slots: one gets a fenced paddock, another the
 * tractor, both picked at random from a seed (`layoutPaddocks`). The fence panels are clones of the three fence .glb, so they share
 * geometry and material. `onLayout` gets each new layout, e.g. to put the tractor in it.
 */
export default class Paddocks extends THREE.Group {
    public params: PaddockParams
    public layout: PaddockLayout

    private zones: TerrainMask
    private templates = new Map<FenceVariant, THREE.Object3D>()
    private looks: PlasticLook[] = []
    private onLayout: (layout: PaddockLayout, params: PaddockParams) => void
    private camera: THREE.Object3D

    /** `camera` is read at each layout, so the tractor's front faces it as it stands then. */
    constructor(fences: Record<FenceVariant, GLTF>, zones: TerrainMask, camera: THREE.Object3D, onLayout: (layout: PaddockLayout, params: PaddockParams) => void) {
        super()
        this.name = 'paddocks'
        this.zones = zones
        this.onLayout = onLayout
        this.camera = camera
        const { zoneColor, zoneTolerance, randomSeedOnStart, ...params } = PADDOCK_CONFIG
        this.params = { ...params }
        if (randomSeedOnStart) this.params.seed = Math.floor(Math.random() * 10000)

        for (const variant of VARIANTS) {
            const template = fences[variant].scene as unknown as THREE.Object3D
            template.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return
                object.castShadow = true
                object.receiveShadow = true
            })
            // The fences have no look file yet: they keep the .glb's own material until one is
            // tuned in the Plastic look tuner, then pick it up here with no code change.
            if (lookNames.includes(variant)) {
                const look = new PlasticLook(structuredClone(lookFor(variant)))
                look.apply(template)
                this.looks.push(look)
            }
            this.templates.set(variant, template)
        }
        this.build()
    }

    /** Lays the paddocks out again from `params` and the current zones. */
    public build() {
        this.clear()
        this.layout = layoutPaddocks(this.zones.regions(), this.params, this.camera.position)
        for (const fence of this.layout.fences) {
            const panel = this.templates.get(fence.variant)!.clone()
            panel.position.set(fence.x, 0, fence.z)
            panel.rotation.y = fence.rotation
            panel.scale.x = fence.stretch
            this.add(panel)
        }
        this.onLayout(this.layout, this.params)
    }

    public addGui(parent: GUI) {
        const folder = parent.addFolder('paddocks')
        const rebuild = () => this.build()
        folder.add(this, 'visible')
        const seed = folder.add(this.params, 'seed', 0, 9999, 1).onFinishChange(rebuild)
        folder.add(
            {
                randomize: () => {
                    this.params.seed = Math.floor(Math.random() * 10000)
                    seed.updateDisplay()
                    rebuild()
                },
            },
            'randomize',
        ).name('randomize seed')
        folder.add(this.params, 'tractorAngleMin', 0, Math.PI / 2, 0.01).name('tractor angle min (rad)').onFinishChange(rebuild)
        folder.add(this.params, 'tractorAngleMax', 0, Math.PI / 2, 0.01).name('tractor angle max (rad)').onFinishChange(rebuild)
        folder.add(this.params, 'zoneMargin', 0, 3, 0.05).name('zone margin (m)').onFinishChange(rebuild)
        folder.add(this.params, 'panelWidth', 1, 2.5, 0.01).name('panel width (m)').onFinishChange(rebuild)
        folder.add(this.params, 'panelDepth', 0, 0.5, 0.005).name('panel depth (m)').onFinishChange(rebuild)
        folder.add(this.params, 'postInset', 0, 0.3, 0.0025).name('post inset (m)').onFinishChange(rebuild)
        folder.add(this.params, 'tractorMargin', 0, 4, 0.05).name('tractor margin (m)').onFinishChange(rebuild)
        folder.add(this.params, 'houseAngleMax', 0, Math.PI / 2, 0.01).name('house angle max (rad)').onFinishChange(rebuild)
        folder.add(this.params, 'houseWidth', 1, 10, 0.01).name('house width (m)').onFinishChange(rebuild)
        folder.add(this.params, 'houseDepth', 1, 10, 0.01).name('house depth (m)').onFinishChange(rebuild)
        return folder
    }

    public dispose() {
        this.clear()
        for (const template of this.templates.values()) {
            template.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return
                object.geometry.dispose()
                ;(object.material as THREE.Material).dispose()
            })
        }
        for (const look of this.looks) look.dispose()
        this.removeFromParent()
    }
}
