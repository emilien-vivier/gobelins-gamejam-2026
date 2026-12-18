import * as THREE from 'three/webgpu'
import type Experience from '../Experience'
import type Sizes from './Sizes'

/** What the camera frames, in world space: the udder's centre at rest and the middle of the hand's run on the teat. */
export interface CameraFocus {
    udder: THREE.Vector3
    teat: THREE.Vector3
}

/**
 * The game camera. On the pink studio background it frames the milked teat close and wide, like
 * the camera of the FPS framing file (exploration/hand/main_autour_du_pis_fps.blend), so the arm
 * grows towards the player and leaves the picture before its cut end shows. On the farm scene it
 * is a raised three-quarter camera. "Nervous": a field-of-view punch and a shake on hits.
 */
export default class Camera {
    public instance: THREE.PerspectiveCamera

    // Visual values (dev rule C6), each with a GUI control (C7).
    // Studio camera: aims between the udder's centre (onTeat 0) and the middle of the hand's run
    // (onTeat 1). Angles in degrees (angle 0 = straight in front, positive = from the right),
    // distances in metres.
    public studio = { angle: 0, rise: 9, distance: 1.2, fov: 51, onTeat: 0.85, aimUp: 0 }
    // Farm camera (the studio background off): position and target in metres.
    public farm = { x: -1.0, y: 1.3, z: 3.5, lookX: 0.1, lookY: 0.6, lookZ: 0, fov: 35 }
    public params = {
        shakeAmount: 0.035, // camera shake, metres per unit of game shake
        punchAmount: 3, // field-of-view kick (degrees) on hits: snappy feedback
        narrowExtraFov: 12, // degrees added on narrow screens (aspect under 1.1), so the teat fits
    }

    /** Degrees of field of view taken off, so the camera closes in (the rewards' calm before a big hold). */
    public calm = 0

    private sizes: Sizes
    private punch = 0

    constructor(experience: Experience) {
        this.sizes = experience.sizes

        this.instance = new THREE.PerspectiveCamera(35, this.sizes.width / this.sizes.height, 0.1, 200)
        experience.scene.add(this.instance)

        const folder = experience.helpers.GUI.addFolder('camera')
        const farm = folder.addFolder('farm camera')
        farm.add(this.farm, 'x', -4, 4, 0.01)
        farm.add(this.farm, 'y', 0, 4, 0.01)
        farm.add(this.farm, 'z', 0.5, 8, 0.01)
        farm.add(this.farm, 'lookX', -2, 2, 0.01)
        farm.add(this.farm, 'lookY', 0, 2, 0.01)
        farm.add(this.farm, 'fov', 15, 70, 0.1)
        const studio = folder.addFolder('studio camera')
        studio.add(this.studio, 'angle', -90, 90, 0.5)
        studio.add(this.studio, 'rise', -30, 60, 0.5)
        studio.add(this.studio, 'onTeat', 0, 1, 0.01).name('aim: udder / teat')
        studio.add(this.studio, 'distance', 0.8, 8, 0.05)
        studio.add(this.studio, 'aimUp', -1, 1, 0.01).name('aim up / down')
        studio.add(this.studio, 'fov', 10, 80, 0.5)
        folder.add(this.params, 'shakeAmount', 0, 0.15, 0.001)
        folder.add(this.params, 'punchAmount', 0, 8, 0.1)
        folder.add(this.params, 'narrowExtraFov', 0, 30, 0.5).name('narrow screen extra fov')
    }

    /** A field-of-view kick, 0 to about 1; the strongest one wins, then it decays. */
    public kick(amount: number) {
        this.punch = Math.max(this.punch, amount)
    }

    /** Clears any active zoom kick or calm zoom (e.g. when resetting a game). */
    public reset() {
        this.punch = 0
        this.calm = 0
    }

    public update(dt: number) {
        this.punch = Math.max(0, this.punch - dt * 5)
    }

    /** Places the camera on the studio or the farm framing, then shakes it by `shake` (game units). */
    public frame(focus: CameraFocus, studioBackground: boolean, shake: number) {
        const camera = this.instance, s = this.studio, f = this.farm, { udder, teat } = focus
        if (studioBackground) {
            const angle = THREE.MathUtils.degToRad(s.angle), rise = THREE.MathUtils.degToRad(s.rise)
            const x = THREE.MathUtils.lerp(udder.x, teat.x, s.onTeat)
            const y = THREE.MathUtils.lerp(udder.y, teat.y, s.onTeat) + s.aimUp
            const z = THREE.MathUtils.lerp(udder.z, teat.z, s.onTeat)
            camera.position.set(
                x + Math.sin(angle) * Math.cos(rise) * s.distance,
                y + Math.sin(rise) * s.distance,
                z + Math.cos(angle) * Math.cos(rise) * s.distance,
            )
            camera.lookAt(x, y, z)
        } else {
            camera.position.set(f.x, f.y, f.z)
            camera.lookAt(f.lookX, f.lookY, f.lookZ)
        }
        const narrow = this.sizes.width / this.sizes.height < 1.1 ? this.params.narrowExtraFov : 0
        camera.fov = (studioBackground ? s.fov : f.fov) - this.params.punchAmount * this.punch - this.calm + narrow
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
        if (shake > 0) {
            camera.position.x += (Math.random() - 0.5) * this.params.shakeAmount * shake
            camera.position.y += (Math.random() - 0.5) * this.params.shakeAmount * shake * 0.7
        }
        camera.updateMatrixWorld()
    }

    /** Screen position (px) of a world point, as last framed. */
    public toScreen(point: THREE.Vector3) {
        const p = point.clone().project(this.instance)
        return { x: (p.x * 0.5 + 0.5) * this.sizes.width, y: (1 - (p.y * 0.5 + 0.5)) * this.sizes.height }
    }

    public resize() {
        this.instance.aspect = this.sizes.width / this.sizes.height
        this.instance.updateProjectionMatrix()
    }
}
