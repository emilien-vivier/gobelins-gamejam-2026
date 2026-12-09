import * as THREE from 'three/webgpu'
import { texture, uv } from 'three/tsl'
import type GUI from 'lil-gui'
import type Experience from '../Experience'
import World from '../classes/World'
import { TERRAIN_CONFIG } from '../common/terrainConfig'
import TerrainMask from '../objects/terrain/TerrainMask'
import GrassField from '../objects/grass/GrassField'

export default class TerrainWorld extends World {
    // Lights stay for future lit objects; the grass and painted ground are unlit (see GrassField).
    public lighting = {
        ambientColor: '#ffffff',
        ambientIntensity: 0.6,
        sunColor: '#ffffff',
        sunIntensity: 1.5,
        sunPosition: new THREE.Vector3(4, 6, 3),
    }

    private experience: Experience
    private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicNodeMaterial>
    private ambient: THREE.AmbientLight
    private sun: THREE.DirectionalLight
    private plain: TerrainMask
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
            softness: TERRAIN_CONFIG.plainSoftness,
        })
        this.grass = new GrassField(experience, this.plain)
        scene.add(this.grass)

        const groundMaterial = new THREE.MeshBasicNodeMaterial()
        groundMaterial.colorNode = this.grass.paintGround(texture(map, uv()).rgb)
        this.ground = new THREE.Mesh(new THREE.PlaneGeometry(TERRAIN_CONFIG.width, TERRAIN_CONFIG.depth), groundMaterial)
        this.ground.rotation.x = -Math.PI / 2
        this.ground.receiveShadow = true
        scene.add(this.ground)

        const { lighting } = this
        this.ambient = new THREE.AmbientLight(lighting.ambientColor, lighting.ambientIntensity)
        this.sun = new THREE.DirectionalLight(lighting.sunColor, lighting.sunIntensity)
        this.sun.position.copy(lighting.sunPosition)
        this.sun.castShadow = true
        scene.add(this.ambient, this.sun)

        this.gui = this.setupGui(experience.helpers.GUI)
    }

    update() {
        this.grass.update(this.experience.time.delta * 0.001)
    }

    dispose() {
        this.disposeObject(this.ground)
        this.grass.dispose()
        this.plain.dispose()
        this.ambient.removeFromParent()
        this.sun.removeFromParent()
        this.gui.destroy()
    }

    private setupGui(parent: GUI) {
        const folder = parent.addFolder('terrain')
        const rebuildPlain = () => {
            this.plain.update()
            this.grass.scatter()
        }
        folder.add(this.plain, 'tolerance', 0, 255, 1).name('plain colour tolerance').onFinishChange(rebuildPlain)
        folder.add(this.plain, 'softness', 0, 8, 1).name('plain edge softness (px)').onFinishChange(rebuildPlain)

        const lights = folder.addFolder('lights')
        const { lighting } = this
        lights.addColor(lighting, 'ambientColor').name('ambient colour').onChange((c: string) => this.ambient.color.set(c))
        lights.add(this.ambient, 'intensity', 0, 5, 0.01).name('ambient intensity')
        lights.addColor(lighting, 'sunColor').name('sun colour').onChange((c: string) => this.sun.color.set(c))
        lights.add(this.sun, 'intensity', 0, 10, 0.01).name('sun intensity')
        lights.add(this.sun.position, 'x', -20, 20, 0.1).name('sun x')
        lights.add(this.sun.position, 'y', 0, 20, 0.1).name('sun y')
        lights.add(this.sun.position, 'z', -20, 20, 0.1).name('sun z')
        return folder
    }
}
