import * as THREE from 'three/webgpu'
import type GUI from 'lil-gui'
import type Piece from '../../classes/Piece'

/**
 * The farm behind the cow: meadow-green ground, a row of PR_Fence_A and the farmhouse EN_House_A.
 * Shown only when the pink studio background is off.
 */
export default class Scenery {
    public group = new THREE.Group()

    // Visual values (dev rule C6), each with a GUI control (C7).
    public params = {
        groundColor: '#6f8436', // the meadow's grass colour, unlit like a painted ground
        houseX: -9,
        houseZ: -16,
    }
    // The fence row; set at start.
    public fenceAt = { x: 0, z: -3.5, count: 5, spacing: 2.4 }

    private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
    private house: THREE.Object3D

    constructor(fence: Piece, house: Piece) {
        this.ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: this.params.groundColor }))
        this.ground.rotation.x = -Math.PI / 2
        this.group.add(this.ground)

        const { x, z, count, spacing } = this.fenceAt
        for (let i = 0; i < count; i++) {
            const object = i === 0 ? fence.object : fence.object.clone()
            object.position.set(x + (i - (count - 1) / 2) * spacing, 0, z)
            this.group.add(object)
        }

        this.house = house.object
        this.house.position.set(this.params.houseX, 0, this.params.houseZ)
        this.group.add(this.house)
    }

    public addGui(parent: GUI) {
        const folder = parent.addFolder('scenery')
        folder.addColor(this.params, 'groundColor').name('ground colour').onChange((hex: string) => this.ground.material.color.set(hex))
        folder.add(this.params, 'houseX', -30, 30, 0.1).name('house x').onChange((x: number) => this.house.position.setX(x))
        folder.add(this.params, 'houseZ', -40, 0, 0.1).name('house z').onChange((z: number) => this.house.position.setZ(z))
        return folder
    }
}
