import * as THREE from 'three/webgpu'
import type { StudioEnv } from './types'

/**
 * Soft studio environment, ported from the Plastic look tuner: a horizon -> sky -> ground
 * gradient dome plus three softboxes (warm key, cool fill, warm rim). The softboxes draw
 * the long toy-plastic highlights. Feed it to PMREMGenerator.fromScene() and use the
 * result as `scene.environment`. Positions and colours are the tuner's, kept as is.
 */
export function createStudioEnvScene(env: StudioEnv) {
    const scene = new THREE.Scene()
    const radius = 50
    const dome = new THREE.SphereGeometry(radius, 48, 24)
    const position = dome.attributes.position
    const colors: number[] = []
    const horizon = new THREE.Color(env.horizon)
    const sky = new THREE.Color(env.sky)
    const ground = new THREE.Color(env.ground)
    const color = new THREE.Color()
    for (let i = 0; i < position.count; i++) {
        const y = position.getY(i) / radius
        if (y >= 0) color.copy(horizon).lerp(sky, Math.pow(y, 0.6))
        else color.copy(horizon).lerp(ground, Math.min(1, Math.pow(-y, 0.5) * 1.4))
        colors.push(color.r, color.g, color.b)
    }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    scene.add(new THREE.Mesh(dome, new THREE.MeshBasicNodeMaterial({ vertexColors: true, side: THREE.BackSide })))

    const softbox = (hex: string, strength: number, width: number, height: number, x: number, y: number, z: number) => {
        const material = new THREE.MeshBasicNodeMaterial({
            color: new THREE.Color(hex).multiplyScalar(strength),
            side: THREE.DoubleSide,
            toneMapped: false,
        })
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
        panel.position.set(x, y, z)
        panel.lookAt(0, 0, 0)
        scene.add(panel)
    }
    const s = env.softboxes
    if (s > 0) {
        softbox('#ffd9a8', s, 26, 14, -24, 26, 22) // warm key, upper front-left
        softbox('#bcd4ff', s * 0.6, 14, 30, 34, 10, 4) // cool fill, right
        softbox('#ffc58a', s * 0.8, 30, 8, 0, 18, -34) // warm rim, back
    }
    return scene
}
