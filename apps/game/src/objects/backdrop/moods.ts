import type GUI from 'lil-gui'
import type { PlasticScene } from '@gob/plastic/types'

/**
 * Lights and reflections that match each difficulty background (Émilien, 2026-12-16), so the
 * udder sits in it: the key light (sun), a rim light from behind (the sky fill light, coloured
 * by the background's accent), the bounce from below (its dominant colour), and the environment
 * the plastic reflects (horizon, sky, ground). Claude's values, to confirm: first taken from the
 * images (dominant, accent and centre colours), then tuned by eye on captures. While the
 * backgrounds crossfade, the mood is blended with the same weights.
 */
export interface Mood {
    envIntensity: number
    env: { horizon: string; sky: string; ground: string }
    sun: { color: string; intensity: number }
    rim: { color: string; intensity: number }
    bounce: { color: string; intensity: number }
}

export const MOODS: Record<'easy' | 'medium' | 'hard' | 'milkmaid' | 'x10', Mood> = {
    // Pale pink with black spots: soft, almost neutral, a pink sheen.
    easy: {
        envIntensity: 1,
        env: { horizon: '#f4d4e4', sky: '#e8c8dc', ground: '#7a6470' },
        sun: { color: '#ffe4d8', intensity: 3 },
        rim: { color: '#ffd0ea', intensity: 0.6 },
        bounce: { color: '#e8c4d6', intensity: 0.45 },
    },
    // Pink with red hearts: warmer pink, a red rim.
    medium: {
        envIntensity: 1,
        env: { horizon: '#f6a0bf', sky: '#f4b8cc', ground: '#8a3a4c' },
        sun: { color: '#ffd8d0', intensity: 3 },
        rim: { color: '#ff3a40', intensity: 0.9 },
        bounce: { color: '#f096af', intensity: 0.55 },
    },
    // Dark red with flames: an orange fire rim, red reflections, a warmer key.
    hard: {
        envIntensity: 0.9,
        env: { horizon: '#e0402e', sky: '#a8282c', ground: '#401014' },
        sun: { color: '#ffb478', intensity: 3.2 },
        rim: { color: '#ff6a1a', intensity: 1.4 },
        bounce: { color: '#c0242c', intensity: 0.7 },
    },
    // Dark purple with magenta: a magenta rim, purple reflections, a slightly dimmer pink key.
    milkmaid: {
        envIntensity: 0.9,
        env: { horizon: '#a020c0', sky: '#5e0a8a', ground: '#200030' },
        sun: { color: '#ffcaf0', intensity: 2.7 },
        rim: { color: '#ff20f0', intensity: 1.4 },
        bounce: { color: '#7a10b0', intensity: 0.7 },
    },
    // The x10 bonus (Émilien, 2026-12-17): dark red with blurred golden milk bottles: a gold rim,
    // deep red reflections, a warm golden key. Claude's values, to confirm.
    x10: {
        envIntensity: 0.9,
        env: { horizon: '#a8201a', sky: '#5a0606', ground: '#2a0202' },
        sun: { color: '#ffd9a0', intensity: 3.1 },
        rim: { color: '#ffb02a', intensity: 1.5 },
        bounce: { color: '#8a1410', intensity: 0.6 },
    },
}

const hexToRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const rgbToHex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')

/** Colours mixed by weight (the weights add up to 1). Pure, for tests. */
export function mixHex(colors: string[], weights: number[]): string {
    const out = [0, 0, 0]
    colors.forEach((c, i) => hexToRgb(c).forEach((v, k) => { out[k] += v * weights[i] }))
    return rgbToHex(out)
}

/** The moods mixed by the backgrounds' weights. Pure, for tests. */
export function mixMoods(moods: Mood[], w: number[]): Mood {
    const num = (f: (m: Mood) => number) => moods.reduce((a, m, i) => a + f(m) * w[i], 0)
    const col = (f: (m: Mood) => string) => mixHex(moods.map(f), w)
    return {
        envIntensity: num((m) => m.envIntensity),
        env: { horizon: col((m) => m.env.horizon), sky: col((m) => m.env.sky), ground: col((m) => m.env.ground) },
        sun: { color: col((m) => m.sun.color), intensity: num((m) => m.sun.intensity) },
        rim: { color: col((m) => m.rim.color), intensity: num((m) => m.rim.intensity) },
        bounce: { color: col((m) => m.bounce.color), intensity: num((m) => m.bounce.intensity) },
    }
}

/** Writes a mood into the lighting's settings. Returns true when the environment colours changed. */
export function applyMood(settings: PlasticScene, m: Mood): boolean {
    settings.envIntensity = m.envIntensity
    settings.sun.color = m.sun.color
    settings.sun.intensity = m.sun.intensity
    settings.skyFill.color = m.rim.color
    settings.skyFill.intensity = m.rim.intensity
    settings.bounce.color = m.bounce.color
    settings.bounce.intensity = m.bounce.intensity
    const e = settings.env, changed = e.horizon !== m.env.horizon || e.sky !== m.env.sky || e.ground !== m.env.ground
    Object.assign(e, m.env)
    return changed
}

/** Debug panel: one folder per background, every value editable. */
export function addMoodsGui(parent: GUI, state: { on: boolean; envSteps: number }, onEnv: () => void) {
    const f = parent.addFolder('background moods (lights & reflections)').close()
    f.add(state, 'on').name('follow the backgrounds')
    f.add(state, 'envSteps', 1, 20, 1).name('reflection updates per crossfade')
    for (const [name, m] of Object.entries(MOODS)) {
        const g = f.addFolder(name).close()
        g.add(m, 'envIntensity', 0, 3, 0.01).name('reflection strength')
        g.addColor(m.env, 'horizon').name('reflection horizon').onChange(onEnv)
        g.addColor(m.env, 'sky').name('reflection sky').onChange(onEnv)
        g.addColor(m.env, 'ground').name('reflection ground').onChange(onEnv)
        g.addColor(m.sun, 'color').name('key colour')
        g.add(m.sun, 'intensity', 0, 10, 0.05).name('key strength')
        g.addColor(m.rim, 'color').name('rim colour')
        g.add(m.rim, 'intensity', 0, 4, 0.01).name('rim strength')
        g.addColor(m.bounce, 'color').name('bounce colour')
        g.add(m.bounce, 'intensity', 0, 4, 0.01).name('bounce strength')
    }
}
