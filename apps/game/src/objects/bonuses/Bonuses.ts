import type GUI from 'lil-gui'
import { BONUS_CONFIG } from '../../common/gameConfig'
import type { GameEvent, State } from '../../game/logic'
import { bonusFade, bonusLeft, createBonus, layerSpeed, resetBonus, scoreMultiplier, slowAmount, startBonus, stopBonus, updateBonus, type BonusEvent, type BonusKind } from '../../game/bonuses'
import type MilkingStation from '../milking/MilkingStation'
import type BonusSpiral from '../backdrop/BonusSpiral'
import type DifficultyBackdrops from '../backdrop/DifficultyBackdrops'
import type Camera from '../../utils/Camera'
import type GameAudio from '../../audio/GameAudio'

/** What the bonuses act on. */
export interface BonusTargets {
    station: MilkingStation
    spiral: BonusSpiral
    backdrops: DifficultyBackdrops
    camera: Camera
    audio: GameAudio
}

/**
 * The two bonuses (Émilien, 2026-12-17), 10 s each, one at a time (game/bonuses.ts runs the rules):
 * - x10: each validated zone scores ten times its points (logic's `scoreBoost`) and squirts a maximum
 *   of milk; the zone icon turns gold, glows, light particles rise round it.
 * - slow-mo: the storybook prototype, in the game: the zone timers, holds and the difficulty clock
 *   slow down, the milk, the cow and the udder too, the hand keeps real time; a zoom with a punch,
 *   the milk drops streak, the sounds are muffled. The zone icon turns blue with the same particles.
 * Behind both, the slowly turning spiral in the bonus's colours. Looks are fields here (debug panel
 * folder "bonuses"); the rules' values are BONUS_CONFIG.
 */
export default class Bonuses {
    public B = createBonus()
    /**
     * Per bonus: the zone icon's colour, whether the spiral shows and its light and dark arms. The x10
     * bonus has Émilien's own background instead (public/backgrounds/x10.jpg, 2026-12-17), so no spiral.
     */
    public looks: Record<BonusKind, { icon: string; spiral: boolean; light: string; dark: string }> = {
        x10: { icon: '#ffc83d', spiral: false, light: '#fff3c4', dark: '#e0a21c' },
        slowmo: { icon: '#7cc4ff', spiral: true, light: '#dff1ff', dark: '#3a7fd0' },
    }
    private last: BonusKind = 'x10' // the colours stay on the bonus that just ended while it fades out
    private to: BonusTargets
    private pending: BonusEvent[] = [] // started from the debug panel, between two frames

    constructor(to: BonusTargets) {
        this.to = to
    }

    /** A new game: no bonus. */
    public reset() {
        resetBonus(this.B)
        this.pending = []
        this.show(0)
    }

    /**
     * The rules' time step for a real `dt`: slowed during slow-mo while playing (the hand keeps `dt`).
     * A title card or the tutorial keep their own pace: the bonus waits for them.
     */
    public rulesDt(S: State, dt: number) {
        return S.phase === 'play' ? dt * layerSpeed(slowAmount(this.B), BONUS_CONFIG.slowRules) : dt
    }

    /** Starts a bonus now (debug panel), unless one runs. */
    public start(kind: BonusKind) {
        startBonus(this.B, kind, this.pending)
    }

    public stop() {
        stopBonus(this.B, this.pending)
    }

    /**
     * After the rules ran this frame (`dt` real time). Earns a bonus from the combo, runs its clock,
     * applies its effects for the next frame. Returns what started and ended.
     */
    public update(S: State, events: GameEvent[], dt: number): BonusEvent[] {
        const C = BONUS_CONFIG, B = this.B, station = this.to.station
        // The hits of this frame were scored with the boost of the bonus running before them.
        if (B.kind === 'x10') {
            for (const e of events) {
                if (e.type !== 'zoneHit' || e.points <= 0) continue
                station.burst(C.milkBurst, C.milkSpeed, C.milkSize)
                S.jet = Math.max(S.jet, C.milkJet) // looks only: a longer jet
            }
        }
        const combos = events.flatMap((e) => (e.type === 'zoneHit' && e.points > 0 ? [e.combo] : []))
        const ev = [...this.pending, ...updateBonus(B, dt, S.phase === 'play', combos)]
        this.pending = []
        for (const e of ev) if (e.type === 'bonusStart' && e.kind === 'slowmo') this.to.camera.kick(C.slowPunch)
        S.scoreBoost = scoreMultiplier(B)
        this.show(dt)
        return ev
    }

    /** Pushes the bonus's looks to the icons, the spiral, the scene speeds, the camera and the sound. */
    private show(dt: number) {
        const C = BONUS_CONFIG, B = this.B, { station, spiral, camera, audio, backdrops } = this.to
        if (B.kind) this.last = B.kind
        const look = this.looks[this.last], fade = bonusFade(B), slow = slowAmount(B)
        station.icons.bonus.amount = fade
        station.icons.bonus.color = look.icon
        spiral.update(look.spiral ? fade : 0, look.light, look.dark, dt)
        // His x10 background comes down over the mode's, as a mode change does; after it, the mode's comes down again.
        backdrops.bonus = B.kind === 'x10' ? 'x10' : null
        station.speeds.world = layerSpeed(slow, C.slowWorld)
        station.speeds.udder = layerSpeed(slow, C.slowUdder)
        station.dropStreak = C.slowStreak * slow
        camera.slowZoom = C.slowZoom * slow
        audio.slowMo(slow, C.slowMuffle)
    }

    public addGui(parent: GUI) {
        const C = BONUS_CONFIG, folder = parent.addFolder('bonuses')
        folder.add({ go: () => this.start('x10') }, 'go').name('start x10 bonus')
        folder.add({ go: () => this.start('slowmo') }, 'go').name('start slow-mo bonus')
        folder.add({ go: () => this.stop() }, 'go').name('stop the bonus')
        // Read-only views of the running bonus, refreshed by listen().
        const B = this.B, view = { get kind() { return B.kind ?? 'none' }, get left() { return Math.round(bonusLeft(B) * 10) / 10 } }
        folder.add(view, 'kind').name('running (read only)').listen().disable()
        folder.add(view, 'left').name('seconds left (read only)').listen().disable()
        folder.add(C, 'on').name('bonuses on')
        folder.add(C, 'duration', 1, 30, 0.5).name('duration (s)')
        folder.add(C, 'earnEvery', 0, 60, 1).name('earned every N combo (0 = never)')
        folder.add(C, 'order', ['alternate', 'random'])
        folder.add(C, 'fadeIn', 0, 2, 0.01).name('fade in (s)')
        folder.add(C, 'fadeOut', 0, 3, 0.01).name('fade out (s)')

        const x10 = folder.addFolder('x10')
        x10.add(C, 'multiplier', 1, 20, 1).name('points multiplier')
        x10.add(C, 'milkBurst', 0, 200, 1).name('milk drops per zone')
        x10.add(C, 'milkSpeed', 0.2, 4, 0.05).name('milk speed')
        x10.add(C, 'milkSize', 0.2, 4, 0.05).name('milk drop size')
        x10.add(C, 'milkJet', 0, 3, 0.05).name('milk jet (s)')
        this.colorGui(x10, 'x10')

        const slow = folder.addFolder('slow-mo')
        slow.add(C, 'slowRules', 0.05, 1, 0.01).name('zone timers and holds speed')
        slow.add(C, 'slowWorld', 0.02, 1, 0.01).name('milk and cow speed')
        slow.add(C, 'slowUdder', 0.02, 1, 0.01).name('udder bounce speed')
        slow.add(C, 'slowEnter', 0.02, 1, 0.01).name('ease in (s)')
        slow.add(C, 'slowExit', 0.05, 3, 0.05).name('ease out (s)')
        slow.add(C, 'slowZoom', 0, 20, 0.1).name('zoom (field of view -°)')
        slow.add(C, 'slowPunch', 0, 3, 0.05).name('punch on entry')
        slow.add(C, 'slowStreak', 0, 0.5, 0.005).name('milk drop streak')
        slow.add(C, 'slowMuffle', 0, 5000, 10).name('muffle sounds: low-pass Hz (0 = off)')
        this.colorGui(slow, 'slowmo')

        const icons = this.to.station.icons, sparkle = folder.addFolder('icon glow and particles')
        sparkle.add(icons.bonus, 'glow', 0, 40, 0.5).name('icon glow (px)')
        sparkle.add(icons.sparkleLook, 'perSecond', 0, 120, 1).name('particles per second')
        sparkle.add(icons.sparkleLook, 'size', 0.5, 10, 0.1).name('particle size (px)')
        sparkle.add(icons.sparkleLook, 'life', 0.1, 4, 0.05).name('particle life (s)')
        sparkle.add(icons.sparkleLook, 'rise', -100, 200, 1).name('rise (px/s)')
        sparkle.add(icons.sparkleLook, 'spread', 0.2, 3, 0.01).name('spread (x ring radius)')
        sparkle.add(icons.sparkleLook, 'twinkle', 0, 12, 0.1).name('twinkles per second')
        this.to.spiral.addGui(folder)
        return folder
    }

    private colorGui(folder: GUI, kind: BonusKind) {
        const look = this.looks[kind]
        folder.addColor(look, 'icon').name('zone icon colour')
        folder.add(look, 'spiral').name('spiral background')
        folder.addColor(look, 'light').name('spiral light arms')
        folder.addColor(look, 'dark').name('spiral dark arms')
    }
}
