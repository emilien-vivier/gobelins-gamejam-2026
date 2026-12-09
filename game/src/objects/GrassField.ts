import * as THREE from 'three/webgpu'
import {
    Fn,
    time,
    uniform,
    positionLocal,
    uv,
    instancedBufferAttribute,
    texture,
    mx_fractal_noise_float,
    cameraPosition,
    cross,
    normalize,
    mix,
    sin,
    cos,
    sign,
    fract,
    floor,
    mod,
    smoothstep,
    step,
    clamp,
    vec2,
    vec3,
    float,
} from 'three/tsl'
import { PALETTES, mulberry32, createClumpAtlas, type PaletteName } from './grassAtlas'
import type Experience from '../Experience'

export interface GrassFieldOptions {
    width: number
    depth: number
    maskTexture: THREE.Texture
    // Blades per square metre of the field's full bounding box (thinned by the mask).
    perSquareMetre?: number
    bunchRange?: number
    bunchScale?: number
    flowerMix?: number
    bladeSize?: number
    groundY?: number
    seed?: number
    palette?: PaletteName
    windSpeed?: number
    windStrength?: number
    windScale?: number
    windDirection?: number
    chaos?: number
}

const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
}

// Painterly instanced grass, ported from exploration/grass/GrassField.js's bunch
// placement + camera-facing card shader, rewritten in TSL so it runs on WebGPURenderer
// (which cannot execute that file's raw GLSL RawShaderMaterial). Blades only grow where
// `maskTexture` is lit (see TerrainMask), so the field can be scattered over an
// arbitrarily shaped area like the terrain map's green plain.
export default class GrassField extends THREE.Mesh {
    declare geometry: THREE.InstancedBufferGeometry
    private rootAttribute: THREE.InstancedBufferAttribute
    private randAttribute: THREE.InstancedBufferAttribute
    private fixedScatterParams: { width: number; depth: number; perSquareMetre: number; bladeSize: number; groundY: number; seed: number }
    private scatterState: { bunchRange: number; bunchScale: number; flowerMix: number }

    constructor(experience: Experience, options: GrassFieldOptions) {
        const {
            width,
            depth,
            maskTexture,
            perSquareMetre = 60,
            bunchRange = 0.8,
            bunchScale = 0.35,
            flowerMix = 0.5,
            bladeSize = 0.5,
            groundY = 0.002,
            seed = 500,
            palette = 'meadow',
            windSpeed = 1.9,
            windStrength = 0.8,
            windScale = 0.5,
            windDirection = 20,
            chaos = 0.7,
        } = options

        const fixedScatterParams = { width, depth, perSquareMetre, bladeSize, groundY, seed }
        const maxCount = Math.round(width * depth * perSquareMetre)
        const roots = new Float32Array(maxCount * 4)
        const randoms = new Float32Array(maxCount * 4)
        const count = GrassField.scatter({ ...fixedScatterParams, bunchRange, bunchScale, flowerMix }, roots, randoms)

        const segments = 4
        const pos: number[] = []
        const cardUv: number[] = []
        const index: number[] = []
        for (let j = 0; j <= segments; j++) {
            for (let i = 0; i <= 1; i++) {
                pos.push(i - 0.5, j / segments, 0)
                cardUv.push(i, j / segments)
            }
        }
        for (let j = 0; j < segments; j++) {
            const a = j * 2
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }

        const geometry = new THREE.InstancedBufferGeometry()
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
        geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(cardUv), 2))
        geometry.setIndex(index)
        const rootAttribute = new THREE.InstancedBufferAttribute(roots, 4)
        const randAttribute = new THREE.InstancedBufferAttribute(randoms, 4)
        geometry.setAttribute('aRoot', rootAttribute)
        geometry.setAttribute('aRand', randAttribute)
        geometry.instanceCount = count

        const colors = PALETTES[palette]
        const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide })
        material.transparent = false
        material.alphaTest = 0.42

        // Built from a Vector3, not a THREE.Color, so these are plain vec3 nodes with full
        // arithmetic rather than TSL's restricted "color" node type (scalar .mul() only).
        const toVec3Uniform = (hex: string) => {
            const c = new THREE.Color(hex)
            return uniform(new THREE.Vector3(c.r, c.g, c.b))
        }
        const uDeep = toVec3Uniform(colors.deep)
        const uMid = toVec3Uniform(colors.mid)
        const uLight = toVec3Uniform(colors.light)
        const uTip = toVec3Uniform(colors.tip)
        const uPetal = toVec3Uniform(colors.petal)
        const uWindStrength = uniform(windStrength)
        const uWindSpeed = uniform(windSpeed)
        const uWindScale = uniform(windScale)
        const uWindDir = uniform(new THREE.Vector2(1, 0))
        const uChaos = uniform(chaos)
        const uDensity = uniform(1)
        const windTime = time.mul(uWindSpeed)

        const root = instancedBufferAttribute<'vec4'>(rootAttribute, 'vec4')
        const rand = instancedBufferAttribute<'vec4'>(randAttribute, 'vec4')
        const atlas = createClumpAtlas()

        material.positionNode = Fn(() => {
            const h = positionLocal.y
            const maskUv = vec2(root.x.div(width).add(0.5), root.z.div(depth).add(0.5))
            const mask = texture(maskTexture, maskUv)
            const grow = smoothstep(
                rand.x.sub(0.08),
                rand.x.add(0.08),
                mask.r.mul(uDensity).mul(1.16).sub(0.08),
            )
            const size = root.w.mul(grow).mul(float(1).add(uChaos.mul(fract(rand.z.mul(7.31)).sub(0.4)).mul(0.7)))

            const toCam = normalize(cameraPosition.sub(root.xyz))
            const right = normalize(cross(vec3(0, 1, 0), toCam))
            const up = normalize(mix(vec3(0, 1, 0), cross(toCam, right), 0.45))

            const roll = rand.w.mul(uChaos).mul(1.5)
            const mirror = sign(fract(rand.z.mul(13.7)).sub(0.5))
            const ca = cos(roll)
            const sa = sin(roll)
            const cardX = positionLocal.x.mul(mirror)
            const cardY = positionLocal.y
            const rolledX = cardX.mul(ca).sub(cardY.mul(sa))
            const rolledY = cardX.mul(sa).add(cardY.mul(ca))

            let p = root.xyz.add(right.mul(rolledX).mul(size)).add(up.mul(rolledY).mul(size))
            p = p.add(right.mul(rand.w).mul(h).mul(h).mul(size).mul(0.5))
            p = p.add(toCam.mul(vec3(1, 0, 1)).mul(fract(rand.z.mul(3.17)).sub(0.5)).mul(h).mul(size).mul(uChaos))

            // wind: a travelling gust plus a fast per-blade flutter
            const side = vec2(uWindDir.y.negate(), uWindDir.x)
            const q = vec2(
                root.x.mul(uWindDir.x).add(root.z.mul(uWindDir.y)),
                root.x.mul(side.x).add(root.z.mul(side.y)).mul(1.7),
            ).mul(uWindScale)
            const gust = smoothstep(0.25, 0.8, mx_fractal_noise_float(vec3(q.x.sub(windTime.mul(1.1)), q.y, 0)))
            const sway = sin(windTime.mul(2.3).add(rand.z.mul(6.283)).add(q.x.mul(3.0)))
            const flutter = sin(windTime.mul(7.0).add(rand.z.mul(40.0)).add(positionLocal.x.mul(5.0))).mul(0.12)
            const amount = uWindStrength.mul(gust.mul(0.85).add(sway.mul(0.14)).add(flutter.mul(float(0.3).add(gust))))
            const bend = h.mul(h).mul(size)
            const windXZ = uWindDir.mul(amount).add(side.mul(flutter).mul(uWindStrength).mul(0.35)).mul(bend).mul(0.75)

            p = p.add(vec3(windXZ.x, amount.mul(amount).mul(bend).mul(0.22).negate(), windXZ.y))
            return p
        })()

        material.colorNode = Fn(() => {
            const h = positionLocal.y
            const typeF = rand.y
            const vUv = uv()
                .add(vec2(mod(typeF, 2.0), float(1).sub(floor(typeF.div(2.0)))))
                .mul(0.5)
            const tex = texture(atlas, vUv)
            const value = tex.r
            const petal = smoothstep(0.4, 0.7, tex.g)
            const t = clamp(h.mul(0.85).add(value.mul(0.5)).sub(0.12).add(rand.z.sub(0.5).mul(0.28)), 0, 1)

            // Meadow gradient: deep -> mid -> light -> tip, broken up by low-frequency noise
            // so the field reads as painted patches rather than a flat ramp.
            const xz = root.xz
            const broad = mx_fractal_noise_float(vec3(xz.x.mul(0.42), xz.y.mul(0.42), 0))
            const patchy = mx_fractal_noise_float(vec3(xz.x.mul(1.25).add(17), xz.y.mul(1.25).add(17), 0))
            const edge = mx_fractal_noise_float(vec3(xz.x.mul(0.8).add(41), xz.y.mul(0.8).add(41), 0))
            let c = mix(uDeep, uMid, smoothstep(0, 0.55, t))
            c = mix(c, uLight, smoothstep(0.4, 0.85, t).mul(float(0.35).add(smoothstep(0.3, 0.7, broad).mul(0.65))))
            c = mix(c, uTip, smoothstep(0.6, 1.0, t).mul(smoothstep(0.42, 0.72, patchy)))
            c = mix(c, uTip.mul(vec3(1.02, 0.94, 0.8)), smoothstep(0.56, 0.74, edge).mul(0.55))
            c = c.mul(float(0.86).add(broad.mul(0.3)))

            const leafy = step(2.5, typeF)
            c = mix(c, uMid.mul(1.08), leafy.mul(0.3))
            c = c.mul(float(1).add(fract(rand.z.mul(91.7)).sub(0.5).mul(0.24)))
            c = mix(c, uPetal.mul(float(0.82).add(value.mul(0.2))), petal)

            const cloud = mx_fractal_noise_float(
                vec3(
                    xz.x.mul(0.22).sub(uWindDir.x.mul(windTime).mul(0.12)),
                    xz.y.mul(0.22).sub(uWindDir.y.mul(windTime).mul(0.12)),
                    0,
                ),
            )
            c = c.mul(float(0.84).add(smoothstep(0.3, 0.7, cloud).mul(0.24)))
            c = c.add(uTip.mul(smoothstep(0.35, 1.0, broad)).mul(h).mul(h).mul(0.08))

            return c
        })()
        material.opacityNode = Fn(() => {
            const typeF = rand.y
            const vUv = uv()
                .add(vec2(mod(typeF, 2.0), float(1).sub(floor(typeF.div(2.0)))))
                .mul(0.5)
            return texture(atlas, vUv).a
        })()

        super(geometry, material)
        this.frustumCulled = false
        this.receiveShadow = false
        this.castShadow = false
        this.rootAttribute = rootAttribute
        this.randAttribute = randAttribute
        this.fixedScatterParams = fixedScatterParams
        this.scatterState = { bunchRange, bunchScale, flowerMix }

        const setWindDirection = (deg: number) => {
            const a = (deg * Math.PI) / 180
            uWindDir.value.set(Math.cos(a), Math.sin(a))
        }
        setWindDirection(windDirection)

        const applyPalette = (name: PaletteName) => {
            const next = PALETTES[name]
            const set = (uniformNode: typeof uDeep, hex: string) => {
                const c = new THREE.Color(hex)
                uniformNode.value.set(c.r, c.g, c.b)
            }
            set(uDeep, next.deep)
            set(uMid, next.mid)
            set(uLight, next.light)
            set(uTip, next.tip)
            set(uPetal, next.petal)
        }

        // Pause freezes the wind's own clock (uWindSpeed -> 0) without losing the speed slider's value.
        const windState = { paused: false, speed: windSpeed, direction: windDirection }
        const syncWindSpeed = () => (uWindSpeed.value = windState.paused ? 0 : windState.speed)

        const gui = experience.helpers.GUI
        const grassFolder = gui.addFolder('grass')
        grassFolder
            .add({ palette }, 'palette', Object.keys(PALETTES))
            .name('palette')
            .onChange((name: PaletteName) => applyPalette(name))

        const scatterFolder = grassFolder.addFolder('scatter')
        scatterFolder.add(uDensity, 'value', 0, 1, 0.01).name('density')
        scatterFolder
            .add(this.scatterState, 'bunchRange', 0, 1, 0.01)
            .name('bunch range')
            .onFinishChange(() => this.setScatter())
        scatterFolder
            .add(this.scatterState, 'bunchScale', 0, 1, 0.01)
            .name('bunch scale')
            .onFinishChange(() => this.setScatter())
        scatterFolder
            .add(this.scatterState, 'flowerMix', 0, 1, 0.01)
            .name('flower mix')
            .onFinishChange(() => this.setScatter())
        scatterFolder.add(uChaos, 'value', 0, 1, 0.01).name('fluff / chaos')

        const windFolder = grassFolder.addFolder('wind')
        windFolder.add(windState, 'paused').name('pause').onChange(syncWindSpeed)
        windFolder.add(windState, 'speed', 0, 4, 0.05).name('speed').onChange(syncWindSpeed)
        windFolder.add(uWindStrength, 'value', 0, 2, 0.01).name('strength')
        windFolder.add(uWindScale, 'value', 0.1, 1.5, 0.01).name('gust scale')
        windFolder
            .add(windState, 'direction', -180, 180, 1)
            .name('direction (°)')
            .onChange(setWindDirection)
    }

    // Recomputes blade placement in place (same backing buffers, so no new GPU allocation)
    // after a scatter parameter changes in the GUI.
    setScatter(overrides: Partial<{ bunchRange: number; bunchScale: number; flowerMix: number }> = {}) {
        Object.assign(this.scatterState, overrides)
        const count = GrassField.scatter(
            { ...this.fixedScatterParams, ...this.scatterState },
            this.rootAttribute.array as Float32Array,
            this.randAttribute.array as Float32Array,
        )
        this.rootAttribute.needsUpdate = true
        this.randAttribute.needsUpdate = true
        this.geometry.instanceCount = count
    }

    // Fills `roots`/`randoms` in place (both sized for the field's maximum blade count) and
    // returns how many of those slots were actually used, for `geometry.instanceCount`.
    private static scatter(
        options: {
            width: number
            depth: number
            perSquareMetre: number
            bunchRange: number
            bunchScale: number
            flowerMix: number
            bladeSize: number
            groundY: number
            seed: number
        },
        roots: Float32Array,
        randoms: Float32Array,
    ) {
        const { width, depth, perSquareMetre, bunchRange, bunchScale, flowerMix, bladeSize, groundY, seed } = options
        const rand = mulberry32(seed)
        const count = Math.round(width * depth * perSquareMetre)
        const cells = Math.ceil(Math.sqrt((count * width) / depth))
        const cellsZ = Math.ceil(count / cells)
        const cellSize = width / cells

        // Bunch centres on a jittered grid; nearby blades are pulled towards one, for clumping.
        const bunch = 0.5 + bunchScale * 2.2
        const bnX = Math.ceil(width / bunch) + 2
        const bnZ = Math.ceil(depth / bunch) + 2
        const centres = Array.from({ length: bnX * bnZ }, (_, k) => ({
            x: -width / 2 + ((k % bnX) - 0.5 + rand()) * bunch,
            z: -depth / 2 + (Math.floor(k / bnX) - 0.5 + rand()) * bunch,
            height: 0.65 + rand() * 0.75,
            flowers: rand() < flowerMix * 0.55,
            leafy: rand() < 0.2,
        }))

        let n = 0
        for (let i = 0; i < count; i++) {
            let x = -width / 2 + ((i % cells) + rand()) * cellSize
            let z = -depth / 2 + (Math.floor(i / cells) + rand()) * (depth / cellsZ)
            if (z > depth / 2) continue

            const gx = Math.floor((x + width / 2) / bunch)
            const gz = Math.floor((z + depth / 2) / bunch)
            let best = null as (typeof centres)[number] | null
            let bd = Infinity
            for (let dz = -1; dz <= 1; dz++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const c = centres[(gz + dz) * bnX + gx + dx]
                    if (!c) continue
                    const d = Math.hypot(c.x - x, c.z - z)
                    if (d < bd) {
                        bd = d
                        best = c
                    }
                }
            }
            if (!best) continue
            const closeness = 1 - smooth(0, bunch * 0.7, bd)
            x += (best.x - x) * bunchRange * 0.45
            z += (best.z - z) * bunchRange * 0.45

            let type = rand() < 0.3 ? 1 : 0
            if (best.leafy && rand() < 0.6) type = 3
            if (best.flowers && closeness > 0.2 && rand() < flowerMix * 0.32) type = 2
            else if (rand() < flowerMix * 0.012) type = 2

            const tall = 1 + (best.height * (0.5 + closeness) - 1) * bunchRange
            roots.set([x, groundY, z, bladeSize * tall * (0.7 + rand() * 0.6) * (type === 2 ? 0.95 : 1)], n * 4)
            randoms.set([rand(), type, rand(), (rand() - 0.5) * 1.2], n * 4)
            n++
        }

        return n
    }
}
