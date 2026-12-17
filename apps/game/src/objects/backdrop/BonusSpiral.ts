import * as THREE from 'three/webgpu'
import type { Node } from 'three/webgpu'
import { atan, float, mix, screenUV, sin, smoothstep, uniform, vec2 } from 'three/tsl'
import type GUI from 'lil-gui'

/**
 * The bonuses' background (Émilien, 2026-12-17): a hypnotic spiral like his black and white
 * reference photo, with far fewer arms, turning slowly. Procedural, in screen space, drawn over
 * the backgrounds and under the title cards; it fades in and out with the bonus, in its colours
 * (gold for x10, blue for slow-mo). Each arm curls by `twist` radians per screen height from the
 * centre, so the arms bend like the photo's.
 */
export default class BonusSpiral {
    params = {
        arms: 5, // Émilien: far fewer than the photo's (about 20)
        twist: 9, // how much the arms curl (radians per screen height)
        turnsPerSecond: 0.05, // slow: one turn in 20 s
        softness: 0.04, // edge between two arms (0 = sharp, as the photo)
        opacity: 0.85, // over the background, at the bonus's full strength
        center: { x: 0.5, y: 0.5 }, // screen UV, y from the top
    }

    private u = {
        amount: uniform(0),
        angle: uniform(0),
        arms: uniform(5),
        twist: uniform(9),
        softness: uniform(0.04),
        aspect: uniform(1),
        center: uniform(new THREE.Vector2(0.5, 0.5)),
        light: uniform(new THREE.Color('#fff4d0')),
        dark: uniform(new THREE.Color('#d99a1e')),
    }
    private angle = 0

    /** `back` with the spiral over it, as strong as the bonus. */
    node(back: Node<'vec3'>): Node<'vec3'> {
        const u = this.u
        const p = screenUV.sub(vec2(u.center)).mul(vec2(u.aspect, 1))
        const r = p.length(), a = atan(p.y, p.x)
        const phase = a.add(u.angle).mul(u.arms).add(r.mul(u.twist))
        const stripe = smoothstep(u.softness.negate(), u.softness, sin(phase))
        const spiral = mix(u.dark, u.light, stripe)
        return mix(back, spiral, float(u.amount))
    }

    /** Each frame: `fade` 0 to 1 (the bonus's), its two colours, real `dt` for the turn. */
    update(fade: number, light: string, dark: string, dt: number) {
        const p = this.params, u = this.u
        u.amount.value = fade * p.opacity
        if (fade <= 0) return
        this.angle = (this.angle + p.turnsPerSecond * Math.PI * 2 * dt) % (Math.PI * 2)
        u.angle.value = this.angle
        u.arms.value = Math.max(1, Math.round(p.arms))
        u.twist.value = p.twist
        u.softness.value = Math.max(0.001, p.softness)
        u.aspect.value = innerWidth / Math.max(1, innerHeight)
        u.center.value.set(p.center.x, p.center.y)
        u.light.value.set(light)
        u.dark.value.set(dark)
    }

    addGui(parent: GUI) {
        const f = parent.addFolder('spiral background'), p = this.params
        f.add(p, 'arms', 1, 24, 1)
        f.add(p, 'twist', -30, 30, 0.1).name('arms curl')
        f.add(p, 'turnsPerSecond', -1, 1, 0.005).name('turns per second')
        f.add(p, 'softness', 0, 1, 0.005).name('edge softness')
        f.add(p, 'opacity', 0, 1, 0.01)
        f.add(p.center, 'x', 0, 1, 0.005).name('center x')
        f.add(p.center, 'y', 0, 1, 0.005).name('center y')
        return f
    }
}
