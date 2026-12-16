import * as THREE from 'three/webgpu'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import PlasticLook from '@gob/plastic/PlasticLook'
import { lookFor, lookNames } from '@gob/plastic/looks'

/**
 * A loaded .glb with its plastic look: the look file named like the asset
 * (`packages/plastic/src/looks/<name>.look.json`), when there is one. The GUI edits a copy of it.
 */
export default class Piece {
    public name: string
    public object: THREE.Object3D
    public look?: PlasticLook
    /** Bounding box of the model as loaded (the game copy is centred on its footprint, lowest point on the ground). */
    public center: THREE.Vector3
    public size: THREE.Vector3
    public clips: THREE.AnimationClip[]

    constructor(name: string, gltf: GLTF, withLook = true) {
        this.name = name
        this.object = gltf.scene as unknown as THREE.Object3D
        this.object.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            object.castShadow = true
            object.receiveShadow = true
        })
        if (withLook && lookNames.includes(name)) {
            this.look = new PlasticLook(structuredClone(lookFor(name)))
            this.look.apply(this.object)
        }
        const box = new THREE.Box3().setFromObject(this.object)
        this.center = box.getCenter(new THREE.Vector3())
        this.size = box.getSize(new THREE.Vector3())
        this.clips = gltf.animations as unknown as THREE.AnimationClip[]
    }
}
