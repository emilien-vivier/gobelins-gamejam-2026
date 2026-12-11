// Shape of a "plastic look" file, as exported by the Plastic look tuner artifact
// (version 1). Keep the field names: the tuner imports and exports this exact JSON.

export interface PlasticRole {
    roughness: number
    metalness: number
    clearcoat: number
    clearcoatRoughness: number
    /** 0..2, baked as spec / 2 into the specular intensity map. */
    specular: number
    sheen: number
}

export interface PlasticGlobal {
    clearcoatMultiplier: number
    clearcoatRoughnessOffset: number
    roughnessOffset: number
    specularMultiplier: number
    sheenColor: string
    sheenRoughness: number
    emissiveIntensity: number
    /** No clearcoat or sheen shader branch at all: the fallback for a slow cabinet. */
    cheap: boolean
    /** In cheap mode, how much of the coat's roughness is folded into the base roughness. */
    cheapCoatToRoughness: number
}

export interface StudioEnv {
    horizon: string
    sky: string
    ground: string
    softboxes: number
}

export interface PlasticScene {
    toneMapping: ToneMappingName
    exposure: number
    background: string
    envIntensity: number
    envRotation: number
    env: StudioEnv
    sun: { color: string; intensity: number; azimuth: number; elevation: number }
    skyFill: { color: string; intensity: number }
    bounce: { color: string; intensity: number }
}

export type ToneMappingName = 'None' | 'Linear' | 'Reinhard' | 'Cineon' | 'ACESFilmic' | 'AgX' | 'Neutral'

export interface PlasticLookConfig {
    version: 1
    palette: {
        /** Cells per side of the palette texture (16 cells of 16 px in a 256 px texture). */
        size: number
        /** One letter per role, used by roleGrid. */
        roleKeys: Record<string, string>
        /** One string per texture row (row 0 = v 0 = top, glTF convention), one letter per cell. */
        roleGrid: string[]
    }
    roles: Record<string, PlasticRole>
    global: PlasticGlobal
    scene: PlasticScene
}
