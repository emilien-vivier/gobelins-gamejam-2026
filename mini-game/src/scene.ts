import * as THREE from 'three/webgpu'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type GUI from 'lil-gui'
import PlasticLook from '@gob/plastic/PlasticLook'
import StudioLighting from '@gob/plastic/StudioLighting'
import { addPlasticLookGui } from '@gob/plastic/lookGui'
import { lookFor, lookNames } from '@gob/plastic/looks'
import PostFx from '@gob/post/PostFx'
import { addPostGui } from '@gob/post/postGui'
import { withDefaults } from '@gob/post/preset'
import presetFile from '@gob/post/game.post.json'
import { UdderBounce } from './udder'
import MilkedTeat from './milkedTeat'
import StudioBackdrop from './studio'
import RiggedHand from './riggedHand'
import TargetZone from './targetZone'
import { CFG } from './config'
import { zoneAim, type GameEvent, type State } from './logic'

// The .glb stay in models/production/ (their single home), as in the game.
import cowUrl from '../../models/production/characters/CH_Cow_A.glb?url'
import udderUrl from '../../models/production/props/PR_Udder_A.glb?url'
import udderRiggedUrl from '../../models/production/props/PR_Udder_B.glb?url'
import teatUrl from '../../models/production/props/PR_Teat_A.glb?url'
import ringUrl from '../../models/production/props/PR_MilkRing_A.glb?url'
import bucketUrl from '../../models/production/props/PR_MilkBucket_A.glb?url'
import handUrl from '../../models/production/characters/CH_Hand_A.glb?url'
import fenceUrl from '../../models/production/props/PR_Fence_A.glb?url'
import houseUrl from '../../models/production/environment/EN_House_A.glb?url'

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/** A loaded asset with its plastic look (the same code and look files as the game). */
interface Piece {
    name: string
    object: THREE.Object3D
    look?: PlasticLook
    /** Bounding box centre of the loaded model (the game copy is centred on its footprint, lowest point on the ground). */
    center: THREE.Vector3
    size: THREE.Vector3
    clips: THREE.AnimationClip[]
}

/**
 * The 3D side. Same art direction as the game: the plastic look and studio lighting from
 * `@gob/plastic`, the post preset from `@gob/post`, the real CH_Cow_A, a raised three-quarter
 * camera at 35 degrees, grass-coloured ground, the fence and the farmhouse behind.
 *
 * The milking pieces are modelled in a design frame (see models/scripts/build_pr_milking_game.py):
 * a "rig" group holds them at `design` scale, hanging from the cow's belly. Values are named
 * properties and tweakable in the debug GUI (rule C7).
 */
export default class Scene {
    readonly renderer: THREE.WebGPURenderer
    readonly scene = new THREE.Scene()
    readonly camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200)
    readonly udder = new UdderBounce()
    readonly studio = new StudioBackdrop()
    post!: PostFx

    // Layout. World metres for the cow, design units (x rigScale) inside the rig.
    cowScale = 2.2 // close-up cow, so its belly clears a bucket (the paddock cows are 1.0)
    cowPos = { x: -0.78, z: 0 }
    rigScale = 0.85
    rigPos = { x: -0.05, y: 1.25 } // where the udder meets the belly
    udderModel: 'PR_Udder_A' | 'PR_Udder_B' = 'PR_Udder_B' // A: first udder, B: rigged one
    // Rigged udder, design units. Its front right teat is the one milked: the udder is placed so this
    // teat hangs where the ring runs. `lift` raises the udder; the teat then lengthens so its tip
    // stays just under the ring's lowest point.
    riggedUdder = { scale: 0.55, lift: 0.17, turn: 45, teatWidth: 1, teatEven: 0.6, ringScale: 1.25 } // turn: degrees, brings the milked teat to the front
    studioBackground = true // pink gradient, without the cow, ground, fence and house
    studioBucket = false // show the bucket on the studio background
    // Camera of the studio background. It aims between the udder's centre (onTeat 0) and the middle
    // of the ring's run (onTeat 1). Angles in degrees (angle 0 = straight in front, positive = from
    // the right), distances in metres. Close and wide, like the camera of the FPS framing file, so the
    // arm grows towards the player and leaves the picture before its cut end shows.
    studioCam = { angle: 0, rise: 9, distance: 1.2, fov: 51, onTeat: 0.85, aimUp: 0 }
    handScale = 1.25 // the arm's size; the hand itself is fitted to the teat
    handTurn = -15 // degrees round the teat: the FPS framing looks from 15 degrees to the right, this camera from the front
    showRing = false // the milking ring, where the hand holds the teat
    hideCowUdder = true // the cow's own modelled udder would cover the rigged one (first udder: always shown)
    ringTop = -0.46 // design units, in the rig: ring y at position 0 ...
    ringBottom = -0.84 // ... and at position 1 (just above the tip)
    pinch = 0.32 // how much the teat narrows under the ring when pressed
    pinchLength = 0.25 // length of the pinch, as a share of the teat run
    ringShrink = 0.12
    zoneWidth = 0.5 // diameter of the round target zones
    nextOpacity = 0.05 // the zone after the current one: body, its edge lines are twice that
    slideEndWidth = 0.6 // the end of a slide, times that diameter
    holdWidth = 1.3 // the hold zone, times that diameter
    linkThickness = 0.02 // bar between the two points of a slide or a double
    cam = { x: -1.0, y: 1.3, z: 3.5, lookX: 0.1, lookY: 0.6, lookZ: 0, fov: 35 }
    shakeAmount = 0.035 // camera shake, metres per unit of game shake
    punchAmount = 3 // field-of-view kick (degrees) on hits: snappy feedback
    kick = { rise: 0.55, hit: -0.9, axis: 0 } // rear-left leg of the cow, bone rotation (rad)
    houseAt = { x: -9, z: -16 }
    fenceAt = { x: 0, z: -3.5, count: 5, spacing: 2.4 }

    private cowGltf!: GLTF
    private cow!: THREE.Object3D
    private scenery: THREE.Object3D[] = [] // hidden by the studio background
    private cowUdder: { mesh: THREE.Mesh; full: THREE.BufferAttribute; without: THREE.BufferAttribute }[] = []
    private cowMixer!: THREE.AnimationMixer
    private legBone?: THREE.Object3D
    private rig = new THREE.Group()
    private udderPivot = new THREE.Group()
    private teatGroup = new THREE.Group()
    private teatMesh!: THREE.Mesh
    private teatBase!: Float32Array
    private ringGroup = new THREE.Group()
    private ringMats: THREE.MeshPhysicalNodeMaterial[] = []
    private hand!: RiggedHand
    private teat!: Piece
    private udderPiece!: Piece
    private udderRigged!: Piece
    private milked!: MilkedTeat
    private tip = new THREE.Vector3() // tip of the milked teat, in the rig: the milk leaves from there
    private ring!: Piece
    private bucketGroup = new THREE.Group()
    private milk!: THREE.Mesh
    private stream!: THREE.Mesh
    private drops: { mesh: THREE.Mesh; vx: number; vy: number; live: boolean }[] = []
    private zone = new TargetZone(0.45, 0.85, 0.9)
    private nextZone = new TargetZone(0, 0, 0)
    private endZone = new TargetZone(0.3, 0.85, 0.9)
    private link = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 12), new THREE.MeshBasicMaterial({ color: '#3d4149' }))
    private linkDone = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 12), new THREE.MeshBasicMaterial({ color: '#f6ad4f' }))
    private pieces: Piece[] = []
    private lighting!: StudioLighting
    private udderCenter = new THREE.Vector3() // world, at rest
    private probe = new THREE.Vector3()
    private travel = new THREE.Vector3()
    private q = new THREE.Quaternion()
    private ringY = 0
    private streamA = 0
    private kickAnim = 0
    private punch = 0
    // geometry constants read from the loaded models
    private udderH = 0.45
    private bucketInner = { bottom: 0.02, top: 0.29, radius: 0.215 }

    constructor(canvas: HTMLCanvasElement) {
        // Same renderer settings as the game: no tone mapping (the plastic materials tone-map themselves).
        this.renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
        this.renderer.toneMapping = THREE.NoToneMapping
        this.renderer.outputColorSpace = THREE.SRGBColorSpace
        this.renderer.shadowMap.enabled = true
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        this.renderer.setClearColor('#c9cdd3', 1)
        this.scene.add(this.camera)
    }

    private async piece(loader: GLTFLoader, name: string, url: string, withLook = true): Promise<Piece> {
        const gltf = await loader.loadAsync(url)
        const object = gltf.scene as unknown as THREE.Object3D
        object.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return
            o.castShadow = true
            o.receiveShadow = true
        })
        let look: PlasticLook | undefined
        if (withLook && lookNames.includes(name)) {
            look = new PlasticLook(structuredClone(lookFor(name)))
            look.apply(object)
        }
        const box = new THREE.Box3().setFromObject(object)
        const piece: Piece = { name, object, look, center: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()), clips: gltf.animations as unknown as THREE.AnimationClip[] }
        this.pieces.push(piece)
        return piece
    }

    async init() {
        await this.renderer.init()
        const loader = new GLTFLoader()
        const s = this.scene

        // Ground: the meadow's grass colour, unlit like the game's painted ground; the studio
        // lighting adds a soft shadow catcher on top.
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: '#6f8436' }))
        ground.rotation.x = -Math.PI / 2
        s.add(ground)

        // Lighting: the one the tractor's look was tuned under, like the game.
        this.lighting = new StudioLighting(s, this.renderer, structuredClone(lookFor('VH_Tractor_A').scene), { width: 60, depth: 60 })

        // The real cow, with its idle clip.
        this.cowGltf = await loader.loadAsync(cowUrl)
        this.cow = cloneSkinned(this.cowGltf.scene as unknown as THREE.Object3D)
        this.cow.traverse((o) => {
            if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true }
            if (o instanceof THREE.Mesh) this.findCowUdder(o)
            if (!this.legBone && /LegBack.?L/i.test(o.name)) this.legBone = o
        })
        if (lookNames.includes('CH_Cow_A')) new PlasticLook(structuredClone(lookFor('CH_Cow_A'))).apply(this.cow)
        this.cowMixer = new THREE.AnimationMixer(this.cow)
        const idle = THREE.AnimationClip.findByName(this.cowGltf.animations, 'CH_Cow_A@Idle')
        if (idle) this.cowMixer.clipAction(idle).play()
        this.cow.rotation.y = -Math.PI / 2 // faces -x: its rear toward the camera's side
        s.add(this.cow)

        // Milking pieces.
        this.udderPiece = await this.piece(loader, 'PR_Udder_A', udderUrl)
        this.udderRigged = await this.piece(loader, 'PR_Udder_B', udderRiggedUrl)
        // Bones move the skin out of the bounds computed at rest, so never cull it.
        this.udderRigged.object.traverse((o) => {
            if (!(o instanceof THREE.SkinnedMesh)) return
            o.frustumCulled = false
            this.milked = new MilkedTeat(o, 'teat_F_R')
            this.milked.bone.quaternion.identity() // modelled leaning outwards; straight down, so the ring slides along it
        })
        this.teat = await this.piece(loader, 'PR_Teat_A', teatUrl)
        this.ring = await this.piece(loader, 'PR_MilkRing_A', ringUrl)
        const bucket = await this.piece(loader, 'PR_MilkBucket_A', bucketUrl)
        this.udderH = this.udderPiece.size.y

        s.add(this.rig)
        // udder: pivot at the belly, so it squashes about its top
        this.udderPiece.object.position.y = -this.udderH
        this.udderPivot.add(this.udderPiece.object, this.udderRigged.object)
        this.rig.add(this.udderPivot)
        // teat: many rings, pinched each frame
        this.teatGroup.add(this.teat.object)
        this.rig.add(this.teatGroup)
        this.teat.object.traverse((o) => { if (o instanceof THREE.Mesh) this.teatMesh = o })
        this.teatBase = Float32Array.from(this.teatMesh.geometry.attributes.position.array as ArrayLike<number>)
        this.ring.object.position.sub(this.ring.center)
        this.ringGroup.add(this.ring.object)
        this.ring.object.traverse((o) => { if (o instanceof THREE.Mesh) this.ringMats.push(o.material as THREE.MeshPhysicalNodeMaterial) })
        this.rig.add(this.ringGroup)
        // the player's right hand, closed on the teat
        const hand = await this.piece(loader, 'CH_Hand_A', handUrl)
        this.hand = new RiggedHand(hand.object, hand.clips)
        this.rig.add(this.hand.group)

        // bucket, standing on the ground under the teat
        this.bucketGroup.add(bucket.object)
        s.add(this.bucketGroup)
        const milkMat = new THREE.MeshPhysicalMaterial({ color: '#fffdf7', roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.1 })
        this.milk = new THREE.Mesh(new THREE.CylinderGeometry(this.bucketInner.radius, this.bucketInner.radius, 1, 32), milkMat)
        this.milk.geometry.translate(0, 0.5, 0)
        this.milk.castShadow = true
        this.bucketGroup.add(this.milk)

        // milk jet and drops (in rig space)
        this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), new THREE.MeshBasicMaterial({ color: '#fffdf7', transparent: true }))
        this.rig.add(this.stream)
        const dropGeo = new THREE.SphereGeometry(0.025, 8, 6), dropMat = new THREE.MeshBasicMaterial({ color: '#fffdf7' })
        for (let i = 0; i < 120; i++) {
            const mesh = new THREE.Mesh(dropGeo, dropMat)
            mesh.visible = false
            this.rig.add(mesh)
            this.drops.push({ mesh, vx: 0, vy: 0, live: false })
        }

        this.rig.add(this.zone.mesh, this.nextZone.mesh, this.endZone.mesh, this.link, this.linkDone)

        // scenery from the game: fence and farmhouse behind the cow
        const fence = await this.piece(loader, 'PR_Fence_A', fenceUrl)
        const fences = new THREE.Group()
        for (let i = 0; i < this.fenceAt.count; i++) {
            const f = i === 0 ? fence.object : fence.object.clone()
            f.position.set(this.fenceAt.x + (i - (this.fenceAt.count - 1) / 2) * this.fenceAt.spacing, 0, this.fenceAt.z)
            fences.add(f)
        }
        s.add(fences)
        const house = await this.piece(loader, 'EN_House_A', houseUrl)
        house.object.position.set(this.houseAt.x, 0, this.houseAt.z)
        s.add(house.object)
        this.scenery = [ground, this.lighting.catcher, this.cow, fences, house.object]

        this.post = new PostFx(this.renderer, this.scene, this.camera, withDefaults(presetFile as never))
        this.layout()
        this.resize()
    }

    /**
     * The cow is one mesh, so its own udder is hidden by leaving its triangles out of the index.
     * They are the pink ones (first palette cell) of the rear half, under the belly (rest pose, metres).
     */
    private findCowUdder(mesh: THREE.Mesh) {
        const { position, uv } = mesh.geometry.attributes, full = mesh.geometry.index
        if (!full || !uv) return
        const isUdder = (i: number) => uv.getX(i) < 0.125 && uv.getY(i) < 0.125
            && position.getZ(i) < 0 && position.getY(i) > 0.35 && position.getY(i) < 0.7
        const kept: number[] = []
        for (let t = 0; t < full.count; t += 3) {
            const tri = [full.getX(t), full.getX(t + 1), full.getX(t + 2)]
            if (!tri.every(isUdder)) kept.push(...tri)
        }
        this.cowUdder.push({ mesh, full, without: new THREE.Uint32BufferAttribute(kept, 1) })
    }

    private get bucketShown() { return !this.studioBackground || this.studioBucket }
    private get rigged() { return this.udderModel === 'PR_Udder_B' }
    /** Rig height of the rigged udder's origin: its underside sits just above the ring's highest point. */
    private riggedBase() { return this.ringTop + this.riggedUdder.lift - 0.45 * this.riggedUdder.scale }

    /** Positions that depend on the layout values (called at start and from the GUI). */
    layout() {
        const S = this.rigScale
        this.rig.position.set(this.rigPos.x, this.rigPos.y, 0)
        this.rig.scale.setScalar(S)
        this.bucketGroup.position.set(this.rigPos.x, 0, 0)
        this.bucketGroup.scale.setScalar(S)
        this.cow.scale.setScalar(this.cowScale)
        this.cow.position.set(this.cowPos.x, 0, this.cowPos.z)
        this.lighting.setTarget(this.rig.position)
        const r = this.riggedUdder
        this.udderRigged.object.scale.setScalar(r.scale)
        // Turned, then moved so the milked teat hangs at the rig's centre, where the ring runs.
        const up = new THREE.Vector3(0, 1, 0), turn = THREE.MathUtils.degToRad(-r.turn)
        const pivot = this.milked.pivot.clone().applyAxisAngle(up, turn).multiplyScalar(r.scale)
        this.udderRigged.object.rotation.y = turn
        this.udderRigged.object.position.set(-pivot.x, this.riggedBase(), -pivot.z)
        // From the dome's top to the milked teat's tip.
        const top = this.rigged ? this.riggedBase() + this.udderRigged.size.y * r.scale : 0
        this.udderCenter.set(this.rigged ? -pivot.x : 0, (top + this.ringBottom - 0.06) / 2, this.rigged ? -pivot.z : 0).multiplyScalar(S).add(this.rig.position)
        this.bucketGroup.visible = this.bucketShown
        this.ringGroup.visible = this.showRing
        this.teatGroup.visible = this.udderModel === 'PR_Udder_A'
        this.udderPiece.object.visible = this.udderModel === 'PR_Udder_A'
        this.udderRigged.object.visible = this.udderModel === 'PR_Udder_B'
        for (const o of this.scenery) o.visible = !this.studioBackground
        this.scene.backgroundNode = this.studioBackground ? this.studio.node : null
        const hide = this.hideCowUdder && this.udderModel === 'PR_Udder_B'
        for (const c of this.cowUdder) c.mesh.geometry.setIndex(hide ? c.without : c.full)
    }

    resize() {
        const w = innerWidth, h = innerHeight
        this.renderer.setSize(w, h)
        this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
        this.camera.aspect = w / h
        this.camera.updateProjectionMatrix()
    }

    private setCamera(shake: number) {
        const c = this.cam, s = this.studioCam, t = this.udderCenter
        if (this.studioBackground) {
            const angle = THREE.MathUtils.degToRad(s.angle), rise = THREE.MathUtils.degToRad(s.rise),
                y = THREE.MathUtils.lerp(t.y, this.rig.position.y + this.ringRigY(0.5) * this.rigScale, s.onTeat) + s.aimUp
            const x = THREE.MathUtils.lerp(t.x, this.rig.position.x, s.onTeat), z = THREE.MathUtils.lerp(t.z, this.rig.position.z, s.onTeat)
            this.camera.position.set(
                x + Math.sin(angle) * Math.cos(rise) * s.distance, y + Math.sin(rise) * s.distance, z + Math.cos(angle) * Math.cos(rise) * s.distance)
            this.camera.lookAt(x, y, z)
        } else {
            this.camera.position.set(c.x, c.y, c.z)
            this.camera.lookAt(c.lookX, c.lookY, c.lookZ)
        }
        this.camera.fov = (this.studioBackground ? s.fov : c.fov) - this.punchAmount * this.punch + (innerWidth / innerHeight < 1.1 ? 12 : 0)
        this.camera.updateProjectionMatrix()
        this.camera.updateMatrixWorld()
        if (shake > 0) {
            this.camera.position.x += (Math.random() - 0.5) * this.shakeAmount * shake
            this.camera.position.y += (Math.random() - 0.5) * this.shakeAmount * shake * 0.7
        }
        this.camera.updateMatrixWorld()
    }

    private ringRigY(pos: number) { return this.ringTop + pos * (this.ringBottom - this.ringTop) }
    private toWorld(x: number, y: number, z: number) { return this.rig.localToWorld(this.probe.set(x, y, z)).clone() }
    private toScreen(v: THREE.Vector3) {
        const p = v.clone().project(this.camera)
        return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (1 - (p.y * 0.5 + 0.5)) * innerHeight }
    }

    /** Screen y (px) of the top and bottom of the ring's run: the mouse height maps onto it. */
    tubeScreenRange(): [number, number] {
        this.setCamera(0)
        return [this.toScreen(this.toWorld(0, this.ringRigY(0), 0)).y, this.toScreen(this.toWorld(0, this.ringRigY(1), 0)).y]
    }

    /** Screen position (px) of the current target zone's edge, for its label: on the left, as the arm is on the right. */
    zoneScreen(S: State): { x: number; y: number } {
        return this.toScreen(this.toWorld(-this.zoneWidth / 2, this.ringRigY(S.phase === 'hold' ? CFG.hold.center : zoneAim(S.zone)), 0))
    }

    update(S: State, dt: number, events: GameEvent[]) {
        for (const e of events) {
            if (e.type === 'zoneHit') { this.udder.kick(e.perfect ? this.udder.perfectKick : this.udder.hitKick); this.punch = Math.max(this.punch, e.perfect ? 0.8 : 0.5) }
            else if (e.type === 'kickLand') { this.udder.kick(this.udder.hitKick); this.punch = 1.2 }
            else if (e.type === 'kickHit' || e.type === 'tantrum') { this.udder.kick(this.udder.hoofKick); this.punch = 1.6 }
            else if (e.type === 'holdDone') this.punch = 1
            else if (e.type === 'win') this.punch = 1
        }
        this.punch = Math.max(0, this.punch - dt * 5)
        this.setCamera(S.shake)

        // cow: idle clip, then the kick on top of it
        this.cowMixer.update(dt)
        const target = S.kick === 1 ? 1 : S.kick === 2 ? -1 : 0
        this.kickAnim += (target - this.kickAnim) * Math.min(1, dt * (S.kick === 2 ? 40 : 14))
        if (this.legBone) {
            const a = this.kickAnim >= 0 ? this.kickAnim * this.kick.rise : -this.kickAnim * this.kick.hit
            const axis = ['x', 'y', 'z'][this.kick.axis] as 'x' | 'y' | 'z'
            this.legBone.rotation[axis] += a
        }
        this.cow.position.x = this.cowPos.x + (S.agit > 0.6 ? Math.sin(performance.now() / 35) * 0.02 * (S.agit - 0.6) : 0)

        // udder jelly; the teat top follows the udder's bottom
        this.udder.update(dt, S.flow)
        this.udderPivot.scale.set(this.udder.scaleXZ, this.udder.scaleY, this.udder.scaleXZ)
        this.udderPivot.rotation.z = this.udder.tilt
        const tipY = this.ringBottom - 0.06
        this.teatGroup.position.y = tipY + (1 - this.udder.scaleY) * 0.36 * 0.7
        this.teatGroup.rotation.z = this.udder.tilt * 0.4

        // ring and hand
        const q = S.press
        this.ringY = this.ringRigY(S.pos)
        // On the rigged udder the ring follows the swaying teat; the target boxes never move.
        const tilt = this.rigged ? this.udder.tilt : 0, ringScale = this.rigged ? this.riggedUdder.ringScale : 1
        this.ringGroup.position.set(-Math.sin(tilt) * this.ringY, this.ringY, 0)
        this.ringGroup.rotation.z = tilt
        this.ringGroup.scale.set(1 - this.ringShrink * q, 1, 1 - this.ringShrink * q).multiplyScalar(ringScale)
        for (const m of this.ringMats) m.color.setRGB(1, 1 - 0.7 * q, 1 - 0.75 * q)

        // The arm's frame stays at the middle of the run; the hand travels from there.
        const middle = this.ringRigY(0.5), g = this.hand.group
        g.position.set(0, middle, 0)
        g.rotation.y = THREE.MathUtils.degToRad(this.handTurn)
        g.scale.setScalar(this.handScale)
        this.travel.copy(this.ringGroup.position).sub(g.position).divideScalar(this.handScale).applyQuaternion(this.q.copy(g.quaternion).invert())
        this.hand.update(this.travel, this.teatRadius() / this.handScale, q)

        if (this.rigged) this.shapeMilkedTeat(q)
        else { this.pinchTeat(q); this.tip.set(0, this.teatGroup.position.y, 0) }
        this.updateZone(S)

        // milk
        const fill = clamp01(S.milk / S.target)
        const b = this.bucketInner
        this.milk.visible = fill > 0.001
        this.milk.scale.y = Math.max(0.001, fill * (b.top - b.bottom))
        this.milk.position.y = b.bottom
        const groundRig = -this.rigPos.y / this.rigScale
        // Without a bucket the milk falls out of the picture.
        const surface = this.bucketShown ? groundRig + b.bottom + fill * (b.top - b.bottom) : groundRig - 2
        this.updateStream(S, dt, surface)

        this.post.render()
    }

    /** Radius of the milked teat where the hand is, before the squeeze, in the rig. */
    private teatRadius() {
        const r = this.riggedUdder
        if (!this.rigged) return 0.055 // PR_Teat_A, about the same all along
        const top = this.riggedBase() + this.milked.pivot.y * r.scale, bottom = this.ringBottom - 0.06
        return this.milked.radiusAt((top - this.ringY / this.udder.scaleY) / r.scale, (top - bottom) / r.scale - this.milked.length, r.teatWidth, r.teatEven) * r.scale * this.udder.scaleXZ
    }

    private shapeMilkedTeat(q: number) {
        const r = this.riggedUdder, squash = this.udder.scaleY, sigma = this.pinchLength * (this.ringTop - this.ringBottom)
        const top = this.riggedBase() + this.milked.pivot.y * r.scale, bottom = this.ringBottom - 0.06
        // The whole udder squashes about the belly, so the ring's height is undone by that squash.
        this.milked.shape((top - bottom) / r.scale - this.milked.length, r.teatWidth, r.teatEven, (top - this.ringY / squash) / r.scale, this.pinch * q, sigma / r.scale)
        const y = bottom * squash
        this.tip.set(-Math.sin(this.udder.tilt) * y, Math.cos(this.udder.tilt) * y, 0)
    }

    private pinchTeat(q: number) {
        const geo = this.teatMesh.geometry, pos = geo.attributes.position
        const sigma = this.pinchLength * (this.ringTop - this.ringBottom) * -1
        const gy = this.teatGroup.position.y
        for (let i = 0; i < pos.count; i++) {
            const x = this.teatBase[i * 3], y = this.teatBase[i * 3 + 1], z = this.teatBase[i * 3 + 2]
            const d = (gy + y - this.ringY) / sigma
            const k = 1 - this.pinch * q * Math.exp(-d * d)
            pos.setXYZ(i, x * k, y, z * k)
        }
        pos.needsUpdate = true
        geo.computeVertexNormals()
    }

    private updateZone(S: State) {
        const Z = S.zone, hold = S.phase === 'hold', show = S.phase === 'play' || S.phase === 'intro' || hold
        const linked = show && !hold && Z.type !== 'click', slide = Z.type === 'slide'
        this.zone.mesh.visible = show
        this.nextZone.mesh.visible = show && !hold && !linked // it would read as a third point
        this.endZone.mesh.visible = this.link.visible = linked
        this.linkDone.visible = linked && slide && Z.stage === 1
        if (!show) return
        const run = Math.abs(this.ringTop - this.ringBottom), width = this.zoneWidth
        const orange = '#f6ad4f', green = '#8fa787', red = '#d9302a', dark = '#3d4149'
        if (hold) {
            const H = CFG.hold
            this.zone.set(this.ringRigY(H.center), width * this.holdWidth, 2 * H.half * run, S.holdTime / H.time, orange, S.squeezed ? green : dark)
            return
        }
        const h = 2 * Z.half * run, frac = S.phase === 'play' ? Math.max(0, Z.left / Z.duration) : 1
        const color = frac < 0.3 ? red : orange
        const line = Math.abs(S.pos - zoneAim(Z)) < Z.half ? green : dark // green: you are in, press
        const first = this.ringRigY(Z.center), second = this.ringRigY(Z.end)
        // The point to reach fills up with time; the first one turns green once it is done.
        if (Z.stage === 0) this.zone.set(first, width, h, 1 - frac, color, line)
        else this.zone.set(first, width, h, 0, green, green)
        this.nextZone.setOpacity(this.nextOpacity, this.nextOpacity, this.nextOpacity * 2)
        this.nextZone.set(this.ringRigY(Z.next.center), width, h, 0, '#fffdf7', dark)
        if (!linked) return
        const endWidth = slide ? width * this.slideEndWidth : width
        this.endZone.set(second, endWidth, slide ? h * CFG.zoneTypes.slideEndTolerance : h, Z.stage === 1 ? 1 - frac : 0, Z.stage === 1 ? color : '#fffdf7', Z.stage === 1 ? line : dark)
        this.placeLink(this.link, first, second, width, endWidth, 1, 1)
        const at = clamp01((S.pos - Z.center) / (Z.end - Z.center))
        this.placeLink(this.linkDone, first, second, width, endWidth, Math.max(0.001, at), 1.6)
    }

    /** A bar down the front of the zones, from the first point to a share `part` of the way to the second. */
    private placeLink(bar: THREE.Mesh, y1: number, y2: number, width1: number, width2: number, part: number, thickness: number) {
        const dy = (y2 - y1) * part, dz = (width2 - width1) / 2 * part
        bar.position.set(0, y1 + dy / 2, width1 / 2 + dz / 2)
        bar.rotation.x = Math.atan2(dz, dy)
        bar.scale.set(this.linkThickness * thickness, Math.hypot(dy, dz), this.linkThickness * thickness)
    }

    private updateStream(S: State, dt: number, surface: number) {
        this.streamA += ((S.flow > 0.15 ? 1 : 0) - this.streamA) * Math.min(1, dt * 24)
        const tip = this.tip.y, tipX = this.tip.x
        this.stream.visible = this.streamA > 0.05
        if (this.stream.visible) {
            const len = Math.max(0.01, tip - surface)
            this.stream.scale.set(1, len, 1)
            this.stream.position.set(tipX, tip - len / 2, 0)
            ;(this.stream.material as THREE.MeshBasicMaterial).opacity = this.streamA
        }
        if (S.flow > 0.15) {
            for (let n = 0; n < 2; n++) {
                const d = this.drops.find((x) => !x.live)
                if (!d) break
                d.live = true
                d.mesh.visible = true
                d.mesh.position.set(tipX + (Math.random() - 0.5) * 0.06, tip, (Math.random() - 0.5) * 0.06)
                d.vx = (Math.random() - 0.5) * 0.6
                d.vy = -(0.6 + Math.random() * 1)
            }
        }
        for (const d of this.drops) {
            if (!d.live) continue
            d.vy -= 8 * dt
            d.mesh.position.x += d.vx * dt
            d.mesh.position.y += d.vy * dt
            if (d.mesh.position.y < surface) { d.live = false; d.mesh.visible = false }
        }
    }

    private addHandGui(parent: GUI) {
        const f = parent.addFolder('first-person hand'), h = this.hand
        f.add(h.grip, 'released', 0, 1.3, 0.01).name('grip, released')
        f.add(h.grip, 'pressed', 0, 1.3, 0.01).name('grip, pressed')
        f.add(h.grip, 'palmIn', 0, 0.05, 0.001).name('palm follows the squeeze')
        f.add(this, 'handScale', 0.5, 2, 0.01).name('arm size')
        f.add(this, 'handTurn', -90, 90, 1).name('turn round the teat °')
        f.add(h, 'shoulderFollow', 0, 1, 0.01).name('shoulder follows the hand')
        f.add(h.fade, 'opacity', 0, 1, 0.01).name('elbow and shoulder opacity')
        f.add(h.fade, 'from', 0, 2, 0.01).name('fade starts (1 = elbow)')
        f.add(h.fade, 'to', 0, 2, 0.01).name('fade ends (1 = elbow)')
        f.add(this, 'showRing').name('show the milking ring').onChange(() => this.layout())
    }

    addGui(parent: GUI) {
        const f = parent.addFolder('mini-game scene')
        f.add(this, 'cowScale', 1, 4, 0.01).onChange(() => this.layout())
        f.add(this.cowPos, 'x', -3, 3, 0.01).name('cow x').onChange(() => this.layout())
        f.add(this.cowPos, 'z', -2, 2, 0.01).name('cow z').onChange(() => this.layout())
        f.add(this, 'rigScale', 0.3, 1.5, 0.01).onChange(() => this.layout())
        f.add(this.rigPos, 'x', -2, 2, 0.01).name('udder x').onChange(() => this.layout())
        f.add(this.rigPos, 'y', 0.4, 2, 0.01).name('udder y').onChange(() => this.layout())
        f.add(this, 'ringTop', -0.7, 0, 0.005)
        f.add(this, 'ringBottom', -1, -0.4, 0.005)
        f.add(this, 'pinch', 0, 0.8, 0.01)
        f.add(this, 'pinchLength', 0.03, 0.4, 0.005)
        f.add(this, 'ringShrink', 0, 0.4, 0.01)
        f.add(this, 'zoneWidth', 0.2, 1.2, 0.01).name('zone diameter')
        f.add(this, 'nextOpacity', 0, 0.5, 0.01).name('next zone opacity')
        f.add(this, 'slideEndWidth', 0.2, 1.2, 0.01).name('slide end size')
        f.add(this, 'holdWidth', 0.5, 2, 0.01).name('hold zone size')
        f.add(this, 'linkThickness', 0.005, 0.08, 0.001).name('link thickness')
        this.addHandGui(parent)
        const c = parent.addFolder('camera')
        c.add(this.cam, 'x', -4, 4, 0.01); c.add(this.cam, 'y', 0, 4, 0.01); c.add(this.cam, 'z', 0.5, 8, 0.01)
        c.add(this.cam, 'lookX', -2, 2, 0.01); c.add(this.cam, 'lookY', 0, 2, 0.01); c.add(this.cam, 'fov', 15, 70, 0.1)
        c.add(this, 'shakeAmount', 0, 0.15, 0.001)
        c.add(this, 'punchAmount', 0, 8, 0.1)
        const k = parent.addFolder('cow kick (rear left leg)')
        k.add(this.kick, 'rise', -1.5, 1.5, 0.01); k.add(this.kick, 'hit', -2, 2, 0.01); k.add(this.kick, 'axis', { x: 0, y: 1, z: 2 })
        const sc = parent.addFolder('scenery')
        sc.add(this.houseAt, 'x', -30, 30, 0.1).onChange((x: number) => this.pieces.find((p) => p.name === 'EN_House_A')?.object.position.setX(x))
        const u = parent.addFolder('udder bounce')
        u.add(this, 'udderModel', ['PR_Udder_A', 'PR_Udder_B']).name('udder model').onChange(() => this.layout())
        u.add(this, 'studioBackground').name('pink studio background').onChange(() => this.layout())
        u.add(this, 'studioBucket').name('bucket on pink background').onChange(() => this.layout())
        this.studio.addGui(u)
        const studioCam = u.addFolder('studio camera').close()
        studioCam.add(this.studioCam, 'angle', -90, 90, 0.5); studioCam.add(this.studioCam, 'rise', -30, 60, 0.5)
        studioCam.add(this.studioCam, 'onTeat', 0, 1, 0.01).name('aim: udder / teat')
        studioCam.add(this.studioCam, 'distance', 0.8, 8, 0.05); studioCam.add(this.studioCam, 'aimUp', -1, 1, 0.01).name('aim up / down')
        studioCam.add(this.studioCam, 'fov', 10, 80, 0.5)
        u.add(this.riggedUdder, 'scale', 0.1, 1, 0.005).name('rigged scale').onChange(() => this.layout())
        u.add(this.riggedUdder, 'turn', -180, 180, 1).name('udder turn °').onChange(() => this.layout())
        u.add(this.riggedUdder, 'lift', -0.3, 0.3, 0.005).name('rigged lift').onChange(() => this.layout())
        u.add(this.riggedUdder, 'teatWidth', 0.4, 1.5, 0.01).name('milked teat width')
        u.add(this.riggedUdder, 'teatEven', 0, 1, 0.01).name('milked teat evenness')
        u.add(this.riggedUdder, 'ringScale', 0.5, 2, 0.01).name('ring size')
        u.add(this, 'hideCowUdder').name('hide cow udder (rigged)').onChange(() => this.layout())
        const ranges = { stiffness: [20, 400], damping: [0.5, 30], squash: [0, 0.6], sway: [0, 0.4], hitKick: [0, 12], perfectKick: [0, 12], hoofKick: [0, 18], flowDrive: [0, 40], flowFreq: [5, 60] } as const
        for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) u.add(this.udder, key, ranges[key][0], ranges[key][1], 0.01)
        this.lighting.addGui(parent)
        const looks = parent.addFolder('plastic looks').close()
        for (const p of this.pieces) if (p.look) addPlasticLookGui(looks.addFolder(p.name).close(), p.look)
        addPostGui(parent, this.post)
    }
}
