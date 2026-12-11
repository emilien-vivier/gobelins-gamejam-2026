// Tuning values of the GLB compression tool (rule C6): the versions it offers for every asset.
// Each version is one set of CompressSettings; the "custom" version starts from CUSTOM_DEFAULTS
// and is tuned in the GUI.

export type GeometryCompression = 'none' | 'quantize' | 'meshopt'

export interface CompressSettings {
    /**
     * none: only the lossless clean-up (dedup, prune, weld).
     * quantize: KHR_mesh_quantization, smaller vertex data; three.js reads it with no decoder.
     * meshopt: quantize, then EXT_meshopt_compression; the loader needs MeshoptDecoder.
     */
    geometry: GeometryCompression
    /** meshopt only. 'high' also packs normals and UVs with filters: smaller, a bit more lossy. */
    meshoptLevel: 'medium' | 'high'
    /** Quantization bits (quantize and meshopt). */
    positionBits: number
    normalBits: number
    texcoordBits: number
    /** Share of vertices to keep (1 = no simplification). */
    simplifyRatio: number
    /** Most the simplifier may move the surface, as a fraction of the mesh radius. Caps simplifyRatio. */
    simplifyError: number
}

export interface CompressPreset {
    /** Short id, saved in models/production/compression.json. */
    id: string
    label: string
    settings: CompressSettings
}

// Same bits as gltf-transform's defaults. 12 UV bits keep every 16 px palette cell exact.
const BITS = { positionBits: 14, normalBits: 10, texcoordBits: 12 }

export const PRESETS: CompressPreset[] = [
    { id: 'quantize', label: 'quantized', settings: { geometry: 'quantize', meshoptLevel: 'medium', ...BITS, simplifyRatio: 1, simplifyError: 0.001 } },
    { id: 'meshopt', label: 'meshopt', settings: { geometry: 'meshopt', meshoptLevel: 'medium', ...BITS, simplifyRatio: 1, simplifyError: 0.001 } },
    { id: 'meshopt-high', label: 'meshopt high', settings: { geometry: 'meshopt', meshoptLevel: 'high', ...BITS, simplifyRatio: 1, simplifyError: 0.001 } },
    { id: 'simplify-75', label: 'meshopt high + simplify 75%', settings: { geometry: 'meshopt', meshoptLevel: 'high', ...BITS, simplifyRatio: 0.75, simplifyError: 0.005 } },
    { id: 'simplify-50', label: 'meshopt high + simplify 50%', settings: { geometry: 'meshopt', meshoptLevel: 'high', ...BITS, simplifyRatio: 0.5, simplifyError: 0.01 } },
]

export const CUSTOM_DEFAULTS: CompressSettings = { ...PRESETS[2].settings }
