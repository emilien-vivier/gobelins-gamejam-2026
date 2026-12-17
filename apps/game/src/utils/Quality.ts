import type * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import type PlasticGrain from '@gob/plastic/PlasticGrain'
import type PlasticLook from '@gob/plastic/PlasticLook'
import type Renderer from './Renderer'
import FrameWatch from './FrameWatch'
import { QUALITY_CONFIG, type QualityLevel } from '../common/gameConfig'

const ORDER: QualityLevel[] = ['high', 'medium', 'low']

/**
 * Render quality, so the game runs on weaker machines (performance audit, 2026-12-17). Each level
 * (QUALITY_CONFIG.levels) sets four things, the costliest first: the pixel ratio cap, the plastic
 * grain, the clearcoat of the looks that have one, the sun's shadow map size. The adaptive mode
 * steps down a level when the frames are slow (FrameWatch) and never back up. Each switch can also
 * be flipped by hand in the debug panel ("quality"), to compare.
 */
export default class Quality {
    public level: QualityLevel = 'high'
    /** What is applied now: the level's values, then any hand edit from the debug panel. */
    public current = { ...QUALITY_CONFIG.levels.high }

    private watch = new FrameWatch(QUALITY_CONFIG)
    private coatLooks: PlasticLook[]
    private gui?: GUI
    private renderer: Renderer
    private sun: THREE.DirectionalLight
    private grain: PlasticGrain

    constructor(renderer: Renderer, sun: THREE.DirectionalLight, grain: PlasticGrain, looks: PlasticLook[]) {
        this.renderer = renderer
        this.sun = sun
        this.grain = grain
        // Only the looks tuned with a clearcoat (not "cheap") can drop it.
        this.coatLooks = looks.filter((look) => !look.config.global.cheap)
        const forced = new URLSearchParams(location.search).get('quality')
        if (forced && forced in QUALITY_CONFIG.levels) {
            QUALITY_CONFIG.adaptive = false
            this.setLevel(forced as QualityLevel)
        } else this.setLevel('high')
    }

    public setLevel(level: QualityLevel) {
        this.level = level
        Object.assign(this.current, QUALITY_CONFIG.levels[level])
        this.apply()
        console.info(`[quality] ${level}`)
    }

    /** Pushes `current` to the renderer, the grain, the looks and the shadow. */
    public apply() {
        const c = this.current
        if (this.renderer.params.maxPixelRatio !== c.maxPixelRatio) {
            this.renderer.params.maxPixelRatio = c.maxPixelRatio
            this.renderer.resize()
        }
        if (this.grain.settings.enabled !== c.grain) {
            this.grain.settings.enabled = c.grain
            this.grain.update()
        }
        for (const look of this.coatLooks) {
            if (look.config.global.cheap === !c.clearcoat) continue
            look.config.global.cheap = !c.clearcoat
            look.update()
        }
        this.sun.shadow.mapSize.set(c.shadowMapSize, c.shadowMapSize) // the shadow map follows on the next frame
        this.gui?.controllersRecursive().forEach((controller) => controller.updateDisplay())
    }

    /** Each frame, with the frame's duration in ms. */
    public update(frameMs: number) {
        if (!QUALITY_CONFIG.adaptive || !this.watch.add(frameMs)) return
        const next = ORDER[ORDER.indexOf(this.level) + 1]
        if (next) this.setLevel(next)
    }

    public addGui(parent: GUI) {
        const f = (this.gui = parent.addFolder('quality'))
        const apply = () => this.apply()
        f.add(QUALITY_CONFIG, 'adaptive').name('adaptive (steps down when slow)')
        f.add(QUALITY_CONFIG, 'targetMs', 8, 50, 0.5).name('slow above (ms per frame)')
        f.add(QUALITY_CONFIG, 'windowS', 0.5, 10, 0.5).name('averaged over (s)')
        f.add(this, 'level', ORDER).name('level').onChange((level: QualityLevel) => this.setLevel(level))
        f.add(this.current, 'maxPixelRatio', 0.5, 3, 0.25).name('max pixel ratio').onChange(apply)
        f.add(this.current, 'grain').name('plastic grain').onChange(apply)
        f.add(this.current, 'clearcoat').name('clearcoat (hand, rigged udder)').onChange(apply)
        f.add(this.current, 'shadowMapSize', [512, 1024, 2048, 4096]).name('shadow map size').onChange(apply)
        return f
    }
}
