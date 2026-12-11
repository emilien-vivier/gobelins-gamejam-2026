import type { PostPreset } from './types'

/** Neutral values: with these, PostFx changes nothing but the glow (strength 0 = no glow either). */
export const NEUTRAL_PRESET: PostPreset = {
    version: 1,
    enabled: false,
    grade: { exposure: 0, contrast: 1, saturation: 1, warmth: 0, tint: 0, lift: 0, liftColor: '#000000' },
    bloom: { enabled: false, strength: 0, radius: 0.5, threshold: 0.85 },
    vignette: { amount: 0, softness: 0.5, color: '#000000' },
}

/** Rec. 709 luminance weights (three.js's linear working colour space). */
const LUMA = [0.2126, 0.7152, 0.0722] as const
/** How far warmth and tint push a channel at ±1. */
const WARMTH_GAIN = 0.2
const TINT_GAIN = 0.15

/**
 * White balance as one multiplier per channel. Warm raises red and lowers blue, magenta lowers
 * green; the result is divided by its own luminance so the picture keeps its brightness and only
 * its colour shifts.
 */
export function whiteBalance(warmth: number, tint: number): [number, number, number] {
    const r = 1 + WARMTH_GAIN * warmth
    const g = 1 - TINT_GAIN * tint
    const b = 1 - WARMTH_GAIN * warmth
    const luma = LUMA[0] * r + LUMA[1] * g + LUMA[2] * b
    return [r / luma, g / luma, b / luma]
}

export function isPostPreset(value: unknown): value is PostPreset {
    const v = value as PostPreset
    return v?.version === 1 && typeof v.enabled === 'boolean' && !!v.grade && !!v.bloom && !!v.vignette
}

/** A full preset from a file that may lack newer keys: missing values fall back to neutral. */
export function withDefaults(preset: Partial<PostPreset>): PostPreset {
    return {
        version: 1,
        enabled: preset.enabled ?? NEUTRAL_PRESET.enabled,
        grade: { ...NEUTRAL_PRESET.grade, ...preset.grade },
        bloom: { ...NEUTRAL_PRESET.bloom, ...preset.bloom },
        vignette: { ...NEUTRAL_PRESET.vignette, ...preset.vignette },
    }
}

/** The file text: two-space JSON with a final newline, so saves make small diffs. */
export function formatPreset(preset: PostPreset): string {
    return JSON.stringify(preset, null, 2) + '\n'
}
