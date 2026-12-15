import { CFG } from './config'
import { comboMultiplier, endHalf, isNeutral, pointKind, type State } from './logic'
import type Scene from './scene'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

/** What to do now, next to the target zone. */
export function zoneLabel(S: State): [string, string] {
    const press = '#b8860b', release = '#2b9a5b', Z = S.zone
    if (S.phase === 'hold') return [`● HOLD FOR ROUND ${S.level + 2}`, press]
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

// DOM overlay: bars, counters, floating messages and the title / result screens.
export class Hud {
    private el = {
        timeBar: $('timeBar'), round: $('round'), score: $('score'), lives: $('lives'), combo: $('combo'),
        agit: $('agitFill'), center: $('center'), label: $('zoneLabel'), floats: $('floats'),
        warn: $('warn'), kick: $('kick'), msg: $('msg'),
    }
    private lastCenter = ''

    update(S: State, scene: Scene) {
        const e = this.el
        const tp = S.phase === 'play' || S.phase === 'result' ? S.timeLeft / S.time : S.phase === 'intro' ? 1 : 0
        e.timeBar.style.width = tp * 100 + '%'
        e.timeBar.style.background = tp < 0.3 ? '#ff5a4f' : '#ffc83d'
        e.round.textContent = 'ROUND ' + (S.level + 1)
        e.score.textContent = 'SCORE ' + S.score
        e.lives.textContent = '♥'.repeat(Math.max(0, S.lives)) + '♡'.repeat(Math.max(0, CFG.round.lives - S.lives))
        e.combo.textContent = 'COMBO ' + S.combo + '  ×' + comboMultiplier(S.combo).toFixed(2)
        e.combo.style.color = S.combo > 0 ? '#2b9a5b' : '#6b6a73'
        e.agit.style.width = Math.max(7, 100 * Math.min(1, S.agit)) + '%'
        e.agit.style.background = S.agit > 0.7 ? '#ff5a4f' : '#f2a7b4'

        // label of the target box
        const showZone = S.phase === 'play' || S.phase === 'intro' || S.phase === 'hold'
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

        // centre screens
        const html = this.screen(S)
        if (html !== this.lastCenter) { e.center.innerHTML = html; this.lastCenter = html }
        e.center.className = S.phase
    }

    private screen(S: State): string {
        switch (S.phase) {
            case 'idle':
            case 'over':
                return `<h1>${S.phase === 'idle' ? 'MILKING' : 'END OF MILKING'}</h1>` +
                    (S.phase === 'over' ? `<p class="big">Score ${S.score} · best ${S.best}</p>` : '') +
                    `<p class="cta">Click to ${S.phase === 'idle' ? 'start' : 'play again'}</p>` +
                    `<p class="hint">Mouse = controller: height = hand position, held click (or Space) = pressure</p>` +
                    `<p class="hint">Move the hand into the zone, then press, before it fills up. Never press outside a zone. A clean run builds a combo.</p>` +
                    `<p class="hint">Zone with a tail: press on it, slide down, let go at the end. Two linked zones: press in both. Wide zone: stay pressed.</p>` +
                    `<p class="hint">When "!" flashes, a hoof is coming: be released when it lands.</p>`
            case 'intro':
                return `<h1 class="pop">MILK!</h1><p class="big">Press only inside the zones</p>`
            case 'result':
                return `<h1 style="color:${S.win ? '#2b9a5b' : '#ff5a4f'}">${S.win ? 'WELL MILKED!' : 'MISSED'}</h1><p class="big">${S.msg}</p>`
            case 'rest': {
                const ok = isNeutral(S)
                return `<div class="rest"><p class="big" style="color:${ok ? '#2b9a5b' : '#2b2a33'}">${ok ? 'Ready…' : 'Bring the ring up and release'}</p>` +
                    `<p class="hint">Round ${S.level + 1} · target ${S.target.toFixed(1)} · ${S.time.toFixed(1)} s</p></div>`
            }
            default:
                return ''
        }
    }
}
