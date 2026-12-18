// The title, menu and pause screens' rules (Émilien, 2026-12-17), pure for tests: which button is
// selected after a joystick move. The screens themselves are in ui/Menu.ts.

export type Screen = 'title' | 'menu' | 'pause'

/** The buttons of each screen, in order; the first is selected when the screen opens (Émilien). */
export const SCREEN_BUTTONS = {
    title: [],
    menu: ['JOUER', 'CLASSEMENT'],
    pause: ['REPRENDRE', 'RETOUR AU MENU'],
} as const satisfies Record<Screen, readonly string[]>

export type Direction = 'left' | 'right' | 'up' | 'down'

/**
 * The selection after one joystick push: down or right goes to the next button, up or left to the
 * previous one; it stops at the ends (Claude's choice: no wrap, so a held joystick settles). Pure.
 */
export function moveSelection(selected: number, count: number, direction: Direction): number {
    if (count <= 0) return 0
    const step = direction === 'down' || direction === 'right' ? 1 : -1
    return Math.max(0, Math.min(count - 1, selected + step))
}
