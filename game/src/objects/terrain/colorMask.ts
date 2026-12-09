// Pure helpers behind TerrainMask, kept free of three.js so they can be unit tested.

export function parseHexColor(hex: string): [number, number, number] {
    const value = parseInt(hex.replace('#', ''), 16)
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/**
 * 1 where an RGBA pixel is within `tolerance` (per channel, 0-255) of `color`, else 0.
 * Compared in raw image bytes (sRGB), so the target hex matches what the map's author painted.
 */
export function matchColor(rgba: ArrayLike<number>, color: string, tolerance: number): Uint8Array {
    const [tr, tg, tb] = parseHexColor(color)
    const matches = new Uint8Array(rgba.length / 4)
    for (let i = 0; i < matches.length; i++) {
        const r = rgba[i * 4]
        const g = rgba[i * 4 + 1]
        const b = rgba[i * 4 + 2]
        matches[i] = Math.abs(r - tr) <= tolerance && Math.abs(g - tg) <= tolerance && Math.abs(b - tb) <= tolerance ? 1 : 0
    }
    return matches
}

/**
 * Bilinear sample of a cols x rows grid at (u, v) in 0..1, clamped at the borders.
 * Same maths as the GPU's LinearFilter on texel centres, so the CPU and the shader agree
 * on where the mask is exactly 0.
 */
export function sampleBilinear(values: ArrayLike<number>, cols: number, rows: number, u: number, v: number): number {
    const x = Math.min(cols - 1, Math.max(0, u * cols - 0.5))
    const y = Math.min(rows - 1, Math.max(0, v * rows - 0.5))
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const x1 = Math.min(cols - 1, x0 + 1)
    const y1 = Math.min(rows - 1, y0 + 1)
    const fx = x - x0
    const fy = y - y0
    const top = values[y0 * cols + x0] * (1 - fx) + values[y0 * cols + x1] * fx
    const bottom = values[y1 * cols + x0] * (1 - fx) + values[y1 * cols + x1] * fx
    return top * (1 - fy) + bottom * fy
}

/**
 * Two passes of a separable box blur (close to a gaussian), clamped at the borders.
 * Turns the map's hard pixel mask into a smooth field whose 0.5 contour follows the
 * painted shape with curves instead of the map's pixel staircase.
 */
export function blurMask(values: ArrayLike<number>, cols: number, rows: number, radius: number): Float32Array {
    let current = Float32Array.from(values)
    if (radius <= 0) return current
    const r = Math.round(radius)
    const size = 2 * r + 1
    const pass = (source: Float32Array, horizontal: boolean) => {
        const out = new Float32Array(source.length)
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                let sum = 0
                for (let k = -r; k <= r; k++) {
                    const sx = horizontal ? Math.min(cols - 1, Math.max(0, x + k)) : x
                    const sy = horizontal ? y : Math.min(rows - 1, Math.max(0, y + k))
                    sum += source[sy * cols + sx]
                }
                out[y * cols + x] = sum / size
            }
        }
        return out
    }
    for (let i = 0; i < 2; i++) current = pass(pass(current, true), false)
    return current
}
