import * as THREE from 'three/webgpu'
import { Fn, abs, faceDirection, materialClearcoatNormal, materialClearcoatRoughness, materialNormal, materialRoughness, normalGeometry, pow, positionGeometry, positionView, texture, uniform, vec2 } from 'three/tsl'
import type GUI from 'lil-gui'
import { grainHeights } from './grainNoise'

export interface PlasticGrainSettings {
    enabled: boolean
    /** Bump strength of the grain (0 = smooth). */
    strength: number
    /** Texture repeats per world unit: higher is a finer grain. */
    scale: number
    /** How much the grain also varies the roughness (0 = not at all). */
    roughness: number
}

/** Size of the shared grain texture (tiles with no seam). */
const SIZE = 512
const floatUniform = (value: number) => uniform(value)

/**
 * Fine "granular plastic" grain on top of a look (PlasticLook or any MeshPhysicalNodeMaterial).
 *
 * The palette-textured assets have their UVs collapsed into flat palette cells, so a UV
 * normal map cannot tile on them. Instead one small tileable height texture (512, made once
 * at start) is sampled triplanar on the mesh's rest-pose positions, so the grain sticks to a
 * skinned mesh when it bends, and turned into a bump with screen-space derivatives (the same
 * maths as three.js' bump map). The height also nudges the roughness. Strength, scale and
 * roughness are uniforms: only the on/off switch rebuilds the shaders.
 */
export default class PlasticGrain {
    public settings: PlasticGrainSettings
    private tex: THREE.DataTexture
    private strength = uniform(0)
    private scale = uniform(1)
    private roughness = uniform(0)
    private targets: { mesh: THREE.Mesh; material: THREE.MeshPhysicalNodeMaterial; meshScale: ReturnType<typeof floatUniform> }[] = []
    private worldScale = new THREE.Vector3()

    constructor(settings: PlasticGrainSettings) {
        this.settings = settings
        this.tex = new THREE.DataTexture(grainHeights(SIZE), SIZE, SIZE, THREE.RedFormat, THREE.UnsignedByteType)
        this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping
        this.tex.magFilter = THREE.LinearFilter
        this.tex.minFilter = THREE.LinearMipmapLinearFilter
        this.tex.generateMipmaps = true // far away the grain fades to its average instead of sparkling
        this.tex.colorSpace = THREE.NoColorSpace
        this.tex.needsUpdate = true
    }

    /** Adds the grain to every mesh under `root`. Call after the look has set the materials. */
    public attach(root: THREE.Object3D) {
        root.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            const material = object.material as THREE.MeshPhysicalNodeMaterial
            if (!material.isNodeMaterial) {
                console.warn('[PlasticGrain] expected a node material (apply the look first)', material.name)
                return
            }
            this.targets.push({ mesh: object, material, meshScale: floatUniform(1) })
        })
        this.update()
    }

    /** Pushes `settings` to the shaders; the on/off switch also rebuilds them. */
    public update() {
        const s = this.settings
        this.strength.value = s.strength
        this.scale.value = s.scale
        this.roughness.value = s.roughness
        for (const t of this.targets) {
            const on = t.material.normalNode !== null
            if (on === s.enabled) continue
            if (s.enabled) this.wire(t)
            else {
                t.material.normalNode = null
                t.material.clearcoatNormalNode = null
                t.material.roughnessNode = null
                t.material.clearcoatRoughnessNode = null
            }
            t.material.needsUpdate = true
        }
    }

    /** Keeps the grain size in world units when a mesh is scaled (cheap, call each frame). */
    public tick() {
        for (const t of this.targets) t.meshScale.value = t.mesh.getWorldScale(this.worldScale).x
    }

    public addGui(parent: GUI) {
        const f = parent.addFolder('plastic grain')
        f.add(this.settings, 'enabled').name('grain on').onChange(() => this.update())
        f.add(this.settings, 'strength', 0, 3, 0.01).name('strength').onChange(() => this.update())
        f.add(this.settings, 'scale', 0.5, 60, 0.1).name('scale (repeats per metre)').onChange(() => this.update())
        f.add(this.settings, 'roughness', 0, 0.6, 0.01).name('roughness noise').onChange(() => this.update())
        return f
    }

    public dispose() {
        this.tex.dispose()
    }

    private wire(t: (typeof this.targets)[number]) {
        // Triplanar: three planar samples blended by the rest-pose normal.
        const p = positionGeometry.mul(this.scale.mul(t.meshScale))
        const w = pow(abs(normalGeometry), 4)
        const wn = w.div(w.x.add(w.y).add(w.z))
        const sample = (uv: THREE.Node<'vec2'>) => texture(this.tex, uv).r
        const height = sample(p.yz).mul(wn.x).add(sample(p.zx).mul(wn.y)).add(sample(p.xy).mul(wn.z))

        const dHdxy = vec2(height.dFdx(), height.dFdy()).mul(this.strength)
        const bump = Fn(([n]: [THREE.Node]) => {
            // Bump from screen-space derivatives (three.js BumpMapNode's perturbNormalArb).
            const n3 = n as ReturnType<typeof materialNormal.toVar>
            const sx = positionView.dFdx().normalize(), sy = positionView.dFdy().normalize()
            const r1 = sy.cross(n3), r2 = n3.cross(sx)
            const det = sx.dot(r1).mul(faceDirection)
            const grad = det.sign().mul(dHdxy.x.mul(r1).add(dHdxy.y.mul(r2)))
            return det.abs().mul(n3).sub(grad).normalize()
        })
        const grainRough = height.sub(0.5).mul(this.roughness)
        t.material.normalNode = bump(materialNormal)
        t.material.clearcoatNormalNode = bump(materialClearcoatNormal)
        t.material.roughnessNode = materialRoughness.add(grainRough).clamp(0.02, 1)
        t.material.clearcoatRoughnessNode = materialClearcoatRoughness.add(grainRough).clamp(0.02, 1)
    }
}
