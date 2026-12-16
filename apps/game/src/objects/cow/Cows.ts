import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import PlasticLook from '@gob/plastic/PlasticLook'
import SkinLook from '@gob/plastic/SkinLook'
import { lookFor, lookNames } from '@gob/plastic/looks'
import { mulberry32 } from '../grass/random'
import { COW_CONFIG } from '../../common/cowConfig'
import { spawnHerd, stepCow, type Area, type CowState } from './herd'

/** The .glb name in models/production/, which also names its look file. */
export const ASSET = 'CH_Cow_A'

interface Cow {
    state: CowState
    model: THREE.Object3D
    mixer: THREE.AnimationMixer
    idle: THREE.AnimationAction
    walk: THREE.AnimationAction
}

/**
 * The cows in the paddock (Émilien, 2026-12-11): each alternates between its idle clip and
 * walking to a random point of the paddock (`herd.ts`). Each cow is a skinned clone of
 * CH_Cow_A with its own AnimationMixer; idle and walk crossfade, and the walk clip runs at
 * the walking speed so the legs match the ground.
 */
export default class Cows extends THREE.Group {
    public params = { ...COW_CONFIG }

    private gltf: GLTF
    private look?: PlasticLook
    // Soft skin after no.merci-michel.com, keeping the painted spots (SkinLook).
    public skin = new SkinLook({ useTexture: true })
    private cows: Cow[] = []
    private area: Area | null = null
    private random = mulberry32(1)

    constructor(gltf: GLTF) {
        super()
        this.name = 'cows'
        this.gltf = gltf
        const template = gltf.scene as unknown as THREE.Object3D
        template.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            object.castShadow = true
            object.receiveShadow = true
        })
        // Applied to the template before cloning, so every cow shares the look's material.
        if (lookNames.includes(ASSET)) {
            this.look = new PlasticLook(structuredClone(lookFor(ASSET)))
            this.look.apply(template)
        }
        this.skin.apply(template)
    }

    /** Puts `count` new cows in `area` (the paddock's inside), or none when it is null. */
    public spawn(area: Area | null, seed: number) {
        this.clearCows()
        this.area = area
        this.random = mulberry32(seed)
        if (!area) return

        const clips = this.gltf.animations
        const idleClip = THREE.AnimationClip.findByName(clips, `${ASSET}@Idle`)
        const walkClip = THREE.AnimationClip.findByName(clips, `${ASSET}@Walk`)
        for (const state of spawnHerd(this.params.count, area, this.params, this.random)) {
            const model = cloneSkinned(this.gltf.scene as unknown as THREE.Object3D)
            const mixer = new THREE.AnimationMixer(model)
            const idle = mixer.clipAction(idleClip)
            const walk = mixer.clipAction(walkClip)
            idle.play()
            // Each cow starts its idle somewhere else in the clip, so they don't move in sync.
            idle.time = this.random() * idleClip.duration
            walk.play()
            walk.setEffectiveWeight(0)
            this.add(model)
            this.cows.push({ state, model, mixer, idle, walk })
            this.sync(this.cows[this.cows.length - 1])
        }
    }

    public update(dt: number) {
        if (!this.area) return
        for (const cow of this.cows) {
            const wasWalking = cow.state.mode === 'walk'
            const others = this.cows.filter((c) => c !== cow).map((c) => c.state)
            stepCow(cow.state, others, this.area, this.params, dt, this.random)
            const walking = cow.state.mode === 'walk'
            if (walking !== wasWalking) this.crossfade(cow, walking)
            cow.walk.timeScale = this.params.walkSpeed / this.params.walkClipSpeed
            cow.mixer.update(dt)
            this.sync(cow)
        }
    }

    public addGui(parent: GUI, respawn: () => void) {
        const folder = parent.addFolder('cows')
        folder.add(this, 'visible')
        folder.add(this.params, 'count', 0, 10, 1).onFinishChange(respawn)
        folder.add(this.params, 'walkSpeed', 0.1, 3, 0.01).name('walk speed (m/s)')
        folder.add(this.params, 'walkClipSpeed', 0.1, 3, 0.01).name('walk clip speed (m/s)')
        folder.add(this.params, 'turnSpeed', 0.2, 6, 0.05).name('turn speed (rad/s)')
        folder.add(this.params, 'idleMin', 0, 20, 0.1).name('idle min (s)')
        folder.add(this.params, 'idleMax', 0, 30, 0.1).name('idle max (s)')
        folder.add(this.params, 'spacing', 0, 5, 0.05).name('spacing (m)')
        folder.add(this.params, 'fenceMargin', 0, 3, 0.05).name('fence margin (m)').onFinishChange(respawn)
        folder.add(this.params, 'fade', 0, 1, 0.01).name('anim crossfade (s)')
        this.skin.addGui(folder.addFolder('skin look').close())
        return folder
    }

    public dispose() {
        this.clearCows()
        this.look?.dispose()
        this.skin.dispose()
        this.removeFromParent()
    }

    private crossfade(cow: Cow, toWalk: boolean) {
        const [from, to] = toWalk ? [cow.idle, cow.walk] : [cow.walk, cow.idle]
        to.reset().setEffectiveWeight(1).play()
        from.crossFadeTo(to, this.params.fade, false)
    }

    private sync(cow: Cow) {
        cow.model.position.set(cow.state.x, 0, cow.state.z)
        cow.model.rotation.y = cow.state.heading
    }

    private clearCows() {
        for (const cow of this.cows) {
            cow.mixer.stopAllAction()
            cow.mixer.uncacheRoot(cow.model)
        }
        this.cows = []
        this.clear()
    }
}
