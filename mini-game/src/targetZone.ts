import * as THREE from 'three/webgpu'
import { mix, normalLocal, positionLocal, step, uniform } from 'three/tsl'

/**
 * A target zone: a plain cylinder threaded on the teat, with straight sides. It fills up from below
 * as time runs out, and a thin dark line round its top and bottom edges marks the limits that count.
 * The whole height is the zone of the game rules.
 */
export default class TargetZone {
    readonly mesh: THREE.Mesh
    private u = {
        fill: uniform(0), color: uniform(new THREE.Color()), line: uniform(new THREE.Color()),
        empty: uniform(0), full: uniform(0), edge: uniform(0),
    }

    constructor(empty: number, full: number, line: number) {
        const u = this.u, height = positionLocal.y.add(0.5)
        const side = step(normalLocal.y.abs(), 0.5) // the flat top and bottom stay plain
        const edge = step(0.45, positionLocal.y.abs()).mul(side)
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
        material.colorNode = mix(u.color, u.line, edge)
        material.opacityNode = mix(mix(u.empty, u.full, step(height, u.fill)), u.edge, edge)
        this.mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 64), material)
        this.mesh.renderOrder = 4
        this.setOpacity(empty, full, line)
    }

    setOpacity(empty: number, full: number, line: number) {
        this.u.empty.value = empty
        this.u.full.value = full
        this.u.edge.value = line
    }

    set(y: number, width: number, height: number, fill: number, color: string, line: string) {
        this.mesh.position.set(0, y, 0)
        this.mesh.scale.set(width, height, width)
        this.u.fill.value = fill
        this.u.color.value.set(color)
        this.u.line.value.set(line)
    }
}
