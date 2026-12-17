import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import PlasticLook from '@gob/plastic/PlasticLook'
import { lookFor, lookNames } from '@gob/plastic/looks'

/** The .glb name in models/production/, which also names its look file. */
export const ASSET = 'CH_Cow_A'

/**
 * The real CH_Cow_A, close up, with its idle clip, over the milking pieces. Shown on the farm
 * scene only (the pink studio background hides it). It trembles when the cow is very stressed.
 */
export default class Cow {
    public model: THREE.Object3D

    // Visual values (dev rule C6), each with a GUI control (C7).
    public params = {
        scale: 2.2, // close-up cow, so its belly clears a bucket (a cow on the farm is 1.0)
        x: -0.78,
        z: 0,
        trembleFrom: 0.6, // trembles past this share of the stress limit ...
        tremble: 0.02, // ... by up to this much (m)
    }

    private mixer: THREE.AnimationMixer
    // The cow is one mesh: its own udder is hidden by leaving its triangles out of the index.
    private udder: { mesh: THREE.Mesh; full: THREE.BufferAttribute; without: THREE.BufferAttribute }[] = []

    constructor(gltf: GLTF) {
        this.model = cloneSkinned(gltf.scene as unknown as THREE.Object3D)
        this.model.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            object.castShadow = true
            object.receiveShadow = true
            this.findUdder(object)
        })
        if (lookNames.includes(ASSET)) new PlasticLook(structuredClone(lookFor(ASSET))).apply(this.model)
        this.mixer = new THREE.AnimationMixer(this.model)
        const idle = THREE.AnimationClip.findByName(gltf.animations as unknown as THREE.AnimationClip[], `${ASSET}@Idle`)
        if (idle) this.mixer.clipAction(idle).play()
        this.model.rotation.y = -Math.PI / 2 // faces -x: its rear toward the camera's side
        this.layout()
    }

    /**
     * The udder's triangles: the pink ones (first palette cell) of the rear half, under the belly
     * (rest pose, metres).
     */
    private findUdder(mesh: THREE.Mesh) {
        const { position, uv } = mesh.geometry.attributes, full = mesh.geometry.index
        if (!full || !uv) return
        const isUdder = (i: number) => uv.getX(i) < 0.125 && uv.getY(i) < 0.125
            && position.getZ(i) < 0 && position.getY(i) > 0.35 && position.getY(i) < 0.7
        const kept: number[] = []
        for (let t = 0; t < full.count; t += 3) {
            const triangle = [full.getX(t), full.getX(t + 1), full.getX(t + 2)]
            if (!triangle.every(isUdder)) kept.push(...triangle)
        }
        this.udder.push({ mesh, full, without: new THREE.Uint32BufferAttribute(kept, 1) })
    }

    /** Hides the cow's own modelled udder, which would cover the rigged one. */
    public hideUdder(hide: boolean) {
        for (const u of this.udder) u.mesh.geometry.setIndex(hide ? u.without : u.full)
    }

    public layout() {
        this.model.scale.setScalar(this.params.scale)
        this.model.position.set(this.params.x, 0, this.params.z)
    }

    public addGui(parent: GUI) {
        const folder = parent.addFolder('cow')
        folder.add(this.params, 'scale', 1, 4, 0.01).onChange(() => this.layout())
        folder.add(this.params, 'x', -3, 3, 0.01).onChange(() => this.layout())
        folder.add(this.params, 'z', -2, 2, 0.01).onChange(() => this.layout())
        folder.add(this.params, 'trembleFrom', 0, 1, 0.01).name('trembles from (stress share)')
        folder.add(this.params, 'tremble', 0, 0.1, 0.001).name('tremble (m)')
        return folder
    }

    /** `stress`: the cow's stress over its limit, 0 calm to 1 at the limit. */
    public update(dt: number, stress: number) {
        this.mixer.update(dt)
        const { x, trembleFrom, tremble } = this.params
        this.model.position.x = x + (stress > trembleFrom ? Math.sin(performance.now() / 35) * tremble * (stress - trembleFrom) : 0)
    }
}
