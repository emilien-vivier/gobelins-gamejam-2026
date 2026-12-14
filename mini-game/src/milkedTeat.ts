import * as THREE from 'three/webgpu'

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

/**
 * One teat of the rigged udder, used as the teat the player milks. It is reshaped in the bind
 * pose (before skinning), so the bone stays free for the bounce: longer, thinner, and pinched
 * under the ring. Every change is weighted by the bone's own skin weight, so it fades into the udder.
 * Lengths are in the model's units.
 */
export default class MilkedTeat {
    readonly bone: THREE.Bone
    /** The bone's head in the model: where the teat meets the udder. */
    readonly pivot = new THREE.Vector3()
    /** Distance from the pivot to the tip, before any lengthening. */
    readonly length: number

    private geometry: THREE.BufferGeometry
    private axis = new THREE.Vector3()
    private points: { i: number; w: number; h: number; base: THREE.Vector3; side: THREE.Vector3; normal: THREE.Vector3 }[] = []
    private tipLength: number
    private taper = { at0: 0, slope: 0, mean: 0 } // radius of the modelled shaft: at0 + slope * h
    private p = new THREE.Vector3()
    private n = new THREE.Vector3()

    constructor(mesh: THREE.SkinnedMesh, boneName: string) {
        const joint = mesh.skeleton.bones.findIndex((b) => b.name === boneName)
        if (joint < 0) throw new Error(`[MilkedTeat] no bone named ${boneName}`)
        this.bone = mesh.skeleton.bones[joint]
        this.geometry = mesh.geometry
        // The bone points along its own Y (Blender convention).
        const bind = mesh.skeleton.boneInverses[joint].clone().invert()
        this.pivot.setFromMatrixPosition(bind)
        this.axis.setFromMatrixColumn(bind, 1).normalize()

        const { position, normal, skinIndex, skinWeight } = this.geometry.attributes
        for (let i = 0; i < position.count; i++) {
            let w = 0
            for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === joint) w += skinWeight.getComponent(i, k)
            if (w <= 0) continue
            const base = new THREE.Vector3().fromBufferAttribute(position, i)
            const h = base.clone().sub(this.pivot).dot(this.axis)
            const side = base.clone().sub(this.pivot).addScaledVector(this.axis, -h)
            this.points.push({ i, w, h, base, side, normal: new THREE.Vector3().fromBufferAttribute(normal, i) })
        }
        this.length = Math.max(...this.points.map((q) => q.h))
        const shaft = this.points.filter((q) => q.w > 0.98 && q.h < this.length * 0.8).map((q) => ({ h: q.h, r: q.side.length() }))
        const mean = (f: (q: { h: number; r: number }) => number) => shaft.reduce((sum, q) => sum + f(q), 0) / shaft.length
        const h0 = mean((q) => q.h), r0 = mean((q) => q.r)
        const slope = mean((q) => (q.h - h0) * (q.r - r0)) / mean((q) => (q.h - h0) ** 2)
        this.taper = { at0: r0 - slope * h0, slope, mean: r0 }
        this.tipLength = Math.max(...this.points.filter((q) => q.h > this.length * 0.8).map((q) => q.side.length()))
    }

    /** Radius of the shaft at a distance from the pivot, along the lengthened teat, without the pinch. */
    radiusAt(at: number, extra: number, width: number, even: number) {
        const h = at / (1 + extra / (this.length - this.tipLength))
        return (this.taper.at0 + this.taper.slope * h) * this.evenness(h, even) * width
    }

    private evenness(h: number, even: number) {
        return 1 + even * (this.taper.mean / (this.taper.at0 + this.taper.slope * h) - 1)
    }

    /**
     * @param extra added length; the rounded tip keeps its shape and only the shaft stretches
     * @param width thickness, 1 = as modelled
     * @param even 0 = tapered as modelled, 1 = the same radius all along, so the hand fits everywhere
     * @param ringAt distance of the ring from the pivot, along the lengthened teat
     * @param pinch how much the teat narrows there (0..1), over `pinchLength`
     */
    shape(extra: number, width: number, even: number, ringAt: number, pinch: number, pinchLength: number) {
        const { position, normal } = this.geometry.attributes, shaft = this.length - this.tipLength
        for (const q of this.points) {
            const h = q.h + extra * clamp01(q.h / shaft)
            const d = (h - ringAt) / pinchLength, bump = pinch * Math.exp(-d * d)
            const full = width * this.evenness(q.h, even), k = full * (1 - bump)
            this.p.copy(this.pivot).addScaledVector(this.axis, h).addScaledVector(q.side, k)
            this.p.lerpVectors(q.base, this.p, q.w)
            position.setXYZ(q.i, this.p.x, this.p.y, this.p.z)

            // The modelled normal, carried through the same reshaping (inverse transpose of its
            // Jacobian). Normals rebuilt from the triangles every frame showed ripples.
            const stretch = q.h > 0 && q.h < shaft ? 1 + extra / shaft : 1
            const kSlope = full * bump * 2 * d / pinchLength * stretch
            const along = q.normal.dot(this.axis)
            this.n.copy(q.normal).addScaledVector(this.axis, -along)
            const outwards = this.n.dot(q.side)
            this.n.multiplyScalar(stretch).addScaledVector(this.axis, k * along - kSlope * outwards).normalize()
            this.n.lerpVectors(q.normal, this.n, q.w).normalize()
            normal.setXYZ(q.i, this.n.x, this.n.y, this.n.z)
        }
        position.needsUpdate = true
        normal.needsUpdate = true
    }
}
