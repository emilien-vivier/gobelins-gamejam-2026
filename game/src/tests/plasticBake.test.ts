import { describe, expect, it } from 'vitest'
import { bakePlastic, createPlasticBake, plasticFeatures, roleAtUV } from '../materials/plastic/bake'
import type { PlasticLookConfig } from '../materials/plastic/types'

// A 2x2 palette: top row red paint, bottom row rubber.
const config = (): PlasticLookConfig => ({
    version: 1,
    palette: { size: 2, roleKeys: { R: 'red', B: 'rubber' }, roleGrid: ['RR', 'BB'] },
    roles: {
        red: { roughness: 0.19, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.58, specular: 0.22, sheen: 0 },
        rubber: { roughness: 0.7, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.3, specular: 0.6, sheen: 0.5 },
    },
    global: {
        clearcoatMultiplier: 0,
        clearcoatRoughnessOffset: 0.1,
        roughnessOffset: -0.13,
        specularMultiplier: 0.7,
        sheenColor: '#ffffff',
        sheenRoughness: 0.16,
        emissiveIntensity: 1.44,
        cheap: true,
        cheapCoatToRoughness: 0,
    },
    scene: {
        toneMapping: 'AgX',
        exposure: 1,
        background: '#000000',
        envIntensity: 1,
        envRotation: 0,
        env: { horizon: '#000000', sky: '#000000', ground: '#000000', softboxes: 0 },
        sun: { color: '#ffffff', intensity: 1, azimuth: 0, elevation: 45 },
        skyFill: { color: '#ffffff', intensity: 0 },
        bounce: { color: '#ffffff', intensity: 0 },
    },
})
const white = { r: 1, g: 1, b: 1 }

describe('roleAtUV', () => {
    it('reads the role of the cell under a UV, row 0 at v 0', () => {
        expect(roleAtUV(config(), 0.1, 0.1)).toBe('red')
        expect(roleAtUV(config(), 0.9, 0.9)).toBe('rubber')
    })

    it('clamps UVs outside 0..1 to the border cells', () => {
        expect(roleAtUV(config(), 1, 1)).toBe('rubber')
        expect(roleAtUV(config(), -0.5, -0.5)).toBe('red')
    })
})

describe('bakePlastic', () => {
    it('bakes the red paint cell with the global offsets', () => {
        const out = createPlasticBake(2)
        bakePlastic(config(), white, out)
        // roughness 0.19 - 0.13 = 0.06 -> 15; metalness 0.35 -> 89
        expect([...out.orm.slice(0, 4)]).toEqual([255, 15, 89, 255])
        // coat weight 1 x 0 = 0; coat roughness 0.58 + 0.1 = 0.68 -> 173
        expect([...out.coat.slice(0, 4)]).toEqual([0, 173, 0, 255])
        // specular 0.22 x 0.7 / 2 = 0.077 -> 20
        expect(out.spec[3]).toBe(20)
    })

    it('bakes the rubber cell, sheen sRGB-encoded', () => {
        const out = createPlasticBake(2)
        bakePlastic(config(), white, out)
        const i = 2 * 4 // first cell of row 1
        // roughness 0.7 - 0.13 = 0.57 -> 145
        expect(out.orm[i + 1]).toBe(145)
        // specular 0.6 x 0.7 / 2 = 0.21 -> 54
        expect(out.spec[i + 3]).toBe(54)
        // sheen 0.5 linear -> 0.7354 sRGB -> 188
        expect([...out.sheen.slice(i, i + 4)]).toEqual([188, 188, 188, 255])
    })

    it('folds the coat into roughness in cheap mode', () => {
        const c = config()
        c.global.clearcoatMultiplier = 1
        c.global.cheapCoatToRoughness = 0.5
        const out = createPlasticBake(2)
        bakePlastic(c, white, out)
        // 0.06 + (0.68 - 0.06) x 1 x 0.5 = 0.37 -> 94
        expect(out.orm[1]).toBe(94)
    })
})

describe('plasticFeatures', () => {
    it('turns clearcoat and sheen off in cheap mode', () => {
        expect(plasticFeatures(config())).toEqual({ clearcoat: false, sheen: false })
    })

    it('needs clearcoat only when a role has coat and the multiplier is above 0', () => {
        const c = config()
        c.global.cheap = false
        expect(plasticFeatures(c)).toEqual({ clearcoat: false, sheen: true })
        c.global.clearcoatMultiplier = 1
        expect(plasticFeatures(c)).toEqual({ clearcoat: true, sheen: true })
    })
})
