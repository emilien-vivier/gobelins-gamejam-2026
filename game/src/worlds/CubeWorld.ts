import * as THREE from 'three/webgpu'
import type Experience from '../Experience'
import World from '../classes/World'

export default class CubeWorld extends World {
    private experience: Experience
    private cube: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardNodeMaterial>
    private light: THREE.DirectionalLight

    constructor(experience: Experience) {
        super()
        this.experience = experience
        const scene = experience.scene

        this.cube = new THREE.Mesh(
            new THREE.BoxGeometry(1, 1, 1),
            new THREE.MeshStandardNodeMaterial({ color: '#4f7cff', roughness: 0.4 }),
        )
        this.cube.castShadow = true
        scene.add(this.cube)

        const floor = new THREE.Mesh(
            new THREE.PlaneGeometry(10, 10),
            new THREE.MeshStandardNodeMaterial({ color: '#2a2d33', roughness: 0.9 }),
        )
        floor.rotation.x = -Math.PI / 2
        floor.position.y = -0.5
        floor.receiveShadow = true
        scene.add(floor)

        const ambient = new THREE.AmbientLight('#ffffff', 0.5)
        this.light = new THREE.DirectionalLight('#ffffff', 1.5)
        this.light.position.set(3, 4, 2)
        this.light.castShadow = true
        scene.add(ambient, this.light)

        const gui = experience.helpers.GUI
        const cubeFolder = gui.addFolder('cube')
        cubeFolder.addColor({ color: '#4f7cff' }, 'color').onChange((hex: string) => this.cube.material.color.set(hex))
    }

    update() {
        const { time } = this.experience
        this.cube.rotation.y += time.delta * 0.001
    }

    dispose() {
        this.disposeObject(this.cube)
        this.light.removeFromParent()
    }
}
