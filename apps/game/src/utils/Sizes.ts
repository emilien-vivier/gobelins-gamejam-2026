import EventEmitter from './EventEmitter'

export default class Sizes extends EventEmitter {
    public width = window.innerWidth
    public height = window.innerHeight
    /** The screen's own pixel ratio; the renderer caps it (Renderer.params.maxPixelRatio). */
    public pixelRatio = window.devicePixelRatio

    constructor() {
        super()

        window.addEventListener('resize', () => {
            this.width = window.innerWidth
            this.height = window.innerHeight
            this.pixelRatio = window.devicePixelRatio
            this.trigger('resize')
        })
    }
}
