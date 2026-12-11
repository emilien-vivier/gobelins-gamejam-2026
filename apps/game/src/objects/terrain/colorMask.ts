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

/** A patch of matching pixels: its bounding box (inclusive, in pixels) and its size. */
export interface MaskRegion {
    minCol: number
    maxCol: number
    minRow: number
    maxRow: number
    pixels: number
}

/**
 * Connected patches (4-neighbour) of 1s in a cols x rows mask, row-major from the top-left.
 * Patches under `minPixels`, or thinner than `minSide` pixels either way, are dropped: JPEG
 * noise leaves stray matching pixels at borders, and whole one-pixel lines at the image's edge.
 */
export function findRegions(matches: ArrayLike<number>, cols: number, rows: number, minPixels = 1, minSide = 1): MaskRegion[] {
    const seen = new Uint8Array(cols * rows)
    const regions: MaskRegion[] = []
    const stack: number[] = []
    for (let start = 0; start < cols * rows; start++) {
        if (!matches[start] || seen[start]) continue
        const region: MaskRegion = { minCol: cols, maxCol: -1, minRow: rows, maxRow: -1, pixels: 0 }
        seen[start] = 1
        stack.push(start)
        while (stack.length) {
            const i = stack.pop()!
            const col = i % cols
            const row = (i - col) / cols
            region.pixels++
            region.minCol = Math.min(region.minCol, col)
            region.maxCol = Math.max(region.maxCol, col)
            region.minRow = Math.min(region.minRow, row)
            region.maxRow = Math.max(region.maxRow, row)
            const next = [col > 0 ? i - 1 : -1, col < cols - 1 ? i + 1 : -1, row > 0 ? i - cols : -1, row < rows - 1 ? i + cols : -1]
            for (const n of next) {
                if (n < 0 || !matches[n] || seen[n]) continue
                seen[n] = 1
                stack.push(n)
            }
        }
        const thick = region.maxCol - region.minCol + 1 >= minSide && region.maxRow - region.minRow + 1 >= minSide
        if (region.pixels >= minPixels && thick) regions.push(region)
    }
    return regions
}
