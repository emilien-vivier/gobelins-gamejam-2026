// The Axis cabinet's buttons and joysticks (Émilien, 2026-12-17), with a keyboard stand-in for every
// one of them, so the game can be played and tested on a computer (axis-api only emulates the
// joysticks with a gamepad). One place says which key stands for what: CABINET_KEYS.
// The named export: Vite's build does not unwrap the UMD bundle's default export (as in PR 44).
import { Axis } from 'axis-api'
import EventEmitter from './EventEmitter'
import type { Direction } from '../game/menu'

export type ButtonKey = 'a' | 'x' | 'i' | 's' | 'w'

/**
 * The keyboard stand-ins (KeyboardEvent.key; letters both cases). Claude's choice, to confirm:
 * they avoid the game's own keys (Space = squeeze, H = debug panel, P = pause, T = onboarding).
 * The Home button is Escape (axis-api's own stand-in).
 */
export const CABINET_KEYS = {
    buttons: {
        1: { a: ['Enter'], x: ['x', 'X'], i: ['c', 'C'], s: ['v', 'V'], w: ['b', 'B'] },
        2: { a: ['1'], x: ['2'], i: ['3'], s: ['4'], w: ['5'] },
    } as Record<1 | 2, Record<ButtonKey, string[]>>,
    joysticks: {
        1: { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' },
        2: { i: 'up', k: 'down', j: 'left', l: 'right', I: 'up', K: 'down', J: 'left', L: 'right' },
    } as Record<1 | 2, Record<string, Direction>>,
}

/**
 * Events: 'button' (key, id) when a cabinet button is pressed, 'move' (id, direction) for a joystick
 * pushed to its edge (axis-api's "quickmove", repeated while held), from the cabinet or the keyboard.
 */
export default class CabinetInput extends EventEmitter {
    constructor() {
        super()
        // Buttons: axis-api reads the cabinet and the keys registered here alike.
        for (const id of [1, 2] as const) {
            for (const [key, keys] of Object.entries(CABINET_KEYS.buttons[id])) Axis.registerKeys(keys, key, id)
        }
        Axis.addEventListener('keydown', (e: { key: ButtonKey; id: number }) => this.trigger('button', [e.key, e.id]))
        Axis.joystick1.addEventListener('joystick:quickmove', (e: { direction: Direction }) => this.trigger('move', [1, e.direction]))
        Axis.joystick2.addEventListener('joystick:quickmove', (e: { direction: Direction }) => this.trigger('move', [2, e.direction]))
        // Joysticks: the keyboard stands in by hand (held keys repeat, as the joystick's quickmove does).
        window.addEventListener('keydown', (event) => {
            if (event.target instanceof HTMLInputElement) return
            for (const id of [1, 2] as const) {
                const direction = CABINET_KEYS.joysticks[id][event.key]
                if (direction) this.trigger('move', [id, direction])
            }
        })
    }
}
