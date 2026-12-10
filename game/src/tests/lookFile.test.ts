import { describe, expect, it } from 'vitest'
import { buildStarterLook, formatLook, isPlasticLook, type PaletteCell } from '../materials/plastic/lookFile'
import { lookFor, lookNames } from '../materials/plastic/looks'
import tractorText from '../materials/plastic/looks/VH_Tractor_A.look.json?raw'
import type { PlasticLookConfig } from '../materials/plastic/types'

const template = (): Pick<PlasticLookConfig, 'global' | 'scene'> => {
    const { global, scene } = JSON.parse(tractorText) as PlasticLookConfig
    return { global, scene }
}

const cell = (color: string, roughness = 0.5, metalness = 0, clearcoat = 0, clearcoatRoughness = 0): PaletteCell => ({
    color,
    roughness,
    metalness,
    clearcoat,
    clearcoatRoughness,
})

describe('formatLook', () => {
    it('writes the tractor look file byte for byte as it is in the repo', () => {
        expect(formatLook(JSON.parse(tractorText))).toBe(tractorText)
    })

    it('puts each roleGrid row on its own line and ends with a newline', () => {
        const text = formatLook({ ...JSON.parse(tractorText), palette: { size: 2, roleKeys: { A: 'a' }, roleGrid: ['AA', 'AA'] } })
        expect(text).toContain('"roleGrid": [\n  "AA",\n  "AA"\n ]')
        expect(text.endsWith('}\n')).toBe(true)
    })
})

describe('isPlasticLook', () => {
    it('accepts a look file and refuses other JSON', () => {
        expect(isPlasticLook(JSON.parse(tractorText))).toBe(true)
        expect(isPlasticLook({ version: 2 })).toBe(false)
        expect(isPlasticLook(null)).toBe(false)
    })
})

describe('buildStarterLook', () => {
    // 2x2 palette: red twice, a coated cream, one unused cell.
    const cells = [cell('#B8322A', 0.4, 0.1), cell('#b8322a', 0.4, 0.1), cell('#f0e0c0', 0.3, 0, 1, 0.08), null]

    it('makes one role per distinct colour and gloss, named after its first colour', () => {
        const look = buildStarterLook(2, cells, template())
        expect(look.palette.roleKeys).toEqual({ A: 'c_b8322a', B: 'c_f0e0c0' })
        expect(look.palette.roleGrid).toEqual(['AA', 'BA'])
        expect(look.roles.c_b8322a).toEqual({ roughness: 0.4, metalness: 0.1, clearcoat: 0, clearcoatRoughness: 0, specular: 1, sheen: 0 })
        expect(look.roles.c_f0e0c0.clearcoat).toBe(1)
        expect(look.roles.c_f0e0c0.clearcoatRoughness).toBe(0.08)
    })

    it('merges the small per-object colour shifts into one role', () => {
        const look = buildStarterLook(2, [cell('#a0998e', 0.3), cell('#a59f93', 0.32), cell('#810912', 0.3), null], template())
        expect(look.palette.roleKeys).toEqual({ A: 'c_a0998e', B: 'c_810912' })
        expect(look.palette.roleGrid).toEqual(['AA', 'BA'])
    })

    it('splits near colours when the tolerance is tighter', () => {
        const look = buildStarterLook(2, [cell('#a0998e'), cell('#a59f93'), null, null], template(), { colorTolerance: 0.01, glossTolerance: 0.05 })
        expect(Object.keys(look.roles)).toEqual(['c_a0998e', 'c_a59f93'])
    })

    it('keeps two glosses of one colour apart', () => {
        const look = buildStarterLook(2, [cell('#111111', 0.2), cell('#111111', 0.9), null, null], template())
        expect(Object.keys(look.roles)).toEqual(['c_111111', 'c_111111_2'])
        expect(look.palette.roleGrid).toEqual(['AB', 'AA'])
    })

    it('copies the template gloss and lighting without sharing them', () => {
        const source = template()
        const look = buildStarterLook(2, cells, source)
        expect(look.scene).toEqual(source.scene)
        look.scene.sun.intensity = 99
        expect(source.scene.sun.intensity).not.toBe(99)
    })

    it('refuses a palette with no used cell', () => {
        expect(() => buildStarterLook(2, [null, null, null, null], template())).toThrow()
    })
})

describe('looks', () => {
    it('finds the tractor look by its .glb name', () => {
        expect(lookNames).toContain('VH_Tractor_A')
        expect(lookFor('VH_Tractor_A').roles.red.clearcoat).toBe(1)
        expect(() => lookFor('VH_Nothing')).toThrow()
    })
})
