import * as THREE from 'three/webgpu'
import { clamp, dot, float, mix, normalView, positionViewDirection, pow, saturate, texture, uniform, uv, vec3 } from 'three/tsl'
import type GUI from 'lil-gui'

/**
 * Soft skin for the cow and the udder, after the characters of no.merci-michel.com (read from
 * that site's shaders, 2026-12-16):
 *   - no skin albedo texture: one flat colour (`useTexture` brings the .glb's own colour back,
 *     for the cow's painted spots);
 *   - ambient occlusion and roughness baked in Blender into the asset's ORM texture, on its
 *     second UV map (models/scripts/gob_skin_bake.py): R = AO, G = roughness;
 *   - MeshPhysicalMaterial: roughness = `roughness` x ORM.g, a soft clear coat (0.5, coat
 *     roughness 0.9) under the scene's soft environment map;
 *   - red-tinted AO in the creases: the colour is first screened towards `aoTint` where the AO
 *     is dark, then multiplied by the AO, so creases go warm and dark like light under skin;
 *   - a blue rim, `rimColor` x `rimStrength` x (1 - dot(view, normal))^`rimPower`;
 *   - no normal map: the surface stays smooth.
 * The site injects this with onBeforeCompile; the game renders with WebGPU, so the same maths
 * is written as TSL nodes on a MeshPhysicalNodeMaterial, like PlasticLook.
 * Every value is a uniform, so the debug GUI changes it live without recompiling.
 */
export interface SkinLookConfig {
    color: string
    useTexture: boolean
    roughness: number
    clearcoat: number
    clearcoatRoughness: number
    aoStrength: number
    aoDarken: number
    aoTint: string
    aoTintStrength: number
    envOcclusion: number
    rimColor: string
    rimStrength: number
    rimPower: number
}

export const SKIN_DEFAULTS: SkinLookConfig = {
    color: '#f2a7b4',
    useTexture: false,
    roughness: 0.8,
    clearcoat: 0.5,
    clearcoatRoughness: 0.9,
    aoStrength: 1,
    aoDarken: 1,
    aoTint: '#ff2a1a',
    aoTintStrength: 0.6,
    envOcclusion: 0.5,
    rimColor: '#3fa4ff',
    rimStrength: 0.61,
    rimPower: 1,
}

/**
 * The crease shading on one channel, the same maths as the shader (kept here so it can be tested):
 * AO a (1 = open, 0 = crease) after `aoStrength`; the base is screened towards the tint by (1 - a),
 * then darkened by a.
 */
export function skinShade(base: number, tint: number, ao: number, c: Pick<SkinLookConfig, 'aoStrength' | 'aoDarken' | 'aoTintStrength'>) {
    const a = 1 + (ao - 1) * c.aoStrength
    const t = tint * (1 - a) * c.aoTintStrength
    const screened = 1 - (1 - base) * (1 - t)
    return screened * (1 + (a - 1) * c.aoDarken)
}

export default class SkinLook {
    public config: SkinLookConfig
    public enabled = true
    public materials = new Set<THREE.MeshPhysicalNodeMaterial>()

    private originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    private skins = new Map<THREE.Mesh, THREE.MeshPhysicalNodeMaterial>()
    private u = {
        color: uniform(new THREE.Color()),
        useTexture: uniform(0),
        roughness: uniform(0),
        aoStrength: uniform(0),
        aoDarken: uniform(0),
        aoTint: uniform(new THREE.Color()),
        aoTintStrength: uniform(0),
        envOcclusion: uniform(0),
        rimColor: uniform(new THREE.Color()),
        rimStrength: uniform(0),
        rimPower: uniform(0),
    }

    constructor(config: Partial<SkinLookConfig> = {}) {
        this.config = { ...SKIN_DEFAULTS, ...config }
    }

    /**
     * Gives every mesh under `root` the skin material. Its textures come from the mesh's current
     * material: `map` (colour, used only with `useTexture`) and `aoMap` (the skin ORM, on UV 1).
     * Meshes sharing a material share one skin material, so clones made afterwards share it too.
     */
    public apply(root: THREE.Object3D) {
        const made = new Map<THREE.Material, THREE.MeshPhysicalNodeMaterial>()
        root.traverse((object) => {
            if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return
            const source = object.material as THREE.MeshPhysicalMaterial
            let skin = made.get(source)
            if (!skin) {
                skin = this.makeMaterial(source)
                made.set(source, skin)
            }
            this.originals.set(object, source)
            this.skins.set(object, skin)
            object.material = skin
        })
        this.update()
    }

    /** Copies `config` into the uniforms, and swaps between the skin and the original materials. */
    public update() {
        const c = this.config, u = this.u
        u.color.value.set(c.color)
        u.useTexture.value = c.useTexture ? 1 : 0
        u.roughness.value = c.roughness
        u.aoStrength.value = c.aoStrength
        u.aoDarken.value = c.aoDarken
        u.aoTint.value.set(c.aoTint)
        u.aoTintStrength.value = c.aoTintStrength
        u.envOcclusion.value = c.envOcclusion
        u.rimColor.value.set(c.rimColor)
        u.rimStrength.value = c.rimStrength
        u.rimPower.value = c.rimPower
        for (const m of this.materials) {
            m.clearcoat = c.clearcoat
            m.clearcoatRoughness = c.clearcoatRoughness
        }
        for (const [mesh, skin] of this.skins) mesh.material = this.enabled ? skin : this.originals.get(mesh)!
    }

    public addGui(folder: GUI) {
        const refresh = () => this.update()
        const c = this.config
        folder.add(this, 'enabled').name('skin look (off = plastic)').onChange(refresh)
        folder.addColor(c, 'color').name('skin colour').onChange(refresh)
        folder.add(c, 'useTexture').name('use the model colours').onChange(refresh)
        folder.add(c, 'roughness', 0, 2, 0.01).name('roughness × ORM.g').onChange(refresh)
        folder.add(c, 'clearcoat', 0, 1, 0.01).onChange(refresh)
        folder.add(c, 'clearcoatRoughness', 0, 1, 0.01).name('coat roughness').onChange(refresh)
        const ao = folder.addFolder('crease AO')
        ao.add(c, 'aoStrength', 0, 1, 0.01).name('AO strength').onChange(refresh)
        ao.add(c, 'aoDarken', 0, 1, 0.01).name('AO darkens').onChange(refresh)
        ao.addColor(c, 'aoTint').name('AO tint').onChange(refresh)
        ao.add(c, 'aoTintStrength', 0, 2, 0.01).name('AO tint strength').onChange(refresh)
        ao.add(c, 'envOcclusion', 0, 1, 0.01).name('AO on reflections').onChange(refresh)
        const rim = folder.addFolder('rim light')
        rim.addColor(c, 'rimColor').name('rim colour').onChange(refresh)
        rim.add(c, 'rimStrength', 0, 2, 0.01).name('rim strength').onChange(refresh)
        rim.add(c, 'rimPower', 0.5, 8, 0.05).name('rim tightness').onChange(refresh)
        return folder
    }

    public dispose() {
        for (const m of this.materials) m.dispose()
        this.materials.clear()
    }

    private makeMaterial(source: THREE.MeshPhysicalMaterial) {
        const u = this.u
        const m = new THREE.MeshPhysicalNodeMaterial()
        m.name = `${source.name}_Skin`
        m.side = source.side
        m.metalness = 0
        if (!source.aoMap) console.warn('[SkinLook] no baked AO (aoMap) on', source.name, ': re-export it with gob_skin_bake.py')
        const orm = source.aoMap ? texture(source.aoMap, uv(1)) : vec3(1, 1, 1)
        const own = source.map ? texture(source.map, uv(0)).rgb : vec3(1, 1, 1)
        const base = mix(u.color, own, u.useTexture)

        // Crease shading (see skinShade): screen towards the tint where the AO is dark, then darken.
        const a = mix(float(1), orm.r, u.aoStrength)
        const tint = u.aoTint.mul(float(1).sub(a)).mul(u.aoTintStrength)
        const screened = float(1).sub(float(1).sub(base).mul(float(1).sub(tint)))
        m.colorNode = screened.mul(mix(float(1), a, u.aoDarken))
        m.aoNode = mix(float(1), a, u.envOcclusion)
        m.roughnessNode = clamp(u.roughness.mul(orm.g), 0.02, 1)
        m.metalnessNode = float(0)

        // Rim: the more the surface turns away from the camera, the more blue light it gives.
        const facing = saturate(dot(normalView, positionViewDirection))
        m.emissiveNode = u.rimColor.mul(u.rimStrength).mul(pow(float(1).sub(facing), u.rimPower))

        this.materials.add(m)
        return m
    }
}
