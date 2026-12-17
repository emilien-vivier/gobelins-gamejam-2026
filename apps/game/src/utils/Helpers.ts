import GUI from 'lil-gui'
import EventEmitter from './EventEmitter'

// Debug panel (rule C7): always visible in dev (`pnpm start:game`), and in production builds only
// when the URL hash contains `debug` (e.g. /#debug). Press H to show / hide it. Emits 'toggle'
// so dev-only tools (the controller bar) show and hide with it.
export default class Helpers extends EventEmitter {
    public GUI: GUI
    public active: boolean

    constructor() {
        super()
        this.active = import.meta.env.DEV || window.location.hash.includes('debug')
        // On the right: the score sits top left on the game's screen.
        this.GUI = new GUI({ title: 'debug', closeFolders: true })
        this.GUI.show(this.active)

        window.addEventListener('hashchange', () => {
            if (window.location.hash.includes('debug')) this.show(true)
        })
        window.addEventListener('keydown', (event) => {
            if (event.key.toLowerCase() === 'h' && !(event.target instanceof HTMLInputElement)) this.show(this.GUI._hidden)
        })
    }

    public get visible() {
        return !this.GUI._hidden
    }

    public show(visible: boolean) {
        this.GUI.show(visible)
        this.trigger('toggle')
    }
}
