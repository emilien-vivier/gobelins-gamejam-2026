import { CFG } from './config'
import { endHalf, pointKind, TUTORIAL, type GameEvent, type State } from './logic'
import { JUICY, PointsFlyers, StressFrame } from './juicy'
import type Scene from './scene'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

/** What to do now, next to the target zone. */
export function zoneLabel(S: State): [string, string] {
    const press = '#b8860b', release = '#2b9a5b', Z = S.zone
    const kind = pointKind(Z)
    if (!kind) return Math.abs(S.pos - Z.end) < endHalf(Z) ? ['LET GO', release] : ['↓ SLIDE, STAY PRESSED', press]
    if (kind === 'click' && Z.stage === 1 && S.squeezed) {
        return Math.abs(S.pos - Z.end) < Z.half ? ['LET GO, CLICK AGAIN', release] : ['↓ SLIDE, STAY PRESSED', press]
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

// DOM overlay: the score (top left), the juicy +N and combos, the stress frame, the zone's label and
// short messages. No title or end screen (Émilien, 2026-12-15), and none of the earlier counters
// (time, lives, nervous cow bar, last game line: removed, Émilien 2026-12-16). Nothing here takes clicks.
export class Hud {
    private el = {
        tutorial: $('tutorial'), label: $('zoneLabel'), floats: $('floats'),
    }
    private flyers = new PointsFlyers($('juicy'), $('score'))
    private stress = new StressFrame($('stress'))

    /** A new game: nothing left flying, the score back to 0. */
    reset() {
        this.flyers.reset()
    }

    update(S: State, scene: Scene, events: GameEvent[], dt: number) {
        const e = this.el
        for (const ev of events) {
            if (ev.type === 'zoneHit' && ev.points > 0) {
                const p = scene.pointScreen(ev.at)
                this.flyers.add(ev.points, p.x, p.y)
                if (ev.combo >= JUICY.comboFrom) this.flyers.combo(ev.combo, p.x, p.y)
            }
        }
        this.flyers.update(dt, S.score)
        this.stress.update(dt, S.phase === 'play' ? S.stress / CFG.stress.limit : 0)

        // label of the target box
        const showZone = S.phase === 'play' || S.phase === 'intro' || S.phase === 'tutorial'
        e.label.hidden = !showZone
        if (showZone) {
            const p = scene.zoneScreen(S)
            e.label.style.transform = `translate(${p.x - 14}px, ${p.y}px) translate(-100%, -50%)`
            const [text, color] = zoneLabel(S)
            e.label.textContent = text
            e.label.style.color = color
        }

        // short messages (a failure's reason, the tutorial's TRY AGAIN / WELL DONE)
        e.floats.innerHTML = S.floats
            .map((f) => `<div style="opacity:${Math.min(1, f.life * 2)};color:${f.good ? '#2b9a5b' : '#ff5a4f'};transform:translateY(${-(0.9 - f.life) * 60}px)">${f.text}</div>`)
            .join('')

        // The tutorial's step, at the top: what this move is called, and how many are left.
        const step = TUTORIAL[S.tutorial]
        e.tutorial.hidden = S.phase !== 'tutorial' || !step
        if (step) e.tutorial.textContent = `Try each move once · ${S.tutorial + 1}/${TUTORIAL.length} · ${step.name}`
    }
}
