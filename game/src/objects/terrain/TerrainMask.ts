import * as THREE from 'three/webgpu'
import { blurMask, matchColor, sampleBilinear } from './colorMask'

export interface TerrainMaskOptions {
    // World-space size the terrain plane is rendered at (see TERRAIN_CONFIG).
    width: number
    depth: number
    // Map colour to match, e.g. '#00ff00' for the plain.
    color: string
    tolerance: number
    // Blur radius in map pixels: how far the edge is smoothed (see blurMask).
    softness: number
}

/**
 * Which parts of the terrain map are painted a given colour, smoothed so its edge curves
 * instead of following the low-resolution map's pixels, as a texture for shaders
 * and as a CPU lookup for placement. Both use the same convention: u = x / width + 0.5,
 * v = z / depth + 0.5, image row 0 at z = -depth / 2 (the far edge, like the ground plane).
 */
export default class TerrainMask {
    public readonly width: number
    public readonly depth: number
    public readonly texture: THREE.DataTexture
    public color: string
    public tolerance: number
    public softness: number

    private cols: number
    private rows: number
    private pixels: Uint8ClampedArray
    private coverage: Float32Array

    constructor(map: THREE.Texture, options: TerrainMaskOptions) {
        this.width = options.width
        this.depth = options.depth
        this.color = options.color
        this.tolerance = options.tolerance
        this.softness = options.softness

        const image = map.image as HTMLImageElement
        this.cols = image.naturalWidth || image.width
        this.rows = image.naturalHeight || image.height
        const canvas = document.createElement('canvas')
        canvas.width = this.cols
        canvas.height = this.rows
        const context = canvas.getContext('2d')!
        context.drawImage(image, 0, 0)
        this.pixels = context.getImageData(0, 0, this.cols, this.rows).data

        this.texture = new THREE.DataTexture(new Uint8Array(this.cols * this.rows * 4), this.cols, this.rows)
        this.texture.magFilter = this.texture.minFilter = THREE.LinearFilter
        this.update()
    }

    // Recomputes the mask, e.g. after the tolerance or softness changes in the GUI.
    update() {
        const matches = matchColor(this.pixels, this.color, this.tolerance)
        this.coverage = blurMask(matches, this.cols, this.rows, this.softness)
        const data = this.texture.image.data as Uint8Array
        for (let i = 0; i < this.coverage.length; i++) {
            data[i * 4] = Math.round(this.coverage[i] * 255)
            data[i * 4 + 3] = 255
        }
        this.texture.needsUpdate = true
    }

    // 0..1, the smoothed mask under world point (x, z), filtered like the GPU does.
    // The painted edge is where it crosses 0.5.
    coverageAt(x: number, z: number) {
        return sampleBilinear(this.coverage, this.cols, this.rows, x / this.width + 0.5, z / this.depth + 0.5)
    }

    dispose() {
        this.texture.dispose()
    }
}
