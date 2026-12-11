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
import { lookFor, lookNames } from '@gob/plastic/looks'
import PlasticLook from '@gob/plastic/PlasticLook'
import Paddocks from '../objects/paddock/Paddocks'
import type { PaddockLayout, PaddockParams } from '../objects/paddock/layout'
import Cows from '../objects/cow/Cows'
import { PADDOCK_CONFIG } from '../common/paddockConfig'

export default class TerrainWorld extends World {
    private experience: Experience
    private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>
    private lighting: StudioLighting
    private tractor: Tractor
    private plain: TerrainMask
    private shortGrass: TerrainMask
    private grass: GrassField
    private blueZones: TerrainMask
    private paddocks: Paddocks
    private tractorGui?: GUI
    private house: THREE.Object3D
    private cows: Cows
    private houseLook?: PlasticLook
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
        // The blue zones are the paddock and tractor slots, covered with the red area's short grass (Émilien, 2026-12-11).
        this.blueZones = new TerrainMask(map, {
            width: TERRAIN_CONFIG.width,
            depth: TERRAIN_CONFIG.depth,
            color: PADDOCK_CONFIG.zoneColor,
            tolerance: PADDOCK_CONFIG.zoneTolerance,
        })
        this.grass = new GrassField(experience, this.plain, [this.shortGrass, this.blueZones])
        scene.add(this.grass)

        const groundMaterial = new THREE.MeshBasicNodeMaterial()
        groundMaterial.colorNode = this.grass.paintGround(texture(map, uv()).rgb)
        this.ground = new THREE.Mesh(new THREE.PlaneGeometry(TERRAIN_CONFIG.width, TERRAIN_CONFIG.depth), groundMaterial)
        this.ground.rotation.x = -Math.PI / 2
        this.ground.receiveShadow = true
        scene.add(this.ground)

        // The tractor is the first lit object. Its look file also holds the lighting it was
        // tuned under, so that lighting is the scene's (the grass and ground are unlit).
        this.tractor = new Tractor(experience.ressources.items.tractor, lookFor(TRACTOR_ASSET))
        scene.add(this.tractor.model)
        this.lighting = new StudioLighting(scene, experience.renderer.instance, this.tractor.look.config.scene, TERRAIN_CONFIG)

        // The farmhouse, placed in a slot of its own, with its plastic look when it has a look file.
        const items = experience.ressources.items
        this.house = items.EN_House_A.scene as THREE.Object3D
        this.house.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            object.castShadow = true
            object.receiveShadow = true
        })
        if (lookNames.includes('EN_House_A')) {
            this.houseLook = new PlasticLook(structuredClone(lookFor('EN_House_A')))
            this.houseLook.apply(this.house)
        }
        scene.add(this.house)

        // Cows walk in the paddock; created before it, since each paddock layout respawns them.
        this.cows = new Cows(items.CH_Cow_A)
        scene.add(this.cows)

        // The map's blue zones are slots: one gets a fenced paddock, another the tractor, a third the house, at random (Émilien, 2026-12-11).
        this.paddocks = new Paddocks(
            { PR_Fence_A: items.PR_Fence_A, PR_Fence_B: items.PR_Fence_B },
            this.blueZones,
            experience.camera.instance,
            (layout, params) => this.placeModels(layout, params),
        )
        scene.add(this.paddocks)

        this.gui = this.setupGui(experience.helpers.GUI)
    }

    /** Puts the tractor and the house where the paddock layout says, and keeps the sun aimed at the tractor. */
    private placeModels(layout: PaddockLayout, params: PaddockParams) {
        this.placeCows(layout, params)
        this.house.visible = layout.house !== null
        if (layout.house) {
            this.house.position.set(layout.house.x, 0, layout.house.z)
            this.house.rotation.y = layout.house.rotation
        }

        const model = this.tractor.model
        model.visible = layout.tractor !== null
        if (layout.tractor) {
            model.position.set(layout.tractor.x, 0, layout.tractor.z)
            model.rotation.y = layout.tractor.rotation
        }
        this.lighting.setTarget(model.position)
        this.tractorGui?.controllersRecursive().forEach((controller) => controller.updateDisplay())
    }

    /** New cows inside the paddock's fences, keeping `fenceMargin` from the panels' inner faces. */
    private placeCows(layout: PaddockLayout, params: PaddockParams) {
        const paddock = layout.paddocks[0]
        if (!paddock) return this.cows.spawn(null, params.seed)
        const inset = params.panelDepth + this.cows.params.fenceMargin
        const halfX = Math.max(0, paddock.width / 2 - inset)
        const halfZ = Math.max(0, paddock.depth / 2 - inset)
        this.cows.spawn(
            { minX: paddock.centerX - halfX, maxX: paddock.centerX + halfX, minZ: paddock.centerZ - halfZ, maxZ: paddock.centerZ + halfZ },
            params.seed,
        )
    }

    update() {
        const dt = this.experience.time.delta * 0.001
        this.grass.update(dt)
        // Clamped, so a stalled tab doesn't teleport the cows when it resumes.
        this.cows.update(Math.min(dt, 0.1))
    }

    dispose() {
        this.disposeObject(this.ground)
        this.grass.dispose()
        this.plain.dispose()
        this.shortGrass.dispose()
        this.tractor.dispose()
        this.paddocks.dispose()
        this.cows.dispose()
        this.disposeObject(this.house)
        this.houseLook?.dispose()
        this.blueZones.dispose()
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

        folder
            .add(this.blueZones, 'tolerance', 0, 255, 1)
            .name('blue zone colour tolerance')
            .onFinishChange(() => {
                this.blueZones.update()
                this.grass.scatter()
                this.paddocks.build()
            })

        const lights = this.lighting.addGui(folder)
        const paddockGui = this.paddocks.addGui(folder)
        this.cows.addGui(paddockGui, () => this.paddocks.build())
        this.tractorGui = this.tractor.addGui(folder, () => {
            lights.controllersRecursive().forEach((controller) => controller.updateDisplay())
            this.lighting.apply()
            this.lighting.rebuildEnv()
        })
        return folder
    }
}
