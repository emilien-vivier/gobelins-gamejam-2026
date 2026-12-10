import type { PlasticLookConfig, PlasticRole } from './types'

// Pure helpers for look files (`looks/<AssetName>.look.json`), kept free of three.js so they
// can be unit tested. Used by the game and by the Plastic look tuner (game/tools/plastic-tuner).

/** Palette cells per side: 256 px palettes with one 16 px cell per part (rules/blender-models.md). */
export const PALETTE_CELLS = 16

/** Display names of known roles in the GUIs. Unknown roles show their key. */
export const ROLE_LABELS: Record<string, string> = {
    red: 'red paint',
    cream: 'cream',
    slate: 'dark slate',
    steel: 'steel',
    rubber: 'rubber',
    soot: 'soot',
    headlamp: 'headlamp',
    taillamp: 'tail lamp',
}

/**
 * The file layout the tuner has always written: one-space JSON, with each roleGrid row on
 * its own line so the grid reads like the palette. Ends with a newline.
 */
export function formatLook(config: PlasticLookConfig): string {
    const json = JSON.stringify(config, null, 1)
    const grid = '"roleGrid": [\n  ' + config.palette.roleGrid.map((row) => JSON.stringify(row)).join(',\n  ') + '\n ]'
    return json.replace(/"roleGrid": \[[^\]]*\]/, () => grid) + '\n'
}

/** Light shape check for a pasted or loaded file (the tuner's import does the same). */
export function isPlasticLook(value: unknown): value is PlasticLookConfig {
    const v = value as PlasticLookConfig
    return !!v && v.version === 1 && !!v.palette?.roleGrid && !!v.palette.roleKeys && !!v.roles && !!v.global && !!v.scene
}

/** What the .glb's own palette textures say about one cell (all 0..1, colour as #rrggbb). */
export interface PaletteCell {
    color: string
    roughness: number
    metalness: number
    clearcoat: number
    clearcoatRoughness: number
}

// Letters for roleGrid, in the order roles are found.
const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

const round2 = (x: number) => Math.round(x * 100) / 100
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

export interface StarterOptions {
    /**
     * Largest per-channel difference (0..1) between two cells of one role. The game copies
     * bake a small random colour shift per object into the palette, so near colours are one part.
     */
    colorTolerance: number
    /** Largest difference of roughness, metalness or coat (0..1) between two cells of one role. */
    glossTolerance: number
}

export const STARTER_DEFAULTS: StarterOptions = { colorTolerance: 0.12, glossTolerance: 0.05 }

/**
 * First look file for an asset that has none yet. Used palette cells with a near colour and
 * gloss become one role, named after its first colour (`c_b8322a`, then `c_b8322a_2` if that
 * name is taken), and start from the values the .glb carries. Unused cells (`null`) take the
 * first role; they are never drawn.
 *
 * `cells` is row-major, row 0 = v 0 = top (glTF convention), `size * size` entries.
 * `template` gives the global gloss and lighting, e.g. another asset's look, so every
 * asset starts in the same house style.
 */
export function buildStarterLook(
    size: number,
    cells: (PaletteCell | null)[],
    template: Pick<PlasticLookConfig, 'global' | 'scene'>,
    options: StarterOptions = STARTER_DEFAULTS,
): PlasticLookConfig {
    const roles: Record<string, PlasticRole> = {}
    const roleKeys: Record<string, string> = {}
    const found: { key: string; color: number[]; role: PlasticRole }[] = []
    const grid: string[] = []

    const glossKeys = ['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness'] as const
    const matches = (entry: (typeof found)[number], color: number[], role: PlasticRole) =>
        color.every((c, i) => Math.abs(c - entry.color[i]) <= options.colorTolerance) &&
        glossKeys.every((k) => Math.abs(role[k] - entry.role[k]) <= options.glossTolerance)

    for (let row = 0; row < size; row++) {
        let line = ''
        for (let col = 0; col < size; col++) {
            const cell = cells[row * size + col]
            if (!cell) {
                line += '?'
                continue
            }
            const role: PlasticRole = {
                roughness: round2(cell.roughness),
                metalness: round2(cell.metalness),
                clearcoat: round2(cell.clearcoat),
                clearcoatRoughness: round2(cell.clearcoatRoughness),
                specular: 1,
                sheen: 0,
            }
            const hex = cell.color.toLowerCase()
            const color = rgb(hex)
            let entry = found.find((e) => matches(e, color, role))
            if (!entry) {
                if (found.length >= KEYS.length) throw new Error(`More than ${KEYS.length} distinct parts in the palette: raise the tolerances.`)
                let name = `c_${hex.slice(1)}`
                for (let n = 2; name in roles; n++) name = `c_${hex.slice(1)}_${n}`
                entry = { key: KEYS[found.length], color, role }
                found.push(entry)
                roleKeys[entry.key] = name
                roles[name] = role
            }
            line += entry.key
        }
        grid.push(line)
    }

    if (found.length === 0) throw new Error('No used palette cell: does the mesh have UVs on the palette?')
    const filler = KEYS[0]
    return {
        version: 1,
        palette: { size, roleKeys, roleGrid: grid.map((line) => line.replaceAll('?', filler)) },
        roles,
        global: structuredClone(template.global),
        scene: structuredClone(template.scene),
    }
}
