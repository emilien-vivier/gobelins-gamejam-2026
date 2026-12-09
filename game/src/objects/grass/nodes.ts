import { Fn, dot, float, floor, fract, mix, smoothstep, vec2, vec3 } from 'three/tsl'
import type { Node } from 'three/webgpu'

// TSL port of exploration/grass's GLSL noise. It is value noise in [0, 1] (centred on 0.5):
// every threshold in the grass shading was tuned for that range, so it must not be swapped
// for a signed noise such as mx_noise (centred on 0), which shifts the colours and kills the gusts.

const hash = Fn(([p_immutable]: [Node<'vec2'>]) => {
    const p = fract(vec2(p_immutable).mul(vec2(123.34, 456.21))).toVar()
    p.addAssign(dot(p, p.add(45.32)))
    return fract(p.x.mul(p.y))
}).setLayout({ name: 'grassHash', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] })

export const valueNoise = Fn(([p_immutable]: [Node<'vec2'>]) => {
    const p = vec2(p_immutable)
    const i = floor(p)
    const f = fract(p)
    const s = f.mul(f).mul(float(3).sub(f.mul(2)))
    return mix(
        mix(hash(i), hash(i.add(vec2(1, 0))), s.x),
        mix(hash(i.add(vec2(0, 1))), hash(i.add(vec2(1, 1))), s.x),
        s.y,
    )
}).setLayout({ name: 'grassNoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] })

export const fbm = Fn(([p_immutable]: [Node<'vec2'>]) => {
    const p = vec2(p_immutable)
    return valueNoise(p)
        .mul(0.55)
        .add(valueNoise(p.mul(2.17)).mul(0.3))
        .add(valueNoise(p.mul(4.6)).mul(0.15))
}).setLayout({ name: 'grassFbm', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] })

export interface PaletteNodes {
    deep: Node<'vec3'>
    mid: Node<'vec3'>
    light: Node<'vec3'>
    tip: Node<'vec3'>
    soil: Node<'vec3'>
    petal: Node<'vec3'>
}

// The three noise fields that break the meadow gradient into painted patches. Shared by
// blades and ground so the clumps melt into the painted soil. Only depends on xz.
export function meadowNoise(xz: Node<'vec2'>) {
    return {
        broad: fbm(xz.mul(0.42)),
        patchy: fbm(xz.mul(1.25).add(17)),
        warm: fbm(xz.mul(0.8).add(41)),
    }
}

export interface MeadowNoise {
    broad: Node<'float'>
    patchy: Node<'float'>
    warm: Node<'float'>
}

// Port of meadowColor(): deep -> mid -> light -> tip along t, in sRGB like the exploration.
export function meadowColor(palette: PaletteNodes, t: Node<'float'>, noise: MeadowNoise) {
    const { broad, patchy, warm } = noise
    let c = mix(palette.deep, palette.mid, smoothstep(0, 0.55, t))
    c = mix(c, palette.light, smoothstep(0.4, 0.85, t).mul(float(0.35).add(smoothstep(0.3, 0.7, broad).mul(0.65))))
    c = mix(c, palette.tip, smoothstep(0.6, 1.0, t).mul(smoothstep(0.42, 0.72, patchy)))
    c = mix(c, palette.tip.mul(vec3(1.02, 0.94, 0.8)), smoothstep(0.56, 0.74, warm).mul(0.55))
    return c.mul(float(0.86).add(broad.mul(0.3)))
}
