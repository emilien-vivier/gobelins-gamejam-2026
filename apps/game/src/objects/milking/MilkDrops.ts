import * as THREE from 'three/webgpu'

// The milk drops: small unlit white spheres that leave the teat's tip, fly with a start speed and
// fall with gravity until they reach the milk's surface. Two kinds of spawns, same look:
// - the jet: 2 drops a frame while milk flows, falling straight down from the tip;
// - a burst (the rewards): `count` drops thrown upwards in every direction, like a fountain.
// Two implementations with the same rules: `MilkDropsCpu` (one mesh per drop, moved in JavaScript)
// and `MilkDropsGpu` (one instanced mesh, moved by a compute shader). See MilkDropsGpu.ts for why.

export const DROP_COLOR = '#fffdf7'
export const DROP_RADIUS = 0.025
export const DROP_GRAVITY = 8 // rig units per second squared

export interface MilkDrops {
    /** Everything drawn, added to the rig (the drops live in the rig's frame). */
    readonly object: THREE.Object3D
    /** Two jet drops from the tip (called each frame while the milk flows). */
    jet(tip: THREE.Vector3): void
    /** A burst of `count` drops from the tip, `speed` times as fast as the jet's, `size` times as big. */
    burst(tip: THREE.Vector3, count: number, speed: number, size: number): void
    /** Moves the drops; those below `surface` (the milk's, in the rig) are gone. */
    update(dt: number, surface: number): void
    dispose(): void
}

export const dropGeometry = () => new THREE.SphereGeometry(DROP_RADIUS, 8, 6)

/** A fixed pool of meshes, each moved on the CPU (the drops as they were). A full pool skips new drops. */
export class MilkDropsCpu implements MilkDrops {
    public readonly object = new THREE.Group()
    private drops: { mesh: THREE.Mesh; vx: number; vy: number; live: boolean }[] = []
    private geometry = dropGeometry()
    private material = new THREE.MeshBasicMaterial({ color: DROP_COLOR })

    constructor(capacity: number) {
        for (let i = 0; i < capacity; i++) {
            const mesh = new THREE.Mesh(this.geometry, this.material)
            mesh.visible = false
            this.object.add(mesh)
            this.drops.push({ mesh, vx: 0, vy: 0, live: false })
        }
    }

    private take() {
        const drop = this.drops.find((d) => !d.live)
        if (drop) { drop.live = true; drop.mesh.visible = true }
        return drop
    }

    public jet(tip: THREE.Vector3) {
        for (let n = 0; n < 2; n++) {
            const drop = this.take()
            if (!drop) break
            drop.mesh.position.set(tip.x + (Math.random() - 0.5) * 0.06, tip.y, (Math.random() - 0.5) * 0.06)
            drop.mesh.scale.setScalar(1)
            drop.vx = (Math.random() - 0.5) * 0.6
            drop.vy = -(0.6 + Math.random() * 1)
        }
    }

    public burst(tip: THREE.Vector3, count: number, speed: number, size: number) {
        for (let n = 0; n < count; n++) {
            const drop = this.take()
            if (!drop) break
            const angle = Math.random() * Math.PI * 2
            drop.mesh.position.set(tip.x, tip.y, 0)
            drop.mesh.scale.setScalar(size * (0.6 + Math.random() * 0.8))
            drop.vx = Math.cos(angle) * (0.4 + Math.random() * 0.8) * speed
            drop.vy = (0.6 + Math.random() * 1.2) * speed // upwards first, a fountain, then falls
        }
    }

    public update(dt: number, surface: number) {
        for (const drop of this.drops) {
            if (!drop.live) continue
            drop.vy -= DROP_GRAVITY * dt
            drop.mesh.position.x += drop.vx * dt
            drop.mesh.position.y += drop.vy * dt
            if (drop.mesh.position.y < surface) {
                drop.live = false
                drop.mesh.visible = false
            }
        }
    }

    public dispose() {
        this.object.removeFromParent()
        this.geometry.dispose()
        this.material.dispose()
    }
}
