import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import StudioLighting from '@gob/plastic/StudioLighting'
import { lookFor } from '@gob/plastic/looks'
import type { PlasticScene } from '@gob/plastic/types'
import { BACKDROPS } from './DifficultyBackdrops'
import { addMoodsGui, applyMood, mixMoods, MOODS } from './moods'

/**
 * The scene's lighting: the studio lighting the tractor's look was tuned under (`@gob/plastic`),
 * whose lights and reflections follow the difficulty backgrounds (moods.ts). Lights follow the
 * backgrounds every frame; the reflections (an environment map, costly to rebuild) in
 * `moods.envSteps` steps per transition.
 */
export default class MoodLighting {
    public studio: StudioLighting
    /** Lights and reflections follow the difficulty backgrounds. */
    public moods = { on: true, envSteps: 6 }

    private settings: PlasticScene // the lighting's settings, which the moods drive
    private base: PlasticScene // as tuned for the tractor, for when the moods are off
    private wereOn = false
    private envDirty = true

    constructor(scene: THREE.Scene, renderer: THREE.WebGPURenderer) {
        this.settings = structuredClone(lookFor('VH_Tractor_A').scene)
        this.base = structuredClone(this.settings)
        this.studio = new StudioLighting(scene, renderer, this.settings, { width: 60, depth: 60 })
    }

    /** `weights`: each background's share of the screen; null when the moods do not apply (pink gradient or farm scene). */
    public update(weights: number[] | null) {
        if (!this.moods.on || !weights) {
            if (this.wereOn) {
                Object.assign(this.settings, structuredClone(this.base))
                this.studio.apply()
                this.studio.rebuildEnv()
                this.wereOn = false
                this.envDirty = true
            }
            return
        }
        this.wereOn = true
        const moods = BACKDROPS.map((b) => MOODS[b.name])
        const mood = mixMoods(moods, weights)
        const steps = Math.max(1, Math.round(this.moods.envSteps))
        const stepped = weights.map((w) => Math.round(w * steps) / steps), total = stepped.reduce((a, b) => a + b, 0) || 1
        mood.env = mixMoods(moods, stepped.map((w) => w / total)).env
        if (applyMood(this.settings, mood) || this.envDirty) {
            this.studio.rebuildEnv()
            this.envDirty = false
        }
        this.studio.apply()
    }

    public addGui(parent: GUI, backdropsFolder: GUI) {
        addMoodsGui(backdropsFolder, this.moods, () => { this.envDirty = true })
        this.studio.addGui(parent)
    }
}
