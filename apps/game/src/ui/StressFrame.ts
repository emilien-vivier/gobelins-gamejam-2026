import * as THREE from 'three/webgpu'
import { Fn, clamp, positionLocal, screenUV, tanh, uniform, vec4 } from 'three/tsl'
import type { Node } from 'three/webgpu'
import { JUICY } from './juicy'

const HALF_STROKE = 60 // px: half of the 120 px stroke centred on the window edge
const BASE_BLUR = 60 // px: base Gaussian stdDeviation

/** Smooth, fast erf(z) approximation (max error ~0.002) clamped so tanh never overflows. */
const erf = (z: Node<'vec2'>) => {
    const c = clamp(z, -4, 4)
    return tanh(c.mul(c.mul(c).mul(0.095).add(1.12837917)))
}

/**
 * The stress frame (originally Émilien's blurred SVG rect): a red border along the window's own
 * edges whose blur radius pulses with stress. Drawn as a clip-space quad in Three.js with the
 * exact separable Gaussian blur of the stroked rectangle evaluated analytically per pixel —
 * zero full-screen blur pass and zero DOM repaint, hidden completely when calm.
 */
export default class StressFrame {
    private mesh: THREE.Mesh
    private material: THREE.MeshBasicNodeMaterial
    private uSize = uniform(new THREE.Vector2(window.innerWidth, window.innerHeight))
    private uOpacity = uniform(0)
    private uInvScale = uniform(1 / (BASE_BLUR * Math.SQRT2))
    private t = 0

    constructor(scene: THREE.Scene) {
        const uSize = this.uSize
        const uOpacity = this.uOpacity
        const uInvScale = this.uInvScale

        const material = new THREE.MeshBasicNodeMaterial({
            color: 0xff0000,
            transparent: true,
            depthTest: false,
            depthWrite: false,
            fog: false,
            toneMapped: false,
            side: THREE.DoubleSide,
        })
        material.vertexNode = vec4(positionLocal.xy, 0, 1)
        material.opacityNode = Fn(() => {
            // Distance in CSS pixels from left/top (d0) and right/bottom (d1) edges.
            const p = screenUV.mul(uSize)
            const d1 = uSize.sub(p)
            // Separable 2D Gaussian blur of outer [-B, W+B]x[-B, H+B] minus inner [B, W-B]x[B, H-B].
            const outer = erf(p.add(HALF_STROKE).mul(uInvScale)).add(erf(d1.add(HALF_STROKE).mul(uInvScale))).mul(0.5)
            const inner = erf(p.sub(HALF_STROKE).mul(uInvScale)).add(erf(d1.sub(HALF_STROKE).mul(uInvScale))).mul(0.5).max(0)
            const blur = outer.x.mul(outer.y).sub(inner.x.mul(inner.y)).clamp(0, 1)
            return blur.mul(uOpacity)
        })()

        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
        mesh.name = 'stressFrame'
        mesh.frustumCulled = false
        mesh.renderOrder = 999
        mesh.visible = false
        scene.add(mesh)

        this.mesh = mesh
        this.material = material
    }

    resize(width: number, height: number) {
        this.uSize.value.set(width, height)
    }

    /** `level`: stress over its limit, 0 calm to 1 at the limit. */
    update(dt: number, level: number) {
        const k = Math.max(0, Math.min(1, level))
        this.mesh.visible = k > 0
        if (k <= 0) return
        this.t += dt * JUICY.stressPulseHz * (1 + k)
        const sigma = Math.max(1, BASE_BLUR + JUICY.stressPulse * Math.sin(this.t * Math.PI * 2))
        this.uOpacity.value = k
        this.uInvScale.value = 1 / (sigma * Math.SQRT2)
    }

    dispose() {
        this.mesh.geometry.dispose()
        this.material.dispose()
        this.mesh.removeFromParent()
    }
}
