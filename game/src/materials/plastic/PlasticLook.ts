import * as THREE from 'three/webgpu'
import { output, toneMapping, uniform, vec4 } from 'three/tsl'
import { bakePlastic, createPlasticBake, plasticFeatures, roleAtUV, type PlasticBake } from './bake'
import type { PlasticLookConfig, ToneMappingName } from './types'

export const TONE_MAPPINGS: Record<ToneMappingName, THREE.ToneMapping> = {
    None: THREE.NoToneMapping,
    Linear: THREE.LinearToneMapping,
    Reinhard: THREE.ReinhardToneMapping,
    Cineon: THREE.CineonToneMapping,
    ACESFilmic: THREE.ACESFilmicToneMapping,
    AgX: THREE.AgXToneMapping,
    Neutral: THREE.NeutralToneMapping,
}

/**
 * One reusable "glossy plastic toy" look for palette-textured assets, ported from the
 * Plastic look tuner artifact (PlasticLook.js) to WebGPURenderer.
 *
 * The .glb keeps one mesh and one MeshPhysicalMaterial, and every part is a flat cell of a
 * 16x16 palette texture, so a part's gloss depends only on its cell. The look file maps
 * cells to roles (red paint, rubber...) and the per-role values are baked into tiny
 * 16x16 data textures:
 *   roughness + metalness   -> roughnessMap / metalnessMap (G and B)
 *   clearcoat + coat rough  -> clearcoatMap / clearcoatRoughnessMap (R and G)
 *   specular                -> specularIntensityMap (A)
 *   sheen                   -> sheenColorMap (warm tint, fakes the soft subsurface look)
 *
 * Tone mapping: the game renders with no tone mapping (decision log), but the look was
 * tuned under the file's tone mapping (AgX). So it is applied here, in the material's own
 * output, to the plastic parts only, and the rest of the scene is left as it is.
 */
export default class PlasticLook {
    public config: PlasticLookConfig
    /** Every material this look drives (one per loaded asset in practice). */
    public materials = new Set<THREE.MeshPhysicalNodeMaterial>()

    private bakeData: PlasticBake
    private ormTex: THREE.DataTexture
    private coatTex: THREE.DataTexture
    private specTex: THREE.DataTexture
    private sheenTex: THREE.DataTexture
    private sheenColor = new THREE.Color()
    private exposure = uniform(1)
    private signature = ''

    constructor(config: PlasticLookConfig) {
        this.config = config
        const n = config.palette.size
        this.bakeData = createPlasticBake(n)

        const make = (data: Uint8Array, colorSpace: string) => {
            const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType)
            texture.magFilter = THREE.NearestFilter
            texture.minFilter = THREE.NearestFilter
            texture.generateMipmaps = false
            texture.flipY = false // glTF convention: row 0 = v 0 = top
            texture.colorSpace = colorSpace
            return texture
        }
        this.ormTex = make(this.bakeData.orm, THREE.NoColorSpace)
        this.coatTex = make(this.bakeData.coat, THREE.NoColorSpace)
        this.specTex = make(this.bakeData.spec, THREE.NoColorSpace)
        this.sheenTex = make(this.bakeData.sheen, THREE.SRGBColorSpace)
        this.bake()
    }

    /** Role name under a UV coordinate (use with a raycast's `intersection.uv`). */
    public roleAtUV(u: number, v: number) {
        return roleAtUV(this.config, u, v)
    }

    /**
     * Swaps every mesh material under `root` for a node version driven by the baked maps.
     * GLTFLoader returns a classic MeshPhysicalMaterial (because of KHR_materials_clearcoat);
     * the node version is needed for the per-material tone mapping.
     */
    public apply(root: THREE.Object3D) {
        root.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            const source = object.material as THREE.MeshPhysicalMaterial
            if (!source.isMeshPhysicalMaterial) {
                console.warn('[PlasticLook] expected MeshPhysicalMaterial (is KHR_materials_clearcoat in the glb?)', source.name)
                return
            }

            // Same conversion WebGPURenderer does internally for classic materials.
            const material = new THREE.MeshPhysicalNodeMaterial()
            for (const key in source) (material as any)[key] = (source as any)[key]

            material.roughness = 1
            material.metalness = 1
            material.roughnessMap = this.ormTex
            material.metalnessMap = this.ormTex
            material.clearcoatMap = this.coatTex
            material.clearcoatRoughnessMap = this.coatTex
            material.clearcoatRoughness = 1
            material.specularIntensityMap = this.specTex
            material.specularIntensity = 2 // the map holds spec / 2, so 0..2 is reachable
            material.sheenColorMap = this.sheenTex
            material.sheenColor.set(1, 1, 1)
            this.setOutput(material)

            object.material = material
            source.dispose()
            this.materials.add(material)
        })
        this.signature = ''
        this.update()
    }

    /** Re-bakes after any change to `config`. Cheap: 16x16 textures. */
    public update() {
        this.bake()
        const g = this.config.global
        const features = plasticFeatures(this.config)
        const signature = `${features.clearcoat}|${features.sheen}|${this.config.scene.toneMapping}`
        this.exposure.value = this.config.scene.exposure

        for (const material of this.materials) {
            // 0 removes the whole clearcoat / sheen shader branch (the cabinet perf win).
            material.clearcoat = features.clearcoat ? 1 : 0
            material.sheen = features.sheen ? 1 : 0
            material.sheenRoughness = g.sheenRoughness
            material.emissiveIntensity = g.emissiveIntensity
            if (signature !== this.signature) {
                this.setOutput(material)
                material.needsUpdate = true // shader branches changed
            }
        }
        this.signature = signature
    }

    public toJSON(): PlasticLookConfig {
        return structuredClone(this.config)
    }

    public dispose() {
        for (const texture of [this.ormTex, this.coatTex, this.specTex, this.sheenTex]) texture.dispose()
        for (const material of this.materials) material.dispose()
        this.materials.clear()
    }

    private setOutput(material: THREE.MeshPhysicalNodeMaterial) {
        const mapping = TONE_MAPPINGS[this.config.scene.toneMapping] ?? THREE.NoToneMapping
        material.outputNode = mapping === THREE.NoToneMapping ? null : vec4(toneMapping(mapping, this.exposure, output.rgb).rgb, output.a)
    }

    private bake() {
        this.sheenColor.set(this.config.global.sheenColor) // stored linear, as the tuner expects
        bakePlastic(this.config, this.sheenColor, this.bakeData)
        for (const texture of [this.ormTex, this.coatTex, this.specTex, this.sheenTex]) texture.needsUpdate = true
    }
}
