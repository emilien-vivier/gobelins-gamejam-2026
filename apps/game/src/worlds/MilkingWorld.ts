import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import { addPlasticLookGui } from '@gob/plastic/lookGui'
import type Experience from '../Experience'
import World from '../classes/World'
import Piece from '../classes/Piece'
import { GAME_CONFIG } from '../common/gameConfig'
import type { GameEvent, State } from '../game/logic'
import Cow from '../objects/cow/Cow'
import Scenery from '../objects/scenery/Scenery'
import MilkingStation from '../objects/milking/MilkingStation'
import StudioBackdrop from '../objects/backdrop/StudioBackdrop'
import DifficultyBackdrops from '../objects/backdrop/DifficultyBackdrops'
import MoodLighting from '../objects/backdrop/MoodLighting'
import Input from '../utils/Input'
import Quality from '../utils/Quality'
import { NO_FX, type StageFx } from '../objects/rewards/Rewards'

/**
 * The milking scene, shared by the game (GameWorld) and the zone storybook (StorybookWorld): the
 * milking station (udder, teat, hand, milk), the cow and the farm behind it, or Émilien's pink
 * studio background with his backgrounds by difficulty, and the lighting that follows them.
 * Same art direction as the earlier game: the plastic look and studio lighting from
 * `@gob/plastic`, the post preset from `@gob/post`.
 *
 * A subclass runs the rules each frame, then calls `stage()` to show the state.
 */
export default class MilkingWorld extends World {
    public station: MilkingStation
    public backdrops = new DifficultyBackdrops() // Émilien's backgrounds by difficulty, over the studio gradient
    public input: Input
    public quality: Quality

    // Visual values (dev rule C6), each with a GUI control (C7).
    public params = {
        studioBackground: true, // pink gradient, without the cow, ground, fence and house
        hideCowUdder: true, // the cow's own modelled udder would cover the rigged one (first udder: always shown)
    }

    protected experience: Experience
    private cow: Cow
    private scenery: Scenery
    private studio = new StudioBackdrop()
    private lighting: MoodLighting
    private pieces: Piece[]
    private backgroundNode: THREE.Node

    constructor(experience: Experience) {
        super()
        this.experience = experience
        const scene = experience.scene, items = experience.ressources.items
        this.backgroundNode = this.backdrops.node(this.studio.node)

        this.lighting = new MoodLighting(scene, experience.renderer.instance)
        // No shadows (Émilien, 2026-12-17): the sun casts none and its shadow catcher stays hidden.
        this.lighting.studio.sun.castShadow = false
        this.lighting.studio.catcher.visible = false
        this.cow = new Cow(items.CH_Cow_A)
        scene.add(this.cow.model)

        // In this order in the "plastic looks" GUI folder.
        const piece = (name: string) => new Piece(name, items[name])
        const udder = piece('PR_Udder_A'), udderRigged = piece('PR_Udder_B'), teat = piece('PR_Teat_A')
        const ring = piece('PR_MilkRing_A'), bucket = piece('PR_MilkBucket_A'), hand = piece('CH_Hand_A')
        const fence = piece('PR_Fence_A'), house = piece('EN_House_A')
        this.pieces = [udder, udderRigged, teat, ring, bucket, hand, fence, house]

        this.station = new MilkingStation({ udder, udderRigged, teat, ring, bucket, hand }, experience.camera, experience.canvas, experience.renderer.instance)
        scene.add(this.station.rig, this.station.bucketGroup)
        this.scenery = new Scenery(fence, house)
        scene.add(this.scenery.group)

        // Render quality: the look as tuned, lowered by steps if the machine is slow.
        const looks = this.pieces.flatMap((p) => (p.look ? [p.look] : []))
        this.quality = new Quality(experience.renderer, this.station.grain, looks)

        this.input = new Input(experience.canvas, () => this.tubeScreenRange(), () => this.onPress(), experience.cabinet)
        this.layout()
    }

    /** A press on the controller (mouse, Space or the arcade ring). */
    protected onPress() { }

    /** Positions and visibility that depend on the layout values (called at start and from the GUI). */
    public layout() {
        const studio = this.params.studioBackground
        this.station.layout(studio)
        this.lighting.studio.setTarget(this.station.rig.position)
        for (const object of [this.cow.model, this.scenery.group]) object.visible = !studio
        this.experience.scene.backgroundNode = studio ? this.backgroundNode : null
        this.cow.hideUdder(this.params.hideCowUdder && this.station.hidesCowUdder)
    }

    /** Screen y (px) of the top and the tip of the hand's run: the mouse height maps onto it. */
    public tubeScreenRange(): [number, number] {
        this.experience.camera.frame(this.station.focus, this.params.studioBackground, 0)
        return this.station.tubeScreenRange()
    }

    /** Shows the game's state: backgrounds, lights, camera, cow and milking station. `fx`: the rewards' boosts (the game only). */
    protected stage(S: State, dt: number, events: GameEvent[], fx: StageFx = NO_FX, paused = false) {
        const camera = this.experience.camera, studio = this.params.studioBackground
        this.quality.update(this.experience.time.delta)
        this.backdrops.update(S.phase === 'tutorial' ? 0 : S.mode, dt)
        this.lighting.update(studio && this.backdrops.on ? this.backdrops.currentWeights() : null)
        for (const e of events) {
            if (e.type === 'zoneHit') camera.kick((e.perfect ? 0.8 : 0.5) * fx.kick)
            else if (e.type === 'stressUp') camera.kick(1.2)
        }
        this.station.react(events, fx.bounce)
        camera.calm = fx.calm
        camera.update(dt)
        camera.frame(this.station.focus, studio, paused ? 0 : S.shake + fx.shake)
        this.cow.update(dt, S.stress / GAME_CONFIG.stress.limit)
        this.station.update(S, dt)
    }

    /** The scene's GUI folders, after the subclass's own. */
    protected addSceneGui(parent: GUI) {
        const layout = () => this.layout()
        this.quality.addGui(parent)
        const background = parent.addFolder('background')
        background.add(this.params, 'studioBackground').name('pink studio background').onChange(layout)
        this.studio.addGui(background)
        this.backdrops.addGui(background)
        this.station.addGui(parent, layout)
        this.cow.addGui(parent).add(this.params, 'hideCowUdder').name('hide cow udder (rigged)').onChange(layout)
        this.scenery.addGui(parent)
        this.lighting.addGui(parent, background)
        this.input.addGui(parent)
        const looks = parent.addFolder('plastic looks')
        for (const p of this.pieces) if (p.look) addPlasticLookGui(looks.addFolder(p.name), p.look)
    }

    public resize() {
        // Nothing to refit: the camera and renderer follow the window (Experience), the overlays are in CSS pixels.
    }
}
