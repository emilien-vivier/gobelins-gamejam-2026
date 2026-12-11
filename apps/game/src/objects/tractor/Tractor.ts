import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import PlasticLook from '@gob/plastic/PlasticLook'
import { addPlasticLookGui, deepAssign } from '@gob/plastic/lookGui'
import { formatLook } from '@gob/plastic/lookFile'
import { saveRepoLook } from '@gob/plastic/lookStore'
import type { PlasticLookConfig } from '@gob/plastic/types'

/** The .glb name in models/production/, which also names its look file. */
export const ASSET = 'VH_Tractor_A'

/**
 * The plastic tractor `VH_Tractor_A` with its plastic look. The .glb comes from
 * models/production/ (front +Z, origin on the ground); the look file
 * (`packages/plastic/src/looks/VH_Tractor_A.look.json`) comes from the Plastic look tuner
 * (tools/plastic-tuner) and is edited live by the GUI.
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
        const config = look.config

        const placement = folder.addFolder('placement')
        placement.add(model, 'visible')
        // The whole terrain (96 x 60 m): the paddock layout can put it anywhere on the map.
        placement.add(model.position, 'x', -48, 48, 0.01)
        placement.add(model.position, 'z', -30, 30, 0.01)
        placement.add(model.rotation, 'y', -Math.PI, Math.PI, 0.01).name('rotation y')

        const actions = {
            copyJSON: () => {
                const json = formatLook(look.toJSON())
                console.log(json)
                navigator.clipboard?.writeText(json).catch(() => {})
            },
            saveToRepo: () => {
                saveRepoLook(ASSET, look.toJSON())
                    .then((path) => console.info('[Tractor] look saved to', path))
                    .catch((error) => console.error('[Tractor] look not saved:', error))
            },
            reset: () => {
                deepAssign(config, structuredClone(this.defaults))
                folder.controllersRecursive().forEach((controller) => controller.updateDisplay())
                look.update()
                onSceneChange()
            },
        }
        folder.add(actions, 'copyJSON').name('copy look JSON')
        // Dev only: the dev server writes the file (the game reloads with it).
        if (import.meta.env.DEV) folder.add(actions, 'saveToRepo').name(`save look to repo (${ASSET}.look.json)`)
        folder.add(actions, 'reset').name('reset look to file')

        addPlasticLookGui(folder, look)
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
