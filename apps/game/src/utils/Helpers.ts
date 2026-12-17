import GUI from 'lil-gui'
import EventEmitter from './EventEmitter'

// Debug panel (rule C7): hidden at start, in dev too, so the screen shows only the game (Émilien,
// 2026-12-17); press H to show / hide it, or open the page with `debug` in its URL hash (e.g.
// /#debug). The zone storybook (a dev tool) still opens with it. Emits 'toggle' so dev-only tools (the controller bar) show and hide with it.
export default class Helpers extends EventEmitter {
    public GUI: GUI
    public active: boolean

    constructor() {
        super()
        this.active = import.meta.env.DEV || window.location.hash.includes('debug')
        // On the right, over the score (top right): it only shows for debugging.
        this.GUI = new GUI({ title: 'debug', closeFolders: true })
        this.GUI.show(window.location.hash.includes('debug') || (import.meta.env.DEV && window.location.pathname.startsWith('/storybook')))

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
