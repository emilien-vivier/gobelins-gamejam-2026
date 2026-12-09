import * as THREE from 'three/webgpu'

export interface TerrainMaskOptions {
    // World-space size the terrain plane is rendered at (see TERRAIN_CONFIG).
    width: number
    depth: number
    // Pixel color to match, e.g. '#00ff00' for the plain.
    color: string
    // Max per-channel difference (0-255) still considered a match.
    tolerance?: number
}

// Reads a terrain texture's pixels and finds which ones match a given color,
// e.g. the green (#00ff00) tiles that mark the plain.
export default class TerrainMask {
    private width: number
    private depth: number
    private cols: number
    private rows: number
    private matches: Uint8Array

    constructor(texture: THREE.Texture, options: TerrainMaskOptions) {
        const { width, depth, color, tolerance = 40 } = options
        this.width = width
        this.depth = depth

        const image = texture.image as HTMLImageElement
        const cols = image.naturalWidth || image.width
        const rows = image.naturalHeight || image.height
        this.cols = cols
        this.rows = rows

        const canvas = document.createElement('canvas')
        canvas.width = cols
        canvas.height = rows
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(image, 0, 0)
        const { data } = ctx.getImageData(0, 0, cols, rows)

        // Parsed by hand (not THREE.Color) so the target stays in the same raw sRGB
        // byte space as the image data, unaffected by three's color management.
        const hex = parseInt(color.replace('#', ''), 16)
        const tr = (hex >> 16) & 255
        const tg = (hex >> 8) & 255
        const tb = hex & 255

        this.matches = new Uint8Array(cols * rows)
        for (let i = 0; i < cols * rows; i++) {
            const r = data[i * 4]
            const g = data[i * 4 + 1]
            const b = data[i * 4 + 2]
            const isMatch =
                Math.abs(r - tr) <= tolerance && Math.abs(g - tg) <= tolerance && Math.abs(b - tb) <= tolerance
            this.matches[i] = isMatch ? 1 : 0
        }
    }

    get worldWidth() {
        return this.width
    }

    get worldDepth() {
        return this.depth
    }

    // r = 1 where the pixel matched, else 0. Sampled by GrassField to decide where blades can grow,
    // the same way GrassField.js samples its paintable density mask.
    toDensityTexture(): THREE.DataTexture {
        const data = new Uint8Array(this.cols * this.rows * 4)
        for (let i = 0; i < this.cols * this.rows; i++) {
            data[i * 4] = this.matches[i] * 255
            data[i * 4 + 3] = 255
        }
        const texture = new THREE.DataTexture(data, this.cols, this.rows)
        texture.magFilter = texture.minFilter = THREE.LinearFilter
        texture.needsUpdate = true
        return texture
    }
}
