// The part of axis-api (gobelins-axis/axis-api, plain JavaScript, no typings) the game uses.
// Reference: its README, the cabinet's documentation (axis-hub.netlify.app/documentation).
declare module 'axis-api' {
    type Handler = (event: any) => void
    interface Dispatcher {
        addEventListener(event: string, handler: Handler): void
        removeEventListener(event: string, handler: Handler): void
    }
    interface AlternativeController extends Dispatcher {
        readonly name: string
        readonly slot: number | null
        readonly isConnected: boolean
    }
    /** A cabinet joystick: 'joystick:move' { id, position: { x, y } }, 'joystick:quickmove' { id, direction }. */
    interface Joystick extends Dispatcher {
        readonly position: { x: number; y: number }
    }
    interface Axis extends Dispatcher {
        /** Electron's IPC renderer on the cabinet, null on a computer. */
        readonly ipcRenderer: unknown | null
        getAlternativeController(name: string): AlternativeController
        readonly joystick1: Joystick
        readonly joystick2: Joystick
        /** Emulates cabinet button `key` ("a", "x", "i", "s", "w") of group `id` (1 or 2) with keyboard keys (KeyboardEvent.key). */
        registerKeys(keyboardKeys: string | string[], key: string, id: number): Dispatcher
    }
    const axis: Axis
    export { axis as Axis }
    export default axis
}
