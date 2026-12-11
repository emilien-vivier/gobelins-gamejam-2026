import * as THREE from 'three/webgpu'
import { texture, uv } from 'three/tsl'
import type GUI from 'lil-gui'
import type Experience from '../Experience'
import World from '../classes/World'
import { TERRAIN_CONFIG } from '../common/terrainConfig'
import TerrainMask from '../objects/terrain/TerrainMask'
import GrassField from '../objects/grass/GrassField'
import StudioLighting from '@gob/plastic/StudioLighting'
import Tractor, { ASSET as TRACTOR_ASSET } from '../objects/tractor/Tractor'
import { lookFor } from '@gob/plastic/looks'

export default class TerrainWorld extends World {
    private experience: Experience
    private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>
    private lighting: StudioLighting
    private tractor: Tractor
    private plain: TerrainMask
    private shortGrass: TerrainMask
    private grass: GrassField
    private gui: GUI

    constructor(experience: Experience) {
        super()
        this.experience = experience
        const scene = experience.scene

        // Nearest filtering keeps the map's tiles crisp instead of blurring them together.
        const map = experience.ressources.items.terrainMap as THREE.Texture
        map.colorSpace = THREE.SRGBColorSpace
        map.magFilter = THREE.NearestFilter
        map.minFilter = THREE.NearestFilter

        // Grass covers every tile the terrain map paints in the plain colour.
        this.plain = new TerrainMask(map, {
            width: TERRAIN_CONFIG.width,
            depth: TERRAIN_CONFIG.depth,
            color: TERRAIN_CONFIG.plainColor,
            tolerance: TERRAIN_CONFIG.plainTolerance,
        })
        // Tiles painted in the short-grass colour get the same grass, with lower blades.
        this.shortGrass = new TerrainMask(map, {
            width: TERRAIN_CONFIG.width,
            depth: TERRAIN_CONFIG.depth,
            color: TERRAIN_CONFIG.shortGrassColor,
            tolerance: TERRAIN_CONFIG.shortGrassTolerance,
        })
        this.grass = new GrassField(experience, this.plain, [this.shortGrass])
        scene.add(this.grass)

        const groundMaterial = new THREE.MeshBasicNodeMaterial()
        groundMaterial.colorNode = this.grass.paintGround(texture(map, uv()).rgb)
        this.ground = new THREE.Mesh(new THREE.PlaneGeometry(TERRAIN_CONFIG.width, TERRAIN_CONFIG.depth), groundMaterial)
        this.ground.rotation.x = -Math.PI / 2
        this.ground.receiveShadow = true
        scene.add(this.ground)

        // The tractor is the first lit object. Its look file also holds the lighting it was
        // tuned under, so that lighting is the scene's (the grass and ground are unlit).
        // Placed at the centre for now: where it goes in the game is not decided yet.
        this.tractor = new Tractor(experience.ressources.items.tractor, lookFor(TRACTOR_ASSET))
        scene.add(this.tractor.model)
        this.lighting = new StudioLighting(scene, experience.renderer.instance, this.tractor.look.config.scene, TERRAIN_CONFIG)
        this.lighting.setTarget(this.tractor.model.position)

        this.gui = this.setupGui(experience.helpers.GUI)
    }

    update() {
        this.grass.update(this.experience.time.delta * 0.001)
    }

    dispose() {
        this.disposeObject(this.ground)
        this.grass.dispose()
        this.plain.dispose()
        this.shortGrass.dispose()
        this.tractor.dispose()
        this.lighting.dispose()
        this.gui.destroy()
    }

    private setupGui(parent: GUI) {
        const folder = parent.addFolder('terrain')
        folder
            .add(this.plain, 'tolerance', 0, 255, 1)
            .name('plain colour tolerance')
            .onFinishChange(() => {
                this.plain.update()
                this.grass.scatter()
            })
        folder
            .add(this.shortGrass, 'tolerance', 0, 255, 1)
            .name('short grass colour tolerance')
            .onFinishChange(() => {
                this.shortGrass.update()
                this.grass.scatter()
            })

        const lights = this.lighting.addGui(folder)
        this.tractor.addGui(folder, () => {
            lights.controllersRecursive().forEach((controller) => controller.updateDisplay())
            this.lighting.apply()
            this.lighting.rebuildEnv()
        })
        return folder
    }
}
