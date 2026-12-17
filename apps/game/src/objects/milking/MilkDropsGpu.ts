import * as THREE from 'three/webgpu'
import { Fn, If, PI2, cos, float, hash, instanceIndex, instancedArray, positionLocal, uint, uniform, vec3, vec4 } from 'three/tsl'
import { DROP_COLOR, DROP_GRAVITY, dropGeometry, type MilkDrops } from './MilkDrops'

/**
 * The milk drops simulated on the GPU (GPGPU): positions and speeds live in GPU buffers, a compute
 * shader spawns and moves them, and one instanced mesh draws them all in a single draw call. The
 * CPU only sends a few numbers per spawn (where, how many, how fast, how big): no per-drop work in
 * JavaScript, no per-drop draw call. Same rules and same look as `MilkDropsCpu`.
 *
 * Slots are used in a ring: a spawn takes the next `count` slots, so with a pool much bigger than
 * the live drops, a slot is always dead when it is reused (`MilkDropsCpu` skips drops when full;
 * this one recycles the oldest instead). Works on WebGPU and on the WebGL 2 fallback (three.js
 * runs the compute shader with transform feedback there).
 *
 * Only the slots used since the drops last all fell are drawn (performance audit, 2026-12-17):
 * `object.count` follows the highest slot used, and once nothing has been spawned for longer than a
 * drop can live, every drop is gone, so the ring restarts at slot 0 and nothing is drawn. Before,
 * all the slots (1024 x 80 triangles) were drawn every frame, even with no milk.
 */
// Longer than any drop lives (the highest bursts fall back below the surface in about 2 s).
const DROP_MAX_LIFE = 4 // seconds
export class MilkDropsGpu implements MilkDrops {
    public readonly object: THREE.InstancedMesh
    private capacity: number
    private renderer: THREE.WebGPURenderer
    private cursor = 0
    private used = 0 // slots drawn: the highest used since the ring last restarted
    private idle = 0 // seconds since the last spawn
    private queue: { tip: THREE.Vector3; count: number; jet: boolean; speed: number; size: number }[] = []
    // Per-spawn values (set before each spawn dispatch).
    private start = uniform(0, 'uint')
    private count = uniform(0, 'uint')
    private seed = uniform(0, 'uint')
    private isJet = uniform(0)
    private tip = uniform(new THREE.Vector3())
    private speed = uniform(1)
    private size = uniform(1)
    // Per-frame values.
    private dt = uniform(0)
    private surface = uniform(0)
    private spawnNode: THREE.ComputeNode
    private moveNode: THREE.ComputeNode

    constructor(renderer: THREE.WebGPURenderer, capacity: number) {
        this.renderer = renderer
        this.capacity = capacity
        // xyz: position in the rig; w: 1 alive, 0 gone. Velocity: xy speed, z scale.
        const positions = instancedArray(capacity, 'vec4')
        const velocities = instancedArray(capacity, 'vec4')
        const n = uint(capacity)

        // Spawn: only the `count` slots from `start` (in the ring) are reset. Random numbers come
        // from a hash of the slot and a per-spawn seed: the same distributions as the CPU's Math.random.
        this.spawnNode = Fn(() => {
            const slot = instanceIndex.add(n).sub(this.start).mod(n)
            If(slot.lessThan(this.count), () => {
                const key = instanceIndex.add(this.seed.mul(uint(4 * 9973)))
                const r1 = hash(key), r2 = hash(key.add(uint(9973))), r3 = hash(key.add(uint(2 * 9973))), r4 = hash(key.add(uint(3 * 9973)))
                const position = positions.element(instanceIndex), velocity = velocities.element(instanceIndex)
                If(this.isJet.greaterThan(0.5), () => {
                    // Falls straight down from just around the tip.
                    position.assign(vec4(this.tip.x.add(r1.sub(0.5).mul(0.06)), this.tip.y, r2.sub(0.5).mul(0.06), 1))
                    velocity.assign(vec4(r3.sub(0.5).mul(0.6), float(0.6).add(r4).negate(), 1, 0))
                }).Else(() => {
                    // Thrown upwards first, a fountain, then falls.
                    const angle = r1.mul(PI2)
                    position.assign(vec4(this.tip.x, this.tip.y, 0, 1))
                    velocity.assign(vec4(
                        cos(angle).mul(float(0.4).add(r3.mul(0.8))).mul(this.speed),
                        float(0.6).add(r4.mul(1.2)).mul(this.speed),
                        this.size.mul(float(0.6).add(r2.mul(0.8))),
                        0,
                    ))
                })
            })
        })().compute(capacity)

        // Move: gravity, then gone below the milk's surface.
        this.moveNode = Fn(() => {
            const position = positions.element(instanceIndex), velocity = velocities.element(instanceIndex)
            If(position.w.greaterThan(0.5), () => {
                velocity.y.subAssign(this.dt.mul(DROP_GRAVITY))
                position.x.addAssign(velocity.x.mul(this.dt))
                position.y.addAssign(velocity.y.mul(this.dt))
                If(position.y.lessThan(this.surface), () => { position.w.assign(0) })
            })
        })().compute(capacity)

        // Each instance is the drop's sphere, scaled (0 once gone) and moved to its position.
        const material = new THREE.MeshBasicNodeMaterial({ color: DROP_COLOR })
        const drop = positions.toAttribute(), motion = velocities.toAttribute()
        material.positionNode = positionLocal.mul(motion.z.mul(drop.w)).add(vec3(drop.x, drop.y, drop.z))
        this.object = new THREE.InstancedMesh(dropGeometry(), material, capacity)
        this.object.frustumCulled = false // the drops are anywhere: the bounds are the rest sphere's
        this.object.count = 0
    }

    public jet(tip: THREE.Vector3) {
        this.queue.push({ tip: tip.clone(), count: 2, jet: true, speed: 1, size: 1 })
    }

    public burst(tip: THREE.Vector3, count: number, speed: number, size: number) {
        if (count > 0) this.queue.push({ tip: tip.clone(), count: Math.min(count, this.capacity), jet: false, speed, size })
    }

    public update(dt: number, surface: number) {
        this.idle = this.queue.length > 0 ? 0 : this.idle + dt
        if (this.idle > DROP_MAX_LIFE && this.used > 0) {
            // Every drop has fallen: restart the ring and draw nothing until the next spawn.
            this.cursor = 0
            this.used = 0
            this.object.count = 0
        }
        // The spawns since the last frame, in order (each one is a dispatch: a few a frame at most).
        for (const s of this.queue) {
            this.start.value = this.cursor
            this.count.value = s.count
            this.seed.value = (Math.random() * 0xffff) | 0
            this.isJet.value = s.jet ? 1 : 0
            this.tip.value.copy(s.tip)
            this.speed.value = s.speed
            this.size.value = s.size
            this.renderer.compute(this.spawnNode)
            this.used = Math.min(this.capacity, Math.max(this.used, this.cursor + s.count))
            this.cursor = (this.cursor + s.count) % this.capacity
        }
        if (this.used > 0) this.object.count = this.used
        this.queue.length = 0
        this.dt.value = dt
        this.surface.value = surface
        this.renderer.compute(this.moveNode)
    }

    public dispose() {
        this.object.removeFromParent()
        this.object.geometry.dispose()
        ;(this.object.material as THREE.Material).dispose()
        this.spawnNode.dispose()
        this.moveNode.dispose()
    }
}
