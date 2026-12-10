import type { PlasticLookConfig } from './types'

// Pure baking logic of the plastic look, kept free of three.js so it can be unit tested.
// Ported as is from the Plastic look tuner artifact (PlasticLook.js), so the game draws
// the exact values tuned there.

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
export const toSRGB = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055)
export const toByte = (x: number) => Math.round(clamp01(x) * 255)

/** Role name under a UV coordinate (e.g. a raycast's `intersection.uv`). */
export function roleAtUV(config: PlasticLookConfig, u: number, v: number): string {
    const n = config.palette.size
    const col = Math.min(n - 1, Math.max(0, Math.floor(u * n)))
    const row = Math.min(n - 1, Math.max(0, Math.floor(v * n)))
    return config.palette.roleKeys[config.palette.roleGrid[row][col]]
}

export interface PlasticBake {
    /** R unused (AO = 1), G roughness, B metalness. Linear data. */
    orm: Uint8Array
    /** R clearcoat weight, G clearcoat roughness. Linear data. */
    coat: Uint8Array
    /** A specular intensity / 2. Linear data. */
    spec: Uint8Array
    /** RGB sheen tint, sRGB-encoded. */
    sheen: Uint8Array
}

export function createPlasticBake(size: number): PlasticBake {
    const bytes = () => new Uint8Array(size * size * 4)
    return { orm: bytes(), coat: bytes(), spec: bytes(), sheen: bytes() }
}

/**
 * Writes every palette cell's values into `out`, one RGBA texel per cell.
 * `sheenLinear` is the global sheen colour in linear RGB (three.js `Color` stores it that way).
 */
export function bakePlastic(config: PlasticLookConfig, sheenLinear: { r: number; g: number; b: number }, out: PlasticBake) {
    const { palette, roles, global: g } = config
    const n = palette.size
    const fallback = Object.values(roles)[0]

    for (let row = 0; row < n; row++) {
        for (let col = 0; col < n; col++) {
            const i = (row * n + col) * 4
            const role = roles[palette.roleKeys[palette.roleGrid[row][col]]] ?? fallback

            const coatWeight = clamp01(role.clearcoat * g.clearcoatMultiplier)
            const coatRoughness = clamp01(role.clearcoatRoughness + g.clearcoatRoughnessOffset)
            let roughness = clamp01(role.roughness + g.roughnessOffset)
            // Cheap mode has no coat layer, so part of its blur can be folded into the base.
            if (g.cheap) roughness = roughness + (coatRoughness - roughness) * coatWeight * g.cheapCoatToRoughness

            out.orm[i] = 255
            out.orm[i + 1] = toByte(roughness)
            out.orm[i + 2] = toByte(role.metalness)
            out.orm[i + 3] = 255

            out.coat[i] = toByte(coatWeight)
            out.coat[i + 1] = toByte(coatRoughness)
            out.coat[i + 2] = 0
            out.coat[i + 3] = 255

            out.spec[i] = out.spec[i + 1] = out.spec[i + 2] = 255
            out.spec[i + 3] = toByte((role.specular * g.specularMultiplier) / 2)

            out.sheen[i] = toByte(toSRGB(sheenLinear.r * role.sheen))
            out.sheen[i + 1] = toByte(toSRGB(sheenLinear.g * role.sheen))
            out.sheen[i + 2] = toByte(toSRGB(sheenLinear.b * role.sheen))
            out.sheen[i + 3] = 255
        }
    }
}

/** Which costly shader branches the look needs. Off removes the branch (the perf win). */
export function plasticFeatures(config: PlasticLookConfig) {
    const { roles, global: g } = config
    const list = Object.values(roles)
    return {
        clearcoat: !g.cheap && list.some((r) => r.clearcoat * g.clearcoatMultiplier > 0),
        sheen: !g.cheap && list.some((r) => r.sheen > 0),
    }
}
