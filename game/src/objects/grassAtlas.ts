import * as THREE from 'three/webgpu'

// Ported from exploration/grass/GrassField.js: the painterly grass reference demo.
export const PALETTES = {
    meadow: { deep: '#3f5227', mid: '#6f8436', light: '#a4ad49', tip: '#cdc968', soil: '#6e5a38', petal: '#eef0f2' },
    spring: { deep: '#335a30', mid: '#5c8f3c', light: '#93bb4c', tip: '#d2dc76', soil: '#6a5236', petal: '#ffe3ea' },
    golden: { deep: '#6a5424', mid: '#a58a34', light: '#cfae48', tip: '#ecd27a', soil: '#7a5a36', petal: '#fff3d6' },
    autumn: { deep: '#58331f', mid: '#94522a', light: '#bd7c34', tip: '#e0ad55', soil: '#5c4030', petal: '#f3e2c8' },
    dusk: { deep: '#243c3c', mid: '#3f6458', light: '#648a68', tip: '#9fb58a', soil: '#463c38', petal: '#cfd6ff' },
}

export type PaletteName = keyof typeof PALETTES

export function mulberry32(a: number) {
    return () => {
        a |= 0
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

// Brush-stroke atlas, painted at runtime. 2x2 cells: 0 short tuft, 1 tall tuft, 2 flowers, 3 broad leaves.
// R = painted value, G = petal mask, A = coverage.
export function createClumpAtlas(seed = 7, cell = 256) {
    const rand = mulberry32(seed)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = cell * 2
    const g = canvas.getContext('2d')!

    const stroke = (x0: number, y0: number, x1: number, y1: number, width: number, bend: number, value: number) => {
        const mx = (x0 + x1) / 2 + bend
        const my = (y0 + y1) / 2
        const v = Math.round(value * 255)
        g.fillStyle = `rgb(${v},0,0)`
        g.beginPath()
        g.moveTo(x0 - width / 2, y0)
        g.quadraticCurveTo(mx - width * 0.55, my, x1, y1)
        g.quadraticCurveTo(mx + width * 0.55, my, x0 + width / 2, y0)
        g.fill()
    }

    const tuft = (ox: number, oy: number, count: number, minH: number, maxH: number, width: number, spread: number) => {
        for (let i = 0; i < count; i++) {
            const u = rand() - 0.5
            const x = ox + cell * (0.5 + u * 0.55)
            const base = oy + cell * (0.97 - rand() * 0.08)
            const h = cell * (minH + rand() * (maxH - minH)) * (1 - Math.abs(u) * 0.5)
            const lean = u * cell * spread + (rand() - 0.5) * cell * 0.5
            const tx = Math.min(ox + cell - 6, Math.max(ox + 6, x + lean))
            stroke(
                x,
                base,
                tx,
                base - h,
                cell * width * (0.6 + rand() * 0.8),
                (rand() - 0.5) * cell * 0.42,
                0.25 + 0.75 * (i / count) * (0.6 + rand() * 0.4),
            )
        }
    }

    tuft(0, 0, 70, 0.24, 0.72, 0.04, 0.75)
    tuft(cell, 0, 46, 0.35, 0.92, 0.032, 0.65)

    // flowers: thin stems with dabbed petals
    tuft(0, cell, 14, 0.25, 0.5, 0.045, 0.5)
    for (let i = 0; i < 9; i++) {
        const x = cell * (0.16 + rand() * 0.68)
        const y = cell + cell * (0.18 + rand() * 0.48)
        stroke(cell * 0.5 + (x - cell * 0.5) * 0.4, cell * 1.95, x, y, cell * 0.016, (rand() - 0.5) * 20, 0.4)
        const r = cell * (0.022 + rand() * 0.018)
        for (let p = 0; p < 5; p++) {
            const a = (p / 5) * Math.PI * 2 + rand()
            g.fillStyle = `rgb(${200 + Math.floor(rand() * 55)},255,0)`
            g.beginPath()
            g.ellipse(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.6, r, r * 0.6, a, 0, Math.PI * 2)
            g.fill()
        }
    }

    tuft(cell, cell, 56, 0.16, 0.52, 0.072, 1.0)

    const tex = new THREE.CanvasTexture(canvas)
    tex.anisotropy = 4
    return tex
}
