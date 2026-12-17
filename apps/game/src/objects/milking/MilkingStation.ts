import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import PlasticGrain from '@gob/plastic/PlasticGrain'
import type Piece from '../../classes/Piece'
import type Camera from '../../utils/Camera'
import type { CameraFocus } from '../../utils/Camera'
import { bucketFill, holdTimeOf, near, zoneAim, type GameEvent, type State } from '../../game/logic'
import ZoneIcons, { type Point } from '../../ui/ZoneIcons'
import UdderBounce from '../udder/UdderBounce'
import MilkedTeat from '../udder/MilkedTeat'
import RiggedHand from '../hand/RiggedHand'
import { MilkDropsCpu, type MilkDrops } from './MilkDrops'
import { MilkDropsGpu } from './MilkDropsGpu'

export type UdderModel = 'PR_Udder_A' | 'PR_Udder_B' // A: the first udder, B: the rigged one (default)

/** The milking pieces, loaded with their looks. */
export interface MilkingPieces {
    udder: Piece
    udderRigged: Piece
    teat: Piece
    ring: Piece
    bucket: Piece
    hand: Piece
}

/**
 * Everything the player milks: the udder (bouncing), the milked teat (pinched under the hand), the
 * player's arm, the milking ring, the milk jet and drops, the bucket, and the target zone icons
 * drawn over the teat.
 *
 * The pieces are modelled in a design frame (see models/scripts/build_pr_milking_game.py): a "rig"
 * group holds them at `rigScale`, hanging from the cow's belly. Positions along the teat are 0
 * (top of the hand's run) to 1 (just above the tip). Values are named properties and tweakable
 * in the debug GUI (rule C7).
 */
export default class MilkingStation {
    public rig = new THREE.Group()
    public bucketGroup = new THREE.Group()
    public udder = new UdderBounce()
    // Fine granular plastic on the udder and the hand (Émilien, 2026-12-16). scale: texture repeats per metre.
    public grain = new PlasticGrain({ enabled: true, strength: 0.5, scale: 6, roughness: 0.15 })
    public icons: ZoneIcons

    // Layout (dev rule C6): world metres for the rig, design units (x rigScale) inside it.
    public layoutParams = {
        rigScale: 0.85,
        rigX: -0.05, // where the udder meets the belly
        rigY: 1.25,
        udderModel: 'PR_Udder_B' as UdderModel,
        studioBucket: false, // show the bucket on the pink studio background
    }
    // Rigged udder, design units. Its front right teat is the one milked: the udder is placed so this
    // teat hangs where the ring runs. `lift` raises the udder; the teat then lengthens so its tip
    // stays just under the ring's lowest point. `turn` (degrees) brings the milked teat to the front.
    public riggedUdder = { scale: 0.55, lift: 0.17, turn: 45, teatWidth: 1, teatEven: 0.6, ringScale: 1.25 }
    public params = {
        handScale: 1.25, // the arm's size; the hand itself is fitted to the teat
        handTurn: -15, // degrees round the teat: the FPS framing looks from 15 degrees to the right, this camera from the front
        showRing: false, // the milking ring, where the hand holds the teat
        ringTop: -0.46, // design units, in the rig: ring y at position 0 ...
        ringBottom: -0.84, // ... and at position 1 (just above the tip)
        // Design units the click point (the ring, the zone icons, where the pointer aims) sits above the
        // hand's middle, so it meets the thumb at the top of the fist (Émilien, 2026-12-17).
        pointLift: 0.1,
        pinch: 0.32, // how much the teat narrows under the ring when pressed
        pinchLength: 0.25, // length of the pinch, as a share of the teat run
        ringShrink: 0.12,
        ringHeight: 2.69, // the milking ring's height, times its modelled one (Émilien, 2026-12-17)
        ringIsTolerance: true, // the ring's height, hidden or not, widens every zone: the thumb only has to be in it
        flowShown: 0.15, // milk flow above which the jet and drops show
    }
    // The milk drops (Émilien, 2026-12-17: "GPGPU ?"). On the GPU: moved by a compute shader and drawn
    // in one call, so their number costs almost nothing; off: the CPU pool they had before (same look).
    // Pools: the CPU one is full at `cpuPool` (new drops skipped); the GPU ring recycles its oldest.
    public dropParams = {
        gpu: true,
        cpuPool: 240, // the rewards' bursts need more than the jet
        gpuPool: 1024, // Claude's value, to confirm: a few hundred drops live at most today
    }

    // Debug preview of where the player aims: a see-through box over the zone's tolerance (green when
    // inside, red outside) and a thin plate at the aimed point, to line the thumb up with it.
    public aimPreview = { show: false, width: 0.3, opacity: 0.25 }
    private toleranceBox: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>
    private aimPlate: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>

    private camera: Camera
    private pieces: MilkingPieces
    private udderPivot = new THREE.Group()
    private teatGroup = new THREE.Group()
    private teatMesh!: THREE.Mesh
    private teatBase: Float32Array
    private ringGroup = new THREE.Group()
    private ringMaterials: THREE.MeshPhysicalNodeMaterial[] = []
    private hand: RiggedHand
    private milked!: MilkedTeat
    private tip = new THREE.Vector3() // tip of the milked teat, in the rig: the milk leaves from there
    private milk: THREE.Mesh
    private stream: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>
    private drops!: MilkDrops
    private renderer: THREE.WebGPURenderer
    private iconAt = { x: 0, y: 0, radius: 0 } // last drawn zone, for the storybook's label
    private udderCenter = new THREE.Vector3() // world, at rest
    private teatMiddle = new THREE.Vector3() // world: the middle of the hand's run
    private probe = new THREE.Vector3()
    private travel = new THREE.Vector3()
    private quaternion = new THREE.Quaternion()
    private ringY = 0 // the aimed point: where the ring is
    private handY = 0 // where the hand holds and squeezes the teat: pointLift below the ring
    private streamAlpha = 0
    private studioBackground = true
    // Read from the loaded models.
    private udderHeight: number
    private bucketInner = { bottom: 0.02, top: 0.29, radius: 0.215 }

    constructor(pieces: MilkingPieces, camera: Camera, canvas: HTMLCanvasElement, renderer: THREE.WebGPURenderer) {
        this.pieces = pieces
        this.renderer = renderer
        this.camera = camera
        this.icons = new ZoneIcons(canvas)
        const { udder, udderRigged, teat, ring, bucket, hand } = pieces

        // Bones move the skin out of the bounds computed at rest, so never cull it.
        udderRigged.object.traverse((object) => {
            if (!(object instanceof THREE.SkinnedMesh)) return
            object.frustumCulled = false
            this.milked = new MilkedTeat(object, 'teat_F_R')
            this.milked.bone.quaternion.identity() // modelled leaning outwards; straight down, so the ring slides along it
        })
        this.udderHeight = udder.size.y

        // Udder: pivot at the belly, so it squashes about its top.
        udder.object.position.y = -this.udderHeight
        this.udderPivot.add(udder.object, udderRigged.object)
        this.rig.add(this.udderPivot)
        // Teat of the first udder: many rings, pinched each frame.
        this.teatGroup.add(teat.object)
        this.rig.add(this.teatGroup)
        teat.object.traverse((object) => { if (object instanceof THREE.Mesh) this.teatMesh = object })
        this.teatBase = Float32Array.from(this.teatMesh.geometry.attributes.position.array as ArrayLike<number>)
        ring.object.position.sub(ring.center)
        this.ringGroup.add(ring.object)
        ring.object.traverse((object) => { if (object instanceof THREE.Mesh) this.ringMaterials.push(object.material as THREE.MeshPhysicalNodeMaterial) })
        this.rig.add(this.ringGroup)
        // The player's right hand, closed on the teat.
        this.hand = new RiggedHand(hand.object, hand.clips)
        this.rig.add(this.hand.group)
        // After the looks (applied when the pieces load): both udders, the first udder's teat and the whole arm.
        for (const piece of [udder, udderRigged, teat, hand]) this.grain.attach(piece.object)

        // Aim preview (debug), drawn over everything so the hand never hides it.
        const see = (color: string) => new THREE.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false })
        this.toleranceBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), see('#2ecc71'))
        this.aimPlate = new THREE.Mesh(new THREE.BoxGeometry(1, 0.006, 1), see('#ff2a2a'))
        this.toleranceBox.renderOrder = this.aimPlate.renderOrder = 10
        this.rig.add(this.toleranceBox, this.aimPlate)

        // Bucket, standing on the ground under the teat.
        this.bucketGroup.add(bucket.object)
        const milkMaterial = new THREE.MeshPhysicalMaterial({ color: '#fffdf7', roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.1 })
        this.milk = new THREE.Mesh(new THREE.CylinderGeometry(this.bucketInner.radius, this.bucketInner.radius, 1, 32), milkMaterial)
        this.milk.geometry.translate(0, 0.5, 0)
        this.milk.castShadow = true
        this.bucketGroup.add(this.milk)

        // Milk jet and drops, in the rig.
        this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1, 8), new THREE.MeshBasicMaterial({ color: '#fffdf7', transparent: true }))
        this.rig.add(this.stream)
        this.buildDrops()
    }

    /** (Re)builds the drops, on the GPU or the CPU (`dropParams`); the live ones are dropped. */
    public buildDrops() {
        this.drops?.dispose()
        const d = this.dropParams
        this.drops = d.gpu ? new MilkDropsGpu(this.renderer, d.gpuPool) : new MilkDropsCpu(d.cpuPool)
        this.rig.add(this.drops.object)
    }

    private get rigged() { return this.layoutParams.udderModel === 'PR_Udder_B' }
    private get bucketShown() { return !this.studioBackground || this.layoutParams.studioBucket }
    /** Rig height of the rigged udder's origin: its underside sits just above the ring's highest point. */
    private riggedBase() { return this.params.ringTop + this.riggedUdder.lift - 0.45 * this.riggedUdder.scale }
    /** Rig height of the hand's middle at a position of the run (0 top, 1 tip). */
    private ringRigY(pos: number) { return this.params.ringTop + pos * (this.params.ringBottom - this.params.ringTop) }
    /** Rig height of the click point at a position of the run: the ring and the zones, above the hand. */
    private pointRigY(pos: number) { return this.ringRigY(pos) + this.params.pointLift }
    /** The teat's tip, in the rig: just under the lowest place the hand goes. */
    private get tipRigY() { return this.params.ringBottom - 0.06 }
    private toWorld(x: number, y: number, z: number) { return this.rig.localToWorld(this.probe.set(x, y, z)).clone() }

    /** Whether the cow's own udder should be hidden: it would cover the rigged one. */
    public get hidesCowUdder() { return this.rigged }

    /** Positions that depend on the layout values (called at start and from the GUI). */
    public layout(studioBackground: boolean) {
        this.studioBackground = studioBackground
        const L = this.layoutParams, scale = L.rigScale, r = this.riggedUdder, { udder, udderRigged } = this.pieces
        this.rig.position.set(L.rigX, L.rigY, 0)
        this.rig.scale.setScalar(scale)
        this.bucketGroup.position.set(L.rigX, 0, 0)
        this.bucketGroup.scale.setScalar(scale)
        udderRigged.object.scale.setScalar(r.scale)
        // Turned, then moved so the milked teat hangs at the rig's centre, where the ring runs.
        const up = new THREE.Vector3(0, 1, 0), turn = THREE.MathUtils.degToRad(-r.turn)
        const pivot = this.milked.pivot.clone().applyAxisAngle(up, turn).multiplyScalar(r.scale)
        udderRigged.object.rotation.y = turn
        udderRigged.object.position.set(-pivot.x, this.riggedBase(), -pivot.z)
        // From the dome's top to the milked teat's tip.
        const top = this.rigged ? this.riggedBase() + udderRigged.size.y * r.scale : 0
        this.udderCenter.set(this.rigged ? -pivot.x : 0, (top + this.params.ringBottom - 0.06) / 2, this.rigged ? -pivot.z : 0).multiplyScalar(scale).add(this.rig.position)
        this.teatMiddle.set(this.rig.position.x, this.rig.position.y + this.ringRigY(0.5) * scale, this.rig.position.z)
        this.bucketGroup.visible = this.bucketShown
        this.ringGroup.visible = this.params.showRing
        this.teatGroup.visible = !this.rigged
        udder.object.visible = !this.rigged
        udderRigged.object.visible = this.rigged
    }

    /** What the camera frames. */
    public get focus(): CameraFocus {
        return { udder: this.udderCenter, teat: this.teatMiddle }
    }

    /** Screen y (px) of the top and bottom of the hand's run, as the camera last framed them. */
    public tubeScreenRange(): [number, number] {
        return [this.onTeat(0).y, this.onTeat(1).y]
    }

    /** Screen position (px) of the current target zone's edge, for its label: on the left, as the arm is on the right. */
    public zoneScreen(S: State): Point {
        const p = this.onTeat(zoneAim(S.zone))
        return { x: p.x - this.iconAt.radius, y: p.y }
    }

    /** Screen position (px) of a teat height, on the side of the zone icon: where scored points appear. */
    public pointScreen(at: number): Point {
        const p = this.onTeat(at)
        return { x: p.x + this.iconAt.radius, y: p.y }
    }

    /** Screen point (px) on the teat's axis at a position of the run (0 top, 1 tip). */
    private onTeat(pos: number): Point {
        return this.camera.toScreen(this.toWorld(0, this.pointRigY(pos), 0))
    }

    /** The udder's reactions to the game's events; `bounce` scales its kick on a hit (the rewards). */
    public react(events: GameEvent[], bounce = 1) {
        for (const e of events) {
            if (e.type === 'zoneMiss' || e.type === 'zoneDirty') this.icons.fail()
            if (e.type === 'zoneHit') this.udder.kick((e.perfect ? this.udder.perfectKick : this.udder.hitKick) * bounce)
            else if (e.type === 'stressUp') this.udder.kick(this.udder.stressKick)
        }
    }

    public update(S: State, dt: number) {
        // Udder jelly; the first udder's teat follows its bottom.
        const udder = this.udder, p = this.params
        this.grain.tick() // grain size in world units, whatever the arm and udder scales
        udder.update(dt, S.flow)
        this.udderPivot.scale.set(udder.scaleXZ, udder.scaleY, udder.scaleXZ)
        this.udderPivot.rotation.z = udder.tilt
        const tipY = this.tipRigY
        this.teatGroup.position.y = tipY + (1 - udder.scaleY) * 0.36 * 0.7
        this.teatGroup.rotation.z = udder.tilt * 0.4

        // Ring and hand.
        const press = S.press
        this.ringY = this.pointRigY(S.pos)
        this.handY = this.ringRigY(S.pos)
        // On the rigged udder the ring follows the swaying teat; the target zones never move.
        const tilt = this.rigged ? udder.tilt : 0, ringScale = this.rigged ? this.riggedUdder.ringScale : 1
        this.ringGroup.position.set(-Math.sin(tilt) * this.ringY, this.ringY, 0)
        this.ringGroup.rotation.z = tilt
        this.ringGroup.scale.set(1 - p.ringShrink * press, p.ringHeight, 1 - p.ringShrink * press).multiplyScalar(ringScale)
        for (const material of this.ringMaterials) material.color.setRGB(1, 1 - 0.7 * press, 1 - 0.75 * press)

        // The arm's frame stays at the middle of the run; the hand travels from there.
        const group = this.hand.group
        group.position.set(0, this.ringRigY(0.5), 0)
        group.rotation.y = THREE.MathUtils.degToRad(p.handTurn)
        group.scale.setScalar(p.handScale)
        this.travel.set(-Math.sin(tilt) * this.handY, this.handY, 0).sub(group.position).divideScalar(p.handScale).applyQuaternion(this.quaternion.copy(group.quaternion).invert())
        this.hand.update(this.travel, this.teatRadius() / p.handScale, press)

        if (this.rigged) this.shapeMilkedTeat(press)
        else {
            this.pinchTeat(press)
            this.tip.set(0, this.teatGroup.position.y, 0)
        }
        this.updateZone(S)
        this.updateAimPreview(S)

        // Milk in the bucket.
        const fill = bucketFill(S.milk), b = this.bucketInner
        this.milk.visible = fill > 0.001
        this.milk.scale.y = Math.max(0.001, fill * (b.top - b.bottom))
        this.milk.position.y = b.bottom
        const groundRig = -this.layoutParams.rigY / this.layoutParams.rigScale
        // Without a bucket the milk falls out of the picture.
        const surface = this.bucketShown ? groundRig + b.bottom + fill * (b.top - b.bottom) : groundRig - 2
        this.updateStream(S, dt, surface)
    }

    /** The ring's half height as a share of the run: the tolerance it adds round every point (State.grace). */
    public ringGrace() {
        const p = this.params, scale = this.rigged ? this.riggedUdder.ringScale : 1
        if (!p.ringIsTolerance) return 0
        return this.pieces.ring.size.y * scale * p.ringHeight / 2 / (p.ringTop - p.ringBottom)
    }

    /** Radius of the milked teat where the hand is, before the squeeze, in the rig. */
    private teatRadius() {
        const r = this.riggedUdder
        if (!this.rigged) return 0.055 // PR_Teat_A, about the same all along
        const top = this.riggedBase() + this.milked.pivot.y * r.scale, bottom = this.tipRigY
        return this.milked.radiusAt((top - this.handY / this.udder.scaleY) / r.scale, (top - bottom) / r.scale - this.milked.length, r.teatWidth, r.teatEven) * r.scale * this.udder.scaleXZ
    }

    private shapeMilkedTeat(press: number) {
        const r = this.riggedUdder, p = this.params, squash = this.udder.scaleY, sigma = p.pinchLength * (p.ringTop - p.ringBottom)
        const top = this.riggedBase() + this.milked.pivot.y * r.scale, bottom = this.tipRigY
        // The whole udder squashes about the belly, so the ring's height is undone by that squash.
        this.milked.shape((top - bottom) / r.scale - this.milked.length, r.teatWidth, r.teatEven, (top - this.handY / squash) / r.scale, p.pinch * press, sigma / r.scale)
        const y = bottom * squash
        this.tip.set(-Math.sin(this.udder.tilt) * y, Math.cos(this.udder.tilt) * y, 0)
    }

    private pinchTeat(press: number) {
        const geometry = this.teatMesh.geometry, position = geometry.attributes.position, p = this.params
        const sigma = p.pinchLength * (p.ringTop - p.ringBottom) * -1
        const groupY = this.teatGroup.position.y
        for (let i = 0; i < position.count; i++) {
            const x = this.teatBase[i * 3], y = this.teatBase[i * 3 + 1], z = this.teatBase[i * 3 + 2]
            const d = (groupY + y - this.handY) / sigma
            const k = 1 - p.pinch * press * Math.exp(-d * d)
            position.setXYZ(i, x * k, y, z * k)
        }
        position.needsUpdate = true
        geometry.computeVertexNormals()
    }

    /** Ring radius (px) of an icon whose zone spans `half` either side of `pos`: the zone's height on screen. */
    private iconRadius(pos: number, half: number) {
        return Math.abs(this.onTeat(pos + half).y - this.onTeat(pos - half).y) / 2 * this.icons.size
    }

    private updateZone(S: State) {
        const Z = S.zone, show = S.phase === 'play' || S.phase === 'intro' || S.phase === 'tutorial'
        if (!show) {
            this.icons.hide()
            return
        }
        const frac = S.phase === 'play' ? Math.max(0, Z.left / Z.duration) : 1
        const at = this.onTeat(Z.center), radius = this.iconRadius(Z.center, Z.half)
        this.iconAt = { ...at, radius }
        const linked = Z.type !== 'click'
        this.icons.update(
            {
                kind: Z.type, at, radius, to: linked ? this.onTeat(Z.end) : undefined, stage: Z.stage,
                // No time limit after the first point: the dot stops growing (Émilien).
                fill: Z.stage === 1 ? 0 : 1 - frac, inside: near(S, zoneAim(Z), Z.half),
                first: Z.first, second: Z.second, held: Z.held / holdTimeOf(Z),
            },
            // The next zone would read as a third point next to a slide or a double.
            linked ? null : { at: this.onTeat(Z.next.center), radius: this.iconRadius(Z.next.center, Z.half) },
        )
    }

    private updateAimPreview(S: State) {
        const a = this.aimPreview, Z = S.zone
        this.toleranceBox.visible = this.aimPlate.visible = a.show
        if (!a.show) return
        const aim = zoneAim(Z), half = Z.half + S.grace, top = this.pointRigY(aim - half), bottom = this.pointRigY(aim + half)
        const inside = near(S, aim, Z.half)
        this.toleranceBox.position.set(0, (top + bottom) / 2, 0)
        this.toleranceBox.scale.set(a.width, Math.abs(top - bottom), a.width)
        this.toleranceBox.material.color.set(inside ? '#2ecc71' : '#ff4d4d')
        this.toleranceBox.material.opacity = a.opacity
        this.aimPlate.position.set(0, this.pointRigY(S.pos), 0)
        this.aimPlate.scale.set(a.width * 1.4, 1, a.width * 1.4)
        this.aimPlate.material.opacity = Math.min(1, a.opacity * 3)
    }

    /** A burst of `count` milk drops thrown from the teat's tip, `speed` times as fast as the jet's, `size` times as big (the rewards). */
    public burst(count: number, speed: number, size = 1) {
        this.drops.burst(this.tip, count, speed, size)
    }

    private updateStream(S: State, dt: number, surface: number) {
        const shown = this.params.flowShown
        this.streamAlpha += ((S.flow > shown ? 1 : 0) - this.streamAlpha) * Math.min(1, dt * 24)
        const tip = this.tip.y, tipX = this.tip.x
        this.stream.visible = this.streamAlpha > 0.05
        if (this.stream.visible) {
            const length = Math.max(0.01, tip - surface)
            this.stream.scale.set(1, length, 1)
            this.stream.position.set(tipX, tip - length / 2, 0)
            this.stream.material.opacity = this.streamAlpha
        }
        if (S.flow > shown) this.drops.jet(this.tip)
        try {
            this.drops.update(dt, surface)
        } catch (error) {
            // A GPU without compute support: back to the CPU drops, same look.
            if (!this.dropParams.gpu) throw error
            console.warn('[milk drops] GPU compute failed, using the CPU drops', error)
            this.dropParams.gpu = false
            this.buildDrops()
        }
    }

    /** `relayout` runs the world's layout (the studio background decides the bucket and the cow's udder). */
    public addGui(parent: GUI, relayout: () => void) {
        const p = this.params, L = this.layoutParams, r = this.riggedUdder, u = this.udder
        const folder = parent.addFolder('milking')
        folder.add(L, 'rigScale', 0.3, 1.5, 0.01).onChange(relayout)
        folder.add(L, 'rigX', -2, 2, 0.01).name('udder x').onChange(relayout)
        folder.add(L, 'rigY', 0.4, 2, 0.01).name('udder y').onChange(relayout)
        folder.add(L, 'studioBucket').name('bucket on pink background').onChange(relayout)
        folder.add(p, 'ringTop', -0.7, 0, 0.005)
        folder.add(p, 'ringBottom', -1, -0.4, 0.005)
        folder.add(p, 'pinch', 0, 0.8, 0.01)
        folder.add(p, 'pinchLength', 0.03, 0.4, 0.005)
        folder.add(p, 'ringShrink', 0, 0.4, 0.01)
        folder.add(p, 'flowShown', 0, 1, 0.01).name('milk shows from flow')
        const drops = folder.addFolder('milk drops'), d = this.dropParams, rebuild = () => this.buildDrops()
        drops.add(d, 'gpu').name('on the GPU (compute)').onChange(rebuild)
        drops.add(d, 'cpuPool', 20, 2000, 10).name('CPU pool').onFinishChange(rebuild)
        drops.add(d, 'gpuPool', 256, 65536, 256).name('GPU pool').onFinishChange(rebuild)
        this.icons.addGui(folder)

        const udder = parent.addFolder('udder')
        udder.add(L, 'udderModel', ['PR_Udder_A', 'PR_Udder_B']).name('udder model').onChange(relayout)
        udder.add(r, 'scale', 0.1, 1, 0.005).name('rigged scale').onChange(relayout)
        udder.add(r, 'turn', -180, 180, 1).name('udder turn °').onChange(relayout)
        udder.add(r, 'lift', -0.3, 0.3, 0.005).name('rigged lift').onChange(relayout)
        udder.add(r, 'teatWidth', 0.4, 1.5, 0.01).name('milked teat width')
        udder.add(r, 'teatEven', 0, 1, 0.01).name('milked teat evenness')
        udder.add(r, 'ringScale', 0.5, 2, 0.01).name('ring size')
        udder.add(p, 'ringHeight', 0.1, 5, 0.01).name('ring height')
        udder.add(p, 'ringIsTolerance').name('ring height = tolerance (hidden)')
        const bounce = udder.addFolder('bounce')
        const ranges = { stiffness: [20, 400], damping: [0.5, 30], squash: [0, 0.6], sway: [0, 0.4], hitKick: [0, 12], perfectKick: [0, 12], stressKick: [0, 18], flowDrive: [0, 40], flowFreq: [5, 60] } as const
        for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) bounce.add(u, key, ranges[key][0], ranges[key][1], 0.01)

        const hand = parent.addFolder('first-person hand'), h = this.hand
        hand.add(h.grip, 'released', 0, 1.3, 0.01).name('grip, released')
        hand.add(h.grip, 'pressed', 0, 1.3, 0.01).name('grip, pressed')
        hand.add(h.grip, 'palmIn', 0, 0.05, 0.001).name('palm follows the squeeze')
        hand.add(p, 'handScale', 0.5, 2, 0.01).name('arm size')
        hand.add(p, 'handTurn', -90, 90, 1).name('turn round the teat °')
        hand.add(p, 'pointLift', -0.1, 0.15, 0.001).name('click point above the hand').onChange(relayout)
        const preview = hand.addFolder('aim preview (tolerance box + aimed point)')
        preview.add(this.aimPreview, 'show')
        preview.add(this.aimPreview, 'width', 0.05, 1, 0.01)
        preview.add(this.aimPreview, 'opacity', 0.05, 1, 0.01)
        hand.add(h, 'shoulderFollow', 0, 1, 0.01).name('shoulder follows the hand')
        hand.add(h.fade, 'opacity', 0, 1, 0.01).name('elbow and shoulder opacity')
        hand.add(h.fade, 'from', 0, 2, 0.01).name('fade starts (1 = elbow)')
        hand.add(h.fade, 'to', 0, 2, 0.01).name('fade ends (1 = elbow)')
        hand.add(p, 'showRing').name('show the milking ring').onChange(relayout)

        this.grain.addGui(parent)
        return folder
    }
}
