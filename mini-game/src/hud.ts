import { CFG } from './config'
import { comboMultiplier, endHalf, pointKind, tierAt, TIERS, TUTORIAL, type State } from './logic'
import type Scene from './scene'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
/** Seconds as m:ss. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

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

// DOM overlay: counters, the zone's label and floating messages. No title or end screen (Émilien,
// 2026-12-15): a game starts at once and starts again when the last life is lost. Nothing here takes clicks.
export class Hud {
    private el = {
        time: $('time'), score: $('score'), lives: $('lives'), combo: $('combo'),
        agit: $('agitFill'), last: $('last'), tutorial: $('tutorial'), label: $('zoneLabel'), floats: $('floats'),
        warn: $('warn'), kick: $('kick'), msg: $('msg'),
    }
    /** One discrete line about the last game (score, time, where its log went), instead of an end screen. */
    lastGame = ''

    update(S: State, scene: Scene) {
        const e = this.el
        // The tier's name, discreet: Easy, Medium, Hard, Milkmaid (Émilien's sheet); the level within it.
        e.time.textContent = clock(S.elapsed) + ' · ' + TIERS[tierAt(S.level)] + ' · ' + (S.level + 1)
        e.score.textContent = 'SCORE ' + S.score
        e.lives.textContent = '♥'.repeat(Math.max(0, S.lives)) + '♡'.repeat(Math.max(0, CFG.endless.lives - S.lives))
        e.combo.textContent = 'COMBO ' + S.combo + '  ×' + comboMultiplier(S.combo).toFixed(2)
        e.combo.style.color = S.combo > 0 ? '#2b9a5b' : '#6b6a73'
        e.agit.style.width = Math.max(7, 100 * Math.min(1, S.agit)) + '%'
        e.agit.style.background = S.agit > 0.7 ? '#ff5a4f' : '#f2a7b4'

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

        // floating messages
        e.floats.innerHTML = S.floats
            .map((f) => `<div style="opacity:${Math.min(1, f.life * 2)};color:${f.good ? '#2b9a5b' : '#ff5a4f'};transform:translateY(${-(0.9 - f.life) * 60}px)">${f.text}</div>`)
            .join('')
        e.msg.textContent = S.msgLife > 0 && S.phase === 'play' ? S.msg : ''

        // hoof
        e.warn.hidden = !(S.phase === 'play' && S.kick === 1)
        e.kick.hidden = !(S.phase === 'play' && S.kick === 2)

        e.last.textContent = this.lastGame
        // The tutorial's step, at the top: what this move is called, and how many are left.
        const step = TUTORIAL[S.tutorial]
        e.tutorial.hidden = S.phase !== 'tutorial' || !step
        if (step) e.tutorial.textContent = `Try each move once · ${S.tutorial + 1}/${TUTORIAL.length} · ${step.name}`
    }
}
