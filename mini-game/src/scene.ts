import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type GUI from 'lil-gui'
import { UdderBounce } from './udder'
import type { GameEvent, State } from './logic'

const MODELS = ['belly', 'udder', 'teat', 'ring', 'bucket', 'leg', 'hand'] as const
type ModelName = (typeof MODELS)[number]

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/**
 * The 3D side: loads the plain Blender exports (no compression), places them, and animates them
 * from the game state. Visual values are named properties here and tweakable in the debug GUI (C7).
 */
export class Scene {
    readonly renderer: THREE.WebGLRenderer
    readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
    readonly udder = new UdderBounce()

    // layout, in world units
    tubeTop = 1.25 // ring y at position 0 (under the udder)
    tubeBottom = -0.05 // ring y at position 1 (the tip)
    pinch = 0.4 // how much the teat narrows under the ring when pressed
    pinchLength = 0.1 // length of the pinch, as a share of the teat run
    ringShrink = 0.15
    handSqueeze = 0.09 // how far the fingers close in when pressed
    shakeAmount = 0.12 // screen shake on the world
    camY = 1.6
    camZ = 10
    lookY = 0.7
    zoneWidth = 1.1
    zoneDepth = 0.8
    leg = { restX: 2.7, hipY: 2.3, warn: 0.55, kick: -1.05 }
    milkTopY = -0.62 // bucket brim
    milkBottomY = -1.54

    private world = new THREE.Group()
    private m = {} as Record<ModelName, THREE.Object3D>
    private teatGroup = new THREE.Group()
    private teatMesh!: THREE.Mesh
    private teatBase!: Float32Array
    private udderObj!: THREE.Object3D
    private ringGroup = new THREE.Group()
    private ringMat!: THREE.MeshStandardMaterial
    private handGroup = new THREE.Group()
    private fingers?: THREE.Object3D
    private thumb?: THREE.Object3D
    private palm?: THREE.Object3D
    private legPivot = new THREE.Group()
    private milkFrustum!: THREE.Mesh
    private milkDisc!: THREE.Mesh
    private clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)
    private stream!: THREE.Mesh
    private drops: { mesh: THREE.Mesh; vx: number; vy: number; live: boolean }[] = []
    private zoneBox!: THREE.Mesh
    private zoneFill!: THREE.Mesh
    private zoneEdges!: THREE.LineSegments
    private nextEdges!: THREE.LineSegments
    private zoneProbe = new THREE.Vector3()
    private ringY = 0
    private streamA = 0
    private kickAnim = 0 // 0 rest, 1 hoof raised, -1 hoof landed; eased

    constructor(canvas: HTMLCanvasElement) {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
        this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
        this.renderer.localClippingEnabled = true
        this.scene.background = new THREE.Color('#f4efe6')
        this.scene.add(this.world)
        this.scene.add(new THREE.HemisphereLight('#ffffff', '#e6dccb', 1.6))
        const sun = new THREE.DirectionalLight('#ffffff', 2.2)
        sun.position.set(3, 6, 8)
        this.scene.add(sun)
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 12), new THREE.MeshStandardMaterial({ color: '#e6dccb', roughness: 1 }))
        floor.rotation.x = -Math.PI / 2
        floor.position.set(0, -1.62, 2)
        this.world.add(floor)
        this.resize()
    }
    readonly scene = new THREE.Scene()

    async load() {
        const loader = new GLTFLoader()
        await Promise.all(MODELS.map(async (n) => {
            const g = await loader.loadAsync(`./models/${n}.glb`)
            this.m[n] = g.scene
        }))
        const w = this.world

        // belly and udder
        this.m.belly.position.y = 3.1
        w.add(this.m.belly)
        this.udderObj = this.m.udder
        this.udderObj.position.y = 1.9
        w.add(this.udderObj)

        // teat: many rings, pinched by the ring every frame
        this.teatGroup.position.y = 1.4
        this.teatGroup.add(this.m.teat)
        w.add(this.teatGroup)
        this.m.teat.traverse((o) => { if ((o as THREE.Mesh).isMesh) this.teatMesh = o as THREE.Mesh })
        this.teatBase = Float32Array.from(this.teatMesh.geometry.attributes.position.array as ArrayLike<number>)

        // ring (own material so its colour can follow the pressure)
        this.m.ring.traverse((o) => {
            const me = o as THREE.Mesh
            if (me.isMesh) { this.ringMat = (me.material as THREE.MeshStandardMaterial).clone(); me.material = this.ringMat }
        })
        this.ringGroup.add(this.m.ring)
        w.add(this.ringGroup)

        // the farmer's hand holds the ring
        this.handGroup.add(this.m.hand)
        this.m.hand.traverse((o) => {
            if (o.name === 'Fingers') this.fingers = o
            else if (o.name === 'Thumb') this.thumb = o
            else if (o.name === 'Palm') this.palm = o
        })
        w.add(this.handGroup)

        // bucket (see-through) and the milk in it
        this.m.bucket.position.y = -1.6
        this.m.bucket.traverse((o) => {
            const me = o as THREE.Mesh
            if (me.isMesh) {
                const mat = (me.material as THREE.MeshStandardMaterial).clone()
                mat.transparent = true
                mat.opacity = 0.4
                mat.depthWrite = false
                mat.side = THREE.DoubleSide
                me.material = mat
                me.renderOrder = 3
            }
        })
        w.add(this.m.bucket)
        const milkMat = new THREE.MeshStandardMaterial({ color: '#fffdf7', roughness: 0.3, side: THREE.DoubleSide, clippingPlanes: [this.clip] })
        const hIn = this.milkTopY - this.milkBottomY
        this.milkFrustum = new THREE.Mesh(new THREE.CylinderGeometry(0.6 + 0.2 * (hIn + 0.06) - 0.06, 0.54, hIn, 40, 1, true), milkMat)
        this.milkFrustum.position.y = (this.milkTopY + this.milkBottomY) / 2
        this.milkDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshStandardMaterial({ color: '#ece6d6', roughness: 0.3 }))
        this.milkDisc.rotation.x = -Math.PI / 2
        w.add(this.milkFrustum, this.milkDisc)
        // "full" line
        const full = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.012, 6, 48), new THREE.MeshBasicMaterial({ color: '#ff5a4f' }))
        full.rotation.x = Math.PI / 2
        full.position.y = this.milkTopY
        w.add(full)

        // milk jet and drops
        this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), new THREE.MeshBasicMaterial({ color: '#fffdf7', transparent: true }))
        w.add(this.stream)
        const dropGeo = new THREE.SphereGeometry(0.035, 8, 6), dropMat = new THREE.MeshBasicMaterial({ color: '#fffdf7' })
        for (let i = 0; i < 120; i++) {
            const mesh = new THREE.Mesh(dropGeo, dropMat)
            mesh.visible = false
            w.add(mesh)
            this.drops.push({ mesh, vx: 0, vy: 0, live: false })
        }

        // hoof
        this.legPivot.position.set(this.leg.restX, this.leg.hipY, 0.2)
        this.legPivot.add(this.m.leg)
        w.add(this.legPivot)

        // target box: translucent volume around the teat, filling up with time
        const box = new THREE.BoxGeometry(1, 1, 1)
        this.zoneBox = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: '#ffc83d', transparent: true, opacity: 0.22, depthWrite: false }))
        this.zoneFill = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: '#ffc83d', transparent: true, opacity: 0.55, depthWrite: false }))
        this.zoneEdges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: '#2b2a33' }))
        this.nextEdges = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: '#2b2a33', transparent: true, opacity: 0.3 }))
        for (const o of [this.zoneBox, this.zoneFill, this.zoneEdges, this.nextEdges]) o.renderOrder = 4
        w.add(this.zoneBox, this.zoneFill, this.zoneEdges, this.nextEdges)
        this.resize()
    }

    resize() {
        const w = innerWidth, h = innerHeight
        this.renderer.setSize(w, h, false)
        this.camera.aspect = w / h
        // keep the whole teat and bucket in view on narrow screens
        this.camera.fov = w / h < 1.2 ? 52 : 40
        this.camera.updateProjectionMatrix()
    }

    private ringWorldY(pos: number) { return this.tubeTop + pos * (this.tubeBottom - this.tubeTop) }

    /** Screen y (px) of the top and the tip of the teat: the mouse height maps onto it. */
    tubeScreenRange(): [number, number] {
        this.camera.position.set(0, this.camY, this.camZ)
        this.camera.lookAt(0, this.lookY, 0)
        this.camera.updateMatrixWorld()
        const y = (wy: number) => (1 - (this.zoneProbe.set(0, wy, 0.2).project(this.camera).y * 0.5 + 0.5)) * innerHeight
        return [y(this.tubeTop), y(this.tubeBottom)]
    }

    /** Screen position (px) of the current target box, for its label. */
    zoneScreen(S: State): { x: number; y: number } {
        this.zoneProbe.set(this.zoneWidth / 2, this.ringWorldY(S.zone.center), 0.2).project(this.camera)
        return { x: (this.zoneProbe.x * 0.5 + 0.5) * innerWidth, y: (1 - (this.zoneProbe.y * 0.5 + 0.5)) * innerHeight }
    }

    update(S: State, dt: number, events: GameEvent[]) {
        for (const e of events) {
            if (e.type === 'zoneHit') this.udder.kick(e.perfect ? this.udder.perfectKick : this.udder.hitKick)
            else if (e.type === 'kickHit' || e.type === 'tantrum') this.udder.kick(this.udder.hoofKick)
            else if (e.type === 'kickLand') this.udder.kick(this.udder.hitKick)
        }

        // camera + shake
        this.camera.position.set(0, this.camY, this.camZ)
        this.camera.lookAt(0, this.lookY, 0)
        this.world.position.set((Math.random() - 0.5) * this.shakeAmount * S.shake, (Math.random() - 0.5) * this.shakeAmount * 0.6 * S.shake, 0)

        // udder jelly; the teat top follows the udder bottom
        this.udder.update(dt, S.flow)
        this.udderObj.scale.set(this.udder.scaleXZ, this.udder.scaleY, this.udder.scaleXZ)
        this.udderObj.rotation.z = this.udder.tilt
        this.teatGroup.position.y = 1.4 + -0.95 * (this.udder.scaleY - 1) * 0.7
        this.teatGroup.rotation.z = this.udder.tilt * 0.5
        this.m.belly.position.x = (S.agit > 0.6 ? Math.sin(performance.now() / 40) * 0.05 * (S.agit - 0.6) : 0)

        // ring, hand
        const q = S.press
        this.ringY = this.ringWorldY(S.pos)
        this.ringGroup.position.y = this.ringY
        this.ringGroup.scale.set(1 - this.ringShrink * q, 1, 1 - this.ringShrink * q)
        this.ringMat.color.setRGB(1, 1 - 0.65 * q, 1 - 0.7 * q)
        this.handGroup.position.y = this.ringY
        if (this.fingers) this.fingers.position.z = -this.handSqueeze * q
        if (this.thumb) this.thumb.position.z = -this.handSqueeze * q
        if (this.palm) this.palm.position.x = -this.handSqueeze * 0.5 * q

        this.pinchTeat(q)

        // hoof: raised during the warning, lands hard, then falls back
        const target = S.kick === 1 ? 1 : S.kick === 2 ? -1 : 0
        this.kickAnim += (target - this.kickAnim) * Math.min(1, dt * (S.kick === 2 ? 30 : 10))
        const a = this.kickAnim >= 0 ? this.kickAnim * this.leg.warn : -this.kickAnim * this.leg.kick
        this.legPivot.rotation.z = a
        this.legPivot.position.x = this.leg.restX

        // zone
        this.updateZone(S)

        // milk
        const fill = clamp01(S.milk / S.target)
        const level = this.milkBottomY + (this.milkTopY - this.milkBottomY) * fill
        this.clip.constant = level
        this.milkFrustum.visible = fill > 0.001
        this.milkDisc.visible = fill > 0.001
        this.milkDisc.position.y = level
        this.milkDisc.scale.setScalar(0.54 + 0.2 * (level - this.milkBottomY) / (this.milkTopY - this.milkBottomY) - 0.0)
        this.updateStream(S, dt, level)

        this.renderer.render(this.scene, this.camera)
    }

    private pinchTeat(q: number) {
        const geo = this.teatMesh.geometry, pos = geo.attributes.position
        const sigma = this.pinchLength * (this.tubeTop - this.tubeBottom)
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
        const Z = S.zone, show = S.phase === 'play' || S.phase === 'intro'
        for (const o of [this.zoneBox, this.zoneFill, this.zoneEdges, this.nextEdges]) o.visible = show
        if (!show) return
        const run = this.tubeTop - this.tubeBottom, h = 2 * Z.half * run
        const frac = S.phase === 'play' ? Math.max(0, Z.left / Z.duration) : 1, el = 1 - frac
        const urgent = frac < 0.3
        const col = urgent ? '#ff5a4f' : Z.dir === 1 ? '#ffc83d' : '#2b9a5b'
        const cy = this.ringWorldY(Z.center)
        this.zoneBox.position.set(0, cy, 0.1)
        this.zoneBox.scale.set(this.zoneWidth, h, this.zoneDepth)
        const fh = Math.max(0.001, h * el)
        this.zoneFill.position.set(0, cy - h / 2 + fh / 2, 0.1)
        this.zoneFill.scale.set(this.zoneWidth * 0.98, fh, this.zoneDepth * 0.98)
        ;(this.zoneBox.material as THREE.MeshBasicMaterial).color.set(col)
        ;(this.zoneFill.material as THREE.MeshBasicMaterial).color.set(col)
        this.zoneEdges.position.copy(this.zoneBox.position)
        this.zoneEdges.scale.copy(this.zoneBox.scale)
        ;(this.zoneEdges.material as THREE.LineBasicMaterial).color.set(Z.dirty ? '#ff5a4f' : Z.hold > 0 ? '#2b9a5b' : '#2b2a33')
        this.nextEdges.position.set(0, this.ringWorldY(Z.next), 0.1)
        this.nextEdges.scale.set(this.zoneWidth, h, this.zoneDepth)
    }

    private updateStream(S: State, dt: number, level: number) {
        this.streamA += ((S.flow > 0.15 ? 1 : 0) - this.streamA) * Math.min(1, dt * 20)
        const tipY = this.teatGroup.position.y - 1.6
        this.stream.visible = this.streamA > 0.05
        if (this.stream.visible) {
            const len = Math.max(0.01, tipY - level)
            this.stream.scale.set(1, len, 1)
            this.stream.position.set(0, tipY - len / 2, 0)
            ;(this.stream.material as THREE.MeshBasicMaterial).opacity = this.streamA
        }
        if (S.flow > 0.15) {
            for (let n = 0; n < 2; n++) {
                const d = this.drops.find((x) => !x.live)
                if (!d) break
                d.live = true
                d.mesh.visible = true
                d.mesh.position.set((Math.random() - 0.5) * 0.1, tipY, 0)
                d.vx = (Math.random() - 0.5) * 0.8
                d.vy = -(1 + Math.random() * 1.5)
            }
        }
        for (const d of this.drops) {
            if (!d.live) continue
            d.vy -= 9 * dt
            d.mesh.position.x += d.vx * dt
            d.mesh.position.y += d.vy * dt
            if (d.mesh.position.y < level) { d.live = false; d.mesh.visible = false }
        }
    }

    gui(parent: GUI) {
        const f = parent.addFolder('mini-game scene')
        f.add(this, 'tubeTop', 0.5, 2, 0.01)
        f.add(this, 'tubeBottom', -0.6, 0.6, 0.01)
        f.add(this, 'pinch', 0, 0.8, 0.01)
        f.add(this, 'pinchLength', 0.03, 0.3, 0.005)
        f.add(this, 'ringShrink', 0, 0.4, 0.01)
        f.add(this, 'shakeAmount', 0, 0.5, 0.01)
        f.add(this, 'zoneWidth', 0.5, 2, 0.01)
        f.add(this, 'zoneDepth', 0.3, 2, 0.01)
        const h = parent.addFolder('farmer hand')
        h.add(this, 'handSqueeze', 0, 0.2, 0.005)
        const c = parent.addFolder('camera')
        c.add(this, 'camY', -2, 6, 0.01)
        c.add(this, 'camZ', 4, 16, 0.01)
        c.add(this, 'lookY', -1, 3, 0.01)
        const l = parent.addFolder('hoof')
        l.add(this.leg, 'restX', 1, 4, 0.01)
        l.add(this.leg, 'hipY', 1, 4, 0.01)
        l.add(this.leg, 'warn', 0, 1.5, 0.01)
        l.add(this.leg, 'kick', -2, 0, 0.01)
        const u = parent.addFolder('udder bounce')
        for (const k of ['stiffness', 'damping', 'squash', 'sway', 'hitKick', 'perfectKick', 'hoofKick', 'flowDrive', 'flowFreq'] as const) {
            const ranges = { stiffness: [20, 400], damping: [0.5, 30], squash: [0, 0.6], sway: [0, 0.4], hitKick: [0, 10], perfectKick: [0, 10], hoofKick: [0, 15], flowDrive: [0, 40], flowFreq: [5, 60] }
            u.add(this.udder, k, ranges[k][0], ranges[k][1], 0.01)
        }
    }
}
