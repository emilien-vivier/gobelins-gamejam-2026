import * as THREE from 'three/webgpu'
import type Experience from '../Experience'
import World from '../classes/World'
import { TERRAIN_CONFIG } from '../common/terrainConfig'

export default class TerrainWorld extends World {
    private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardNodeMaterial>
    private light: THREE.DirectionalLight

    constructor(experience: Experience) {
        super()
        const scene = experience.scene

        // Nearest filtering keeps the grass/dirt/spawn tiles crisp instead of blurring them together.
        const texture = experience.ressources.items.terrainMap as THREE.Texture
        texture.colorSpace = THREE.SRGBColorSpace
        texture.magFilter = THREE.NearestFilter
        texture.minFilter = THREE.NearestFilter

        this.ground = new THREE.Mesh(
            new THREE.PlaneGeometry(TERRAIN_CONFIG.width, TERRAIN_CONFIG.depth),
            new THREE.MeshStandardNodeMaterial({ map: texture, roughness: 0.9 }),
        )
        this.ground.rotation.x = -Math.PI / 2
        this.ground.receiveShadow = true
        scene.add(this.ground)

        const ambient = new THREE.AmbientLight('#ffffff', 0.6)
        this.light = new THREE.DirectionalLight('#ffffff', 1.5)
        this.light.position.set(4, 6, 3)
        this.light.castShadow = true
        scene.add(ambient, this.light)
    }

    dispose() {
        this.disposeObject(this.ground)
        this.light.removeFromParent()
    }
}
