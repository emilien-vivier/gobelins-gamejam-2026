import { describe, expect, it } from 'vitest'
import { moveSelection, SCREEN_BUTTONS } from '../game/menu'

describe('menu selection', () => {
    it('opens on the first button', () => {
        expect(SCREEN_BUTTONS.menu[0]).toBe('JOUER')
        expect(SCREEN_BUTTONS.pause[0]).toBe('REPRENDRE')
    })
    it('down and right go to the next button, up and left back', () => {
        expect(moveSelection(0, 2, 'down')).toBe(1)
        expect(moveSelection(0, 2, 'right')).toBe(1)
        expect(moveSelection(1, 2, 'up')).toBe(0)
        expect(moveSelection(1, 2, 'left')).toBe(0)
    })
    it('stops at the ends', () => {
        expect(moveSelection(1, 2, 'down')).toBe(1)
        expect(moveSelection(0, 2, 'up')).toBe(0)
        expect(moveSelection(0, 0, 'down')).toBe(0)
    })
})
