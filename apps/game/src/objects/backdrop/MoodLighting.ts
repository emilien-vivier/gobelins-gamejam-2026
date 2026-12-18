import * as THREE from 'three/webgpu'
import { Fn, If, pmremTexture, uniform, vec3 } from 'three/tsl'
import type GUI from 'lil-gui'
import StudioLighting from '@gob/plastic/StudioLighting'
import { lookFor } from '@gob/plastic/looks'
import type { PlasticScene } from '@gob/plastic/types'
import { BACKDROPS } from './DifficultyBackdrops'
import { addMoodsGui, applyMood, mixMoods, MOODS, type MoodName } from './moods'

/**
 * The scene's lighting: the studio lighting the tractor's look was tuned under (`@gob/plastic`),
 * whose lights and reflections follow the difficulty backgrounds (moods.ts). Every mood's PMREM
 * environment map (plus the base fallback) is pre-baked once at startup and blended continuously
 * in the shader via `scene.environmentNode`, so mode transitions trigger zero GPU rebuilds.
 */
export default class MoodLighting {
    public studio: StudioLighting
    /** Lights and reflections follow the difficulty backgrounds. */
    public moods = { on: true }

    private scene: THREE.Scene
    private settings: PlasticScene // the lighting's settings, which the moods drive
    private base: PlasticScene // as tuned for the tractor, for when the moods are off
    private wereOn = false
    private disposed = false

    private moodTargets: THREE.RenderTarget[] = []
    private moodNodes: ReturnType<typeof pmremTexture>[] = []
    private moodWeights = BACKDROPS.map((_, i) => uniform(i === 0 ? 1 : 0))
    private baseTarget: THREE.RenderTarget | null = null
    private baseNode: ReturnType<typeof pmremTexture> | null = null
    private baseWeight = uniform(0)
    private moodTimers: Partial<Record<MoodName, number>> = {}

    constructor(scene: THREE.Scene, renderer: THREE.WebGPURenderer) {
        this.scene = scene
        this.settings = structuredClone(lookFor('VH_Tractor_A').scene)
        this.base = structuredClone(this.settings)
        this.studio = new StudioLighting(scene, renderer, this.settings, { width: 60, depth: 60 }, { autoEnv: false })
        this.studio.onEnvRebuild = () => this.rebakeAll()
        renderer.init().then(() => this.initEnvs())
    }

    /** Pre-bakes the 4 mood PMREMs and the base fallback once, then binds a uniform-weighted blend node. */
    private initEnvs() {
        if (this.disposed) return
        const softboxes = this.settings.env.softboxes
        this.moodTargets = BACKDROPS.map((b) => this.studio.bakeEnv({ ...MOODS[b.name].env, softboxes }))
        this.moodNodes = this.moodTargets.map((t) => pmremTexture(t.texture))
        this.baseTarget = this.studio.bakeEnv(this.base.env)
        this.baseNode = pmremTexture(this.baseTarget.texture)

        // Uniform-guarded branches (same pattern as DifficultyBackdrops): at rest only one PMREM is
        // sampled; during a slide only the two visible ones are sampled and blended smoothly.
        const moodNodes = this.moodNodes
        const moodWeights = this.moodWeights
        const baseNode = this.baseNode
        const baseWeight = this.baseWeight
        this.scene.environment = null
        this.scene.environmentNode = Fn(() => {
            const out = vec3(0).toVar()
            for (let i = 0; i < moodNodes.length; i++) {
                If(moodWeights[i].greaterThan(0), () => {
                    out.addAssign(moodNodes[i].mul(moodWeights[i]))
                })
            }
            If(baseWeight.greaterThan(0), () => {
                out.addAssign(baseNode.mul(baseWeight))
            })
            return out
        })()
    }

    /** Re-bakes a single mood's PMREM after a GUI colour edit (debounced). */
    private scheduleMoodRebake(name: MoodName) {
        clearTimeout(this.moodTimers[name])
        this.moodTimers[name] = window.setTimeout(() => {
            if (this.disposed || this.moodNodes.length === 0) return
            const index = BACKDROPS.findIndex((b) => b.name === name)
            if (index < 0) return
            const next = this.studio.bakeEnv({ ...MOODS[name].env, softboxes: this.settings.env.softboxes })
            this.moodNodes[index].value = next.texture
            this.moodTargets[index]?.dispose()
            this.moodTargets[index] = next
        }, 120)
    }

    /** Re-bakes every cached PMREM after shared studio env settings (`softboxes`, `envBlur`, base colours) change in the GUI. */
    private rebakeAll() {
        if (this.disposed || !this.baseNode) return
        if (!this.wereOn) this.base.env = { ...this.settings.env }
        else this.base.env.softboxes = this.settings.env.softboxes
        const softboxes = this.settings.env.softboxes

        const nextBase = this.studio.bakeEnv(this.base.env)
        this.baseNode.value = nextBase.texture
        this.baseTarget?.dispose()
        this.baseTarget = nextBase

        for (let i = 0; i < BACKDROPS.length; i++) {
            const next = this.studio.bakeEnv({ ...MOODS[BACKDROPS[i].name].env, softboxes })
            this.moodNodes[i].value = next.texture
            this.moodTargets[i]?.dispose()
            this.moodTargets[i] = next
        }
    }

    /** `weights`: each background's share of the screen; null when the moods do not apply (pink gradient or farm scene). */
    public update(weights: number[] | null) {
        if (!this.moods.on || !weights) {
            if (this.wereOn) {
                Object.assign(this.settings, structuredClone(this.base))
                this.studio.apply()
                this.wereOn = false
            }
            for (const w of this.moodWeights) w.value = 0
            this.baseWeight.value = 1
            return
        }
        this.wereOn = true
        const moods = BACKDROPS.map((b) => MOODS[b.name])
        applyMood(this.settings, mixMoods(moods, weights))
        this.studio.apply()
        for (let i = 0; i < this.moodWeights.length; i++) this.moodWeights[i].value = weights[i] ?? 0
        this.baseWeight.value = 0
    }

    public addGui(parent: GUI, backdropsFolder: GUI) {
        addMoodsGui(backdropsFolder, this.moods, (name) => this.scheduleMoodRebake(name))
        this.studio.addGui(parent)
    }

    public dispose() {
        this.disposed = true
        for (const timer of Object.values(this.moodTimers)) clearTimeout(timer)
        for (const target of this.moodTargets) target.dispose()
        this.moodTargets = []
        this.baseTarget?.dispose()
        this.baseTarget = null
        this.scene.environmentNode = null
        this.studio.dispose()
    }
}
