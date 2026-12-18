// The named export: Vite's build does not unwrap the UMD bundle's default export ("__esModule").
import { Axis } from 'axis-api'
import EventEmitter from './EventEmitter'
import { CONTROLLER_CONFIG } from '../common/gameConfig'
import { fieldsToLine } from '../game/serialProtocol'

// The Axis arcade cabinet (Gobelins), through its axis-api library (gobelins-axis/axis-api,
// documented at axis-hub.netlify.app/documentation). On the cabinet, an Electron launcher loads the
// game's URL full screen and hands axis-api its IPC link when the page has loaded; on a computer,
// axis-api is there but nothing is connected, so the game plays as before (mouse, Space, Web Serial).
//
// What the cabinet changes for the game:
// - The ring controller: the launcher opens every USB board itself (ping / ready handshake at
//   115200 baud, as our firmware does), so the page cannot open the port with Web Serial. The
//   board's lines arrive as axis-api "alternative" messages instead; they are rebuilt here into the
//   same text lines and fed to the same reader (game/serialProtocol.ts).
// - The Home button: axis-api shows its own "quit?" overlay; the game holds still behind it.
// - Sleep: the launcher puts the cabinet to sleep after a while without input; the game holds still.
//
// Events: 'machine' (the page runs on the cabinet), 'hold' (on: boolean), 'controller'
// (connected: boolean, name), 'line' (text line), 'other' (name of a board that is not ours).

type AxisFields = Record<string, string>

export default class Cabinet extends EventEmitter {
    /** True once the launcher connected axis-api: the page runs on the cabinet. */
    public machine = false
    /** The ring controller's name while the launcher has it connected (it may connect before the game listens). */
    public controller: string | null = null
    private holds = { exit: false, sleep: false }

    constructor() {
        super()
        // The launcher connects axis-api on DOMContentLoaded, which comes after this module runs
        // (the page is still "interactive" then): check once it has fired, and again at "load".
        if (document.readyState === 'complete') this.detect()
        else {
            document.addEventListener('DOMContentLoaded', () => this.detect())
            addEventListener('load', () => this.detect())
        }

        Axis.addEventListener('exit:attempted', () => this.hold('exit', true))
        Axis.addEventListener('exit:canceled', () => this.hold('exit', false))
        Axis.addEventListener('sleep', () => this.hold('sleep', true))
        Axis.addEventListener('awake', () => this.hold('sleep', false))

        // Any board the launcher accepts, ours or not: says so, so a wrong name shows on screen.
        Axis.addEventListener('alternative:connected', (e: { name: string; slot: number }) => {
            console.info(`[cabinet] controller "${e.name}" connected (slot ${e.slot})`)
            if (e.name !== CONTROLLER_CONFIG.cabinetName) this.trigger('other', [e.name])
        })
        Axis.addEventListener('alternative:disconnected', (e: { name: string }) => console.info(`[cabinet] controller "${e.name}" disconnected`))

        // Listeners survive unplug and replug: the controller is found by the name it announces.
        const controller = Axis.getAlternativeController(CONTROLLER_CONFIG.cabinetName)
        controller.addEventListener('connected', () => { this.controller = controller.name; this.trigger('controller', [true, controller.name]) })
        controller.addEventListener('disconnected', () => { this.controller = null; this.trigger('controller', [false, controller.name]) })
        controller.addEventListener('message', (e: { data: AxisFields }) => this.trigger('line', [fieldsToLine(e.data)]))
    }

    get held() { return this.holds.exit || this.holds.sleep }

    private detect() {
        if (this.machine || Axis.ipcRenderer === null) return
        this.machine = true
        // The system cursor would sit in the middle of the screen: nothing points on the cabinet.
        document.documentElement.classList.add('cabinet')
        console.info(`[cabinet] on the Axis cabinet, waiting for the controller "${CONTROLLER_CONFIG.cabinetName}"`)
        this.trigger('machine')
    }

    private hold(reason: keyof Cabinet['holds'], on: boolean) {
        const was = this.held
        this.holds[reason] = on
        if (this.held !== was) this.trigger('hold', [this.held])
    }
}
