import * as THREE from 'three/webgpu'
import { mix, screenUV, smoothstep, uniform, vec2 } from 'three/tsl'
import type GUI from 'lil-gui'

/**
 * The pink studio backdrop of the Blender file: an elliptical gradient in screen space, so it
 * never moves with the camera. distance = length((screenUV - center) * scale), and the colour
 * goes centre -> middle (at `middleAt`) -> edge (at 1) with smooth transitions.
 */
export default class StudioBackdrop {
    center = { x: 0.5, y: 0.48 } // screen UV, y from the top
    scale = { x: 1.5, y: 1.85 }
    middleAt = 0.55
    colors = { center: '#FFE6EB', middle: '#F4B3C1', edge: '#A84E68' }

    private u = {
        center: uniform(new THREE.Vector2()),
        scale: uniform(new THREE.Vector2()),
        middleAt: uniform(0.55),
        inner: uniform(new THREE.Color()),
        middle: uniform(new THREE.Color()),
        edge: uniform(new THREE.Color()),
    }
    readonly node

    constructor() {
        const u = this.u
        const distance = screenUV.sub(vec2(u.center)).mul(vec2(u.scale)).length()
        const inside = mix(u.inner, u.middle, smoothstep(0, u.middleAt, distance))
        this.node = mix(inside, u.edge, smoothstep(u.middleAt, 1, distance))
        this.apply()
    }

    /** Pushes the values into the uniforms; call after any change. */
    apply() {
        this.u.center.value.set(this.center.x, this.center.y)
        this.u.scale.value.set(this.scale.x, this.scale.y)
        this.u.middleAt.value = this.middleAt
        this.u.inner.value.set(this.colors.center)
        this.u.middle.value.set(this.colors.middle)
        this.u.edge.value.set(this.colors.edge)
    }

    addGui(parent: GUI) {
        const f = parent.addFolder('studio gradient').close(), apply = () => this.apply()
        for (const key of ['center', 'middle', 'edge'] as const) f.addColor(this.colors, key).onChange(apply)
        f.add(this.center, 'x', 0, 1, 0.005).name('center x').onChange(apply)
        f.add(this.center, 'y', 0, 1, 0.005).name('center y').onChange(apply)
        f.add(this.scale, 'x', 0.5, 4, 0.01).name('scale x').onChange(apply)
        f.add(this.scale, 'y', 0.5, 4, 0.01).name('scale y').onChange(apply)
        f.add(this, 'middleAt', 0.05, 0.95, 0.01).name('middle colour at').onChange(apply)
    }
}
