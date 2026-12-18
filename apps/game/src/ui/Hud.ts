import type * as THREE from 'three/webgpu'
import { GAME_CONFIG } from '../common/gameConfig'
import { endHalf, near, pointKind, streakMultiplier, type GameEvent, type State } from '../game/logic'
import PointsFlyers from './PointsFlyers'
import StressFrame from './StressFrame'
import Onboarding from './Onboarding'
import type MilkingStation from '../objects/milking/MilkingStation'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

/** What to do now, next to the target zone: in the storybook only (not in the game, Émilien 2026-12-16). */
export function zoneLabel(S: State): [string, string] {
    const press = '#b8860b', release = '#2b9a5b', Z = S.zone
    const kind = pointKind(Z)
    if (!kind) return near(S, Z.end, endHalf(Z)) ? ['LET GO', release] : ['↓ SLIDE, STAY PRESSED', press]
    if (kind === 'click' && Z.stage === 1 && S.squeezed) {
        return near(S, Z.end, Z.half) ? ['LET GO, CLICK AGAIN', release] : ['↓ SLIDE, STAY PRESSED', press]
    }
    if (kind === 'hold') {
        if (Z.held > 0) return ['STAY PRESSED', press]
        if (Z.stage === 1) return ['↓ SLIDE, THEN HOLD', press]
        return ['● PRESS AND HOLD', press]
    }
    // Still pressed from before: it has to be a new press, inside the zone.
    if (S.squeezed) return ['LET GO', release]
    return ['● PRESS', press]
}

// DOM overlay: the score (top right), the juicy +N, the stress frame and short messages. No action
// word by the zone ("PRESS", "PRESS AND HOLD"...: removed, Émilien 2026-12-16; the storybook keeps it). No title or end screen (Émilien, 2026-12-15), and none of the earlier counters
// (time, lives, nervous cow bar, last game line: removed, Émilien 2026-12-16). Nothing here takes clicks.
export default class Hud {
    private el = {
        floats: $('floats'),
    }
    /** His onboarding clouds (Émilien, 2026-12-17): the move's word beside the zone. */
    public onboarding = new Onboarding($('juicy'))
    public flyers = new PointsFlyers($('juicy'), $('score'))
    private stress: StressFrame

    constructor(scene: THREE.Scene) {
        this.stress = new StressFrame(scene)
    }

    resize(width: number, height: number) {
        this.stress.resize(width, height)
    }

    /** A new game: nothing left flying, the score back to 0. */
    reset() {
        this.flyers.reset()
    }

    update(S: State, station: MilkingStation, events: GameEvent[], dt: number) {
        const e = this.el
        for (const ev of events) {
            if (ev.type === 'zoneHit' && ev.points > 0) {
                const p = station.pointScreen(ev.at)
                this.flyers.add(ev.points, p.x, p.y, ev.tier)
            }
        }
        this.flyers.update(dt, S.score, S.phase === 'play' || S.phase === 'title' ? streakMultiplier(S.streak) : 1)
        this.stress.update(dt, S.phase === 'play' || S.phase === 'title' ? S.stress / GAME_CONFIG.stress.limit : 0)

        // short messages (none left in the game since 2026-12-17: no failure or tutorial texts)
        e.floats.innerHTML = S.floats
            .map((f) => `<div style="opacity:${Math.min(1, f.life * 2)};color:${f.good ? '#2b9a5b' : '#ff5a4f'};transform:translateY(${-(0.9 - f.life) * 60}px)">${f.text}</div>`)
            .join('')

        this.onboarding.update(S, dt, (pos) => station.pointScreen(pos))
    }
}
