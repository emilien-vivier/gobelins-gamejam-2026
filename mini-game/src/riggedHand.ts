import * as THREE from 'three/webgpu'
import { attribute, float, mix, smoothstep, uniform } from 'three/tsl'

const { sanitizeNodeName } = THREE.PropertyBinding
const [UPPER, FORE, HAND] = ['DEF-upperarm.R', 'DEF-forearm.R', 'DEF-hand.R'].map(sanitizeNodeName)

// How exploration/hand/main_autour_du_pis_fps.blend places the arm round the teat (three.js axes):
// the rig's rotation, and the point of the milking pose that sits on the teat's axis.
const FRAMING = new THREE.Quaternion(-0.33538, -0.33538, 0.62251, 0.62251).normalize()
const TEAT_RADIUS = 0.0575 // of the teat it holds there
const PALM = new THREE.Vector3(0.837, 0, -0.548) // from the teat's axis to the palm, in the group's frame
const GRIP = new THREE.Vector3(-0.20996, 0.90142, 0.18073)

/**
 * The player's right arm in first person: Émilien's rigged CH_Hand_A, in its milking pose.
 * `group` sits on the teat; `update` slides the hand along it. The hand keeps its angle, the
 * elbow bends (two-bone IK) and the shoulder stays back, so the arm does not move as one block.
 * Lengths are in the model's units.
 */
export default class RiggedHand {
    readonly group = new THREE.Group()
    // Finger closing: 0 = CH_Hand_A@Open, 1 = CH_Hand_A@Milk, above = tighter. `palmIn`:
    // how far the palm follows the teat as it narrows under the squeeze.
    grip = { released: 1, pressed: 1.12, palmIn: 0.018 }
    shoulderFollow = 0.5 // share of the hand's travel that the shoulder follows
    fade = { opacity: 0.65, from: 0.6, to: 1.1 } // shares of the forearm, wrist to elbow (1 = elbow)

    private model = new THREE.Group()
    private bones = new Map<string, THREE.Bone>()
    private fingers: { bone: THREE.Bone; open: THREE.Quaternion; milk: THREE.Quaternion }[] = []
    private u = { opacity: uniform(1), from: uniform(0), to: uniform(1) }
    // The milking pose, in the group's frame: joints and bone directions the IK starts from.
    private rest = { shoulder: new THREE.Vector3(), elbow: new THREE.Vector3(), wrist: new THREE.Vector3(), upperQ: new THREE.Quaternion(), foreQ: new THREE.Quaternion(), handQ: new THREE.Quaternion() }
    private upper: number
    private fore: number
    private shoulder = new THREE.Vector3()
    private elbow = new THREE.Vector3()
    private wrist = new THREE.Vector3()
    private along = new THREE.Vector3()
    private a = new THREE.Vector3()
    private b = new THREE.Vector3()
    private upperQ = new THREE.Quaternion()
    private foreQ = new THREE.Quaternion()
    private q = new THREE.Quaternion()

    constructor(object: THREE.Object3D, clips: THREE.AnimationClip[]) {
        this.model.add(object)
        this.model.quaternion.copy(FRAMING)
        this.model.position.copy(GRIP).applyQuaternion(FRAMING).negate()
        this.group.add(this.model)

        const open = this.pose(clips, 'CH_Hand_A@Open'), milk = this.pose(clips, 'CH_Hand_A@Milk')
        object.traverse((o) => {
            if (o instanceof THREE.Bone) {
                this.bones.set(o.name, o)
                const m = milk.get(o.name)
                if (m) o.quaternion.copy(m)
                if (m && open.has(o.name) && /index|middle|pinky|thumb/.test(o.name)) this.fingers.push({ bone: o, open: open.get(o.name)!, milk: m })
            }
        })
        this.group.updateMatrixWorld(true) // not in the scene yet, so "world" is the group's frame
        const r = this.rest
        this.bone(UPPER).matrixWorld.decompose(r.shoulder, r.upperQ, this.a)
        this.bone(FORE).matrixWorld.decompose(r.elbow, r.foreQ, this.a)
        this.bone(HAND).matrixWorld.decompose(r.wrist, r.handQ, this.a)
        this.upper = r.shoulder.distanceTo(r.elbow)
        this.fore = r.elbow.distanceTo(r.wrist)

        this.addFade(object.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh)
    }

    private bone(name: string) {
        const bone = this.bones.get(name)
        if (!bone) throw new Error(`[RiggedHand] no bone named ${name}`)
        return bone
    }

    /** Bone rotations of a one-frame pose clip. */
    private pose(clips: THREE.AnimationClip[], name: string) {
        const clip = THREE.AnimationClip.findByName(clips, name), out = new Map<string, THREE.Quaternion>()
        if (!clip) throw new Error(`[RiggedHand] no pose named ${name}`)
        for (const t of clip.tracks) {
            if (t.name.endsWith('.quaternion')) out.set(t.name.slice(0, -'.quaternion'.length), new THREE.Quaternion().fromArray(t.values))
        }
        return out
    }

    /** See-through from the elbow to the shoulder, which pass in front of the picture. */
    private addFade(mesh: THREE.SkinnedMesh) {
        mesh.frustumCulled = false // the bones move the skin out of the bounds computed at rest
        mesh.renderOrder = 5 // after the target zones, so they show through it
        // The arm is modelled straight along Y: the distance to the wrist is read there, before skinning.
        const wrist = new THREE.Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(this.bone(HAND))].clone().invert()).y
        const { position } = mesh.geometry.attributes, reach = new Float32Array(position.count)
        for (let i = 0; i < position.count; i++) reach[i] = (wrist - position.getY(i)) / this.fore
        mesh.geometry.setAttribute('reach', new THREE.BufferAttribute(reach, 1))
        const m = mesh.material as THREE.MeshPhysicalNodeMaterial
        m.transparent = true
        m.opacityNode = mix(float(1), this.u.opacity, smoothstep(this.u.from, this.u.to, attribute<'float'>('reach', 'float')))
        // Drawn first in depth only, so the arm never shows through itself where it folds.
        const depth = new THREE.SkinnedMesh(mesh.geometry, new THREE.MeshBasicNodeMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 }))
        depth.bind(mesh.skeleton, mesh.bindMatrix)
        depth.frustumCulled = false
        depth.renderOrder = mesh.renderOrder - 0.5
        mesh.parent!.add(depth)
    }

    /**
     * `travel`: where the hand is on the teat, from the group's origin, in the group's frame. `radius`: the
     * teat's there, same units: the hand is resized to it, so it always touches as in Blender. `press`: 0..1.
     */
    update(travel: THREE.Vector3, radius: number, press: number) {
        this.u.opacity.value = this.fade.opacity
        this.u.from.value = this.fade.from
        this.u.to.value = this.fade.to
        const closed = THREE.MathUtils.lerp(this.grip.released, this.grip.pressed, press)
        for (const f of this.fingers) f.bone.quaternion.slerpQuaternions(f.open, f.milk, closed)

        const r = this.rest, { shoulder, elbow, wrist, along } = this
        const size = radius / TEAT_RADIUS
        this.bone(HAND).scale.setScalar(size)
        wrist.copy(r.wrist).multiplyScalar(size).add(travel).addScaledVector(PALM, -this.grip.palmIn * press)
        shoulder.copy(r.shoulder).addScaledVector(travel, this.shoulderFollow)
        along.subVectors(wrist, shoulder)
        const reach = Math.min(along.length(), (this.upper + this.fore) * 0.999)
        along.normalize()
        shoulder.copy(wrist).addScaledVector(along, -reach) // out of reach: the shoulder comes closer
        // The elbow stays on the side it has in the milking pose.
        const d = (reach * reach + this.upper * this.upper - this.fore * this.fore) / (2 * reach)
        this.a.subVectors(r.elbow, r.shoulder)
        this.a.addScaledVector(along, -this.a.dot(along)).normalize()
        elbow.copy(shoulder).addScaledVector(along, d).addScaledVector(this.a, Math.sqrt(Math.max(0, this.upper * this.upper - d * d)))

        this.turn(this.upperQ, r.upperQ, r.shoulder, r.elbow, shoulder, elbow)
        this.turn(this.foreQ, r.foreQ, r.elbow, r.wrist, elbow, wrist)
        const upper = this.bone(UPPER)
        // The upper arm hangs from the root bone, which never turns: the model's frame, shifted.
        upper.position.copy(shoulder).sub(this.model.position).applyQuaternion(this.q.copy(FRAMING).invert()).sub(upper.parent!.position)
        upper.quaternion.copy(this.q).multiply(this.upperQ)
        this.bone(FORE).quaternion.copy(this.q.copy(this.upperQ).invert()).multiply(this.foreQ)
        this.bone(HAND).quaternion.copy(this.q.copy(this.foreQ).invert()).multiply(r.handQ)
    }

    /** Rotation of a bone that went from (from0, to0) to (from, to), without twisting it. */
    private turn(out: THREE.Quaternion, rest: THREE.Quaternion, from0: THREE.Vector3, to0: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) {
        this.a.subVectors(to0, from0).normalize()
        this.b.subVectors(to, from).normalize()
        out.setFromUnitVectors(this.a, this.b).multiply(rest)
    }
}
