import * as THREE from 'three/webgpu'
import Sizes from './utils/Sizes'
import Time from './utils/Time'
import Helpers from './utils/Helpers'
import Camera from './utils/Camera'
import Renderer from './utils/Renderer'
import Ressources from './utils/Ressources'
import Cabinet from './utils/Cabinet'
import sources from './common/sources'
import type World from './classes/World'

/** Builds the world once the assets are loaded and the renderer is ready. */
export type WorldFactory = (experience: Experience) => World

export default class Experience {
    public canvas: HTMLCanvasElement
    public scene = new THREE.Scene()
    public sizes = new Sizes()
    public time = new Time()
    public helpers = new Helpers()
    /** The Axis arcade cabinet (inputs, Home and sleep); idle on a computer. Made now: the launcher looks for axis-api as the page loads. */
    public cabinet = new Cabinet()
    public camera: Camera
    public renderer: Renderer
    public ressources: Ressources
    public world: World | null = null

    /** `createWorld`: the game (GameWorld) or the zone storybook (StorybookWorld), on the same scene. */
    constructor(canvas: HTMLCanvasElement, createWorld: WorldFactory) {
        this.canvas = canvas

        this.camera = new Camera(this)
        this.renderer = new Renderer(this)
        this.ressources = new Ressources(sources)

        this.sizes.on('resize', () => this.resize())
        this.time.on('tick', () => this.update())

        // The lighting builds its environment map on the GPU, so the world waits for the renderer too.
        const loaded = new Promise<void>((resolve) => this.ressources.on('ready', () => resolve()))
        void Promise.all([loaded, this.renderer.ready]).then(() => {
            this.world = createWorld(this)
            this.renderer.instance.setAnimationLoop(() => this.time.tick())
        })
        this.ressources.startLoading()
    }

    private resize() {
        this.camera.resize()
        this.renderer.resize()
        this.world?.resize()
    }

    private update() {
        this.world?.update()
        this.renderer.update()
    }
}
