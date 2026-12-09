import * as THREE from 'three/webgpu'
import {
    Fn,
    cameraPosition,
    clamp,
    cos,
    cross,
    dFdx,
    dFdy,
    dot,
    float,
    floor,
    fract,
    instancedBufferAttribute,
    log2,
    max,
    mix,
    mod,
    normalize,
    positionGeometry,
    positionWorld,
    sRGBTransferEOTF,
    select,
    sin,
    smoothstep,
    step,
    texture,
    uniform,
    uv,
    vec2,
    vec3,
    vertexStage,
} from 'three/tsl'
import type GUI from 'lil-gui'
import type Experience from '../../Experience'
import type TerrainMask from '../terrain/TerrainMask'
import { createClumpAtlas } from './atlas'
import { fbm, meadowColor, meadowNoise, valueNoise, type PaletteNodes } from './nodes'
import { PALETTES, type PaletteName } from './palettes'
import { scatterGrass, type ScatterOptions } from './scatter'

// sRGB hex -> raw sRGB vec3. The exploration does all its shading maths on sRGB values
// (it bypasses colour management), so the port does the same and converts to linear once
// at the end with sRGBTransferEOTF, to reproduce its colours exactly.
const srgbVector = (hex: string, target = new THREE.Vector3()) => {
    const value = parseInt(hex.replace('#', ''), 16)
    return target.set(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255)
}

/**
 * Painterly instanced grass: camera-facing clump cards textured with a painted atlas,
 * gusting wind, bunch placement. TSL port of exploration/grass (WebGPURenderer cannot
 * run its RawShaderMaterial GLSL). Blades only grow where `mask` covers the ground, and
 * `paintGround()` gives the ground under them the same painted look.
 *
 * Unlit on purpose, like the exploration: the shading is painted in (gradient, cloud
 * shadows, gust sheen), so scene lights would only flatten it.
 */
export default class GrassField extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshBasicNodeMaterial> {
    // Placement (dev rule C6: visual values as named properties of the owning class).
    public scatterParams: Omit<ScatterOptions, 'width' | 'depth'> = {
        perSquareMetre: 48,
        bunchRange: 0.5,
        bunchScale: 0.35,
        flowerMix: 0.5,
        bladeSize: 0.56,
        rootSink: 0.02,
        seed: 500,
    }
    public palette: PaletteName = 'meadow'
    public wind = { paused: false, speed: 1.9, direction: 20 }
    // Coverage boost per mip level, so strokes don't thin out at a distance.
    public alphaMipBoost = 0.28
    // Cards seen edge-on hit very high mip levels; past this the boost turns the blurred
    // atlas into a speckled sheet, so the boost stops growing.
    public alphaMipBoostMaxLod = 1
    public alphaCutoff = 0.42

    public uniforms = {
        density: uniform(1),
        chaos: uniform(0.7),
        windStrength: uniform(0.8),
        windScale: uniform(0.5),
        windDirection: uniform(new THREE.Vector2(1, 0)),
        // How much noise wobbles the plain's edge, and how wide the soil rim inside it is
        // (in smoothed-mask units: the edge itself is where the mask crosses 0.5).
        edgeNoise: uniform(0.3),
        soilRim: uniform(0.3),
        // Advanced by update() at the wind speed, so changing the speed or pausing never
        // makes the field jump.
        windTime: uniform(0),
    }
    public paletteUniforms = {
        deep: uniform(new THREE.Vector3()),
        mid: uniform(new THREE.Vector3()),
        light: uniform(new THREE.Vector3()),
        tip: uniform(new THREE.Vector3()),
        soil: uniform(new THREE.Vector3()),
        petal: uniform(new THREE.Vector3()),
    }

    private mask: TerrainMask
    private atlas: THREE.CanvasTexture
    private gui: GUI

    constructor(experience: Experience, mask: TerrainMask) {
        super(new THREE.InstancedBufferGeometry(), new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }))
        this.mask = mask
        this.atlas = createClumpAtlas()
        // Positions live in instance data, so the card geometry's bounds mean nothing.
        this.frustumCulled = false

        this.setPalette(this.palette)
        this.setWindDirection(this.wind.direction)
        this.setupMaterial()
        this.scatter()
        this.gui = this.setupGui(experience.helpers.GUI)
    }

    private get palettes(): PaletteNodes {
        return this.paletteUniforms
    }

    setPalette(name: PaletteName) {
        this.palette = name
        for (const [key, hex] of Object.entries(PALETTES[name])) {
            srgbVector(hex, this.paletteUniforms[key as keyof typeof this.paletteUniforms].value)
        }
    }

    // Degrees, 0 = +X.
    setWindDirection(degrees: number) {
        this.wind.direction = degrees
        const a = THREE.MathUtils.degToRad(degrees)
        this.uniforms.windDirection.value.set(Math.cos(a), Math.sin(a))
    }

    // Rebuilds placement: call after changing scatterParams or the mask.
    scatter() {
        const { roots, randoms, count } = scatterGrass(
            { ...this.scatterParams, width: this.mask.width, depth: this.mask.depth },
            // Blades only grow past the soil rim, and the edge noise moves it by at most
            // ±edgeNoise / 2, so anything below this can never grow: don't emit it.
            (x, z) => Math.max(0, this.mask.coverageAt(x, z) - 0.5 + this.uniforms.edgeNoise.value / 2 + 0.01),
        )

        const geometry = this.createCardGeometry()
        geometry.setAttribute('aRoot', new THREE.InstancedBufferAttribute(roots, 4))
        geometry.setAttribute('aRand', new THREE.InstancedBufferAttribute(randoms, 4))
        geometry.instanceCount = count
        this.geometry.dispose()
        this.geometry = geometry
        // The material reads the instance attributes by name, so it needs rebuilding too.
        this.setupMaterial()
    }

    update(deltaSeconds: number) {
        if (!this.wind.paused) this.uniforms.windTime.value += deltaSeconds * this.wind.speed
    }

    /**
     * Paints the ground like the exploration's: brush-dab meadow colours where the mask
     * covers it, soil at its ragged edge, `base` (linear colour) elsewhere.
     */
    paintGround(base: THREE.Node<'vec3'>) {
        const { windDirection, windTime } = this.uniforms
        const p = this.palettes
        return Fn(() => {
            const xz = positionWorld.xz
            const plain = this.plainEdge(texture(this.mask.texture, this.maskUv(xz)).r, xz)
            const dab = fbm(vec2(xz.x.mul(7).add(valueNoise(xz.mul(2)).mul(3)), xz.y.mul(3)))
            const grass = meadowColor(p, dab.mul(0.7).add(0.12), meadowNoise(xz))
            const soil = p.soil.mul(dab.mul(0.4).add(0.8))
            const cover = smoothstep(0.5, this.uniforms.soilRim.add(0.5), plain)
            const cloud = smoothstep(0.3, 0.7, valueNoise(xz.mul(0.22).sub(windDirection.mul(windTime).mul(0.12))))
            const painted = mix(soil, grass, cover).mul(cloud.mul(0.24).add(0.84))
            // A soil band just outside the edge hides the map's own plain-coloured pixels
            // that the smoothed edge no longer covers (rounded corners, JPEG fringes).
            const outside = mix(base, sRGBTransferEOTF(soil) as THREE.Node<'vec3'>, smoothstep(0.25, 0.42, plain))
            return mix(outside, sRGBTransferEOTF(painted) as THREE.Node<'vec3'>, smoothstep(0.44, 0.56, plain))
        })()
    }

    dispose() {
        this.geometry.dispose()
        this.material.dispose()
        this.atlas.dispose()
        this.gui.destroy()
        this.removeFromParent()
    }

    // Smoothed plain mask, wobbled by noise so its edge looks hand-painted.
    private plainEdge(mask: THREE.Node<'float'>, xz: THREE.Node<'vec2'>) {
        return mask.add(fbm(xz.mul(3)).sub(0.5).mul(this.uniforms.edgeNoise))
    }

    private maskUv(xz: THREE.Node<'vec2'>) {
        return vec2(xz.x.div(this.mask.width).add(0.5), xz.y.div(this.mask.depth).add(0.5))
    }

    // One clump card, 4 vertical segments so it can bend. The up normal is only for the
    // AO pass (the material is unlit): grass then shades like the ground it stands on.
    private createCardGeometry() {
        const segments = 4
        const position: number[] = []
        const normal: number[] = []
        const cardUv: number[] = []
        const index: number[] = []
        for (let j = 0; j <= segments; j++) {
            for (let i = 0; i <= 1; i++) {
                position.push(i - 0.5, j / segments, 0)
                normal.push(0, 1, 0)
                cardUv.push(i, j / segments)
            }
        }
        for (let j = 0; j < segments; j++) {
            const a = j * 2
            index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }
        const geometry = new THREE.InstancedBufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(cardUv, 2))
        geometry.setIndex(index)
        return geometry
    }

    private setupMaterial() {
        const attributes = this.geometry.attributes
        if (!attributes.aRoot) return
        const material = this.material
        const { density, chaos, windStrength, windScale, windDirection, windTime } = this.uniforms
        const p = this.palettes
        const root = instancedBufferAttribute<'vec4'>(attributes.aRoot as THREE.InstancedBufferAttribute, 'vec4')
        const rand = instancedBufferAttribute<'vec4'>(attributes.aRand as THREE.InstancedBufferAttribute, 'vec4')
        const h = uv().y

        // The exploration mirrors half the cards by negating x, which flips their winding:
        // under a lit or AO pipeline they become back faces with flipped normals. Rotating
        // by the same roll and mirroring the texture instead draws the exact same shapes,
        // all front-facing.
        const mirror = select(fract(rand.z.mul(13.7)).lessThan(0.5), float(-1), float(1))

        // Wind: large gusts travelling downwind, plus a fast per-clump flutter.
        const side = vec2(windDirection.y.negate(), windDirection.x)
        const q = vec2(dot(root.xz, windDirection), dot(root.xz, side).mul(1.7)).mul(windScale)
        const gust = smoothstep(0.25, 0.8, fbm(q.sub(vec2(windTime.mul(1.1), 0))))

        material.positionNode = Fn(() => {
            const card = positionGeometry
            const plain = this.plainEdge(texture(this.mask.texture, this.maskUv(root.xz)).level(float(0)).r, root.xz)
            // Same soil-rim threshold as the ground, so blades stop where the painted grass does.
            const inside = smoothstep(0.5, this.uniforms.soilRim.add(0.5), plain)
            const grow = smoothstep(rand.x.sub(0.08), rand.x.add(0.08), inside.mul(density).mul(1.16).sub(0.08))

            // Camera-facing card whose up axis tips partly with the view.
            const toCam = normalize(cameraPosition.sub(root.xyz))
            const right = normalize(cross(vec3(0, 1, 0), toCam))
            const up = normalize(mix(vec3(0, 1, 0), cross(toCam, right), 0.45))
            const size = root.w.mul(grow).mul(chaos.mul(fract(rand.z.mul(7.31)).sub(0.4)).mul(0.7).add(1))

            // Random roll around the root, plus a droopy curl.
            const roll = rand.w.mul(chaos).mul(1.5)
            const cardX = card.x.mul(cos(roll)).sub(card.y.mul(sin(roll)))
            const cardY = card.x.mul(sin(roll)).add(card.y.mul(cos(roll)))
            const p = root.xyz.add(right.mul(cardX).mul(size)).add(up.mul(cardY).mul(size)).toVar()
            p.addAssign(right.mul(rand.w).mul(h).mul(h).mul(size).mul(0.5))
            p.addAssign(vec3(toCam.x, 0, toCam.z).mul(fract(rand.z.mul(3.17)).sub(0.5)).mul(h).mul(size).mul(chaos))

            const sway = sin(windTime.mul(2.3).add(rand.z.mul(6.283)).add(q.x.mul(3)))
            const flutter = sin(windTime.mul(7).add(rand.z.mul(40)).add(card.x.mul(mirror).mul(5))).mul(0.12)
            const amount = windStrength.mul(gust.mul(0.85).add(sway.mul(0.14)).add(flutter.mul(gust.add(0.3))))
            const bend = h.mul(h).mul(size)
            const push = windDirection.mul(amount).add(side.mul(flutter).mul(windStrength).mul(0.35)).mul(bend).mul(0.75)
            p.addAssign(vec3(push.x, amount.mul(amount).mul(bend).mul(-0.22), push.y))
            return p
        })()

        // Per-clump values only depend on the root: computed once per vertex, not per pixel.
        const noise = {
            broad: vertexStage(fbm(root.xz.mul(0.42))),
            patchy: vertexStage(fbm(root.xz.mul(1.25).add(17))),
            warm: vertexStage(fbm(root.xz.mul(0.8).add(41))),
        }
        const sheen = vertexStage(smoothstep(0.35, 1, gust.mul(windStrength)))
        const cloud = vertexStage(
            smoothstep(0.3, 0.7, valueNoise(root.xz.mul(0.22).sub(windDirection.mul(windTime).mul(0.12)))),
        )

        const type = rand.y
        const cardU = select(mirror.lessThan(0), uv().x.oneMinus(), uv().x)
        const atlasUv = vec2(cardU, h).add(vec2(mod(type, 2), floor(type.div(2)).oneMinus())).mul(0.5)
        const sample = texture(this.atlas, atlasUv)

        // Keep coverage when mipmaps thin the strokes out.
        const atlasSize = this.atlas.image.width as number
        const px = atlasUv.mul(atlasSize)
        const lod = max(0, log2(max(dot(dFdx(px), dFdx(px)), dot(dFdy(px), dFdy(px)))).mul(0.5))
        material.opacityNode = sample.a.mul(lod.min(this.alphaMipBoostMaxLod).mul(this.alphaMipBoost).add(1))
        material.alphaTest = this.alphaCutoff

        material.colorNode = Fn(() => {
            const value = sample.r
            const petal = smoothstep(0.4, 0.7, sample.g)
            const t = clamp(h.mul(0.85).add(value.mul(0.5)).sub(0.12).add(rand.z.sub(0.5).mul(0.28)), 0, 1)
            const c = meadowColor(p, t, noise).toVar()
            c.assign(mix(c, p.mid.mul(1.08), step(2.5, type).mul(0.3)))
            c.mulAssign(fract(rand.z.mul(91.7)).sub(0.5).mul(0.24).add(1))
            c.assign(mix(c, p.petal.mul(value.mul(0.2).add(0.82)), petal))
            // Gust sheen and slow cloud shadows.
            c.addAssign(p.tip.mul(sheen).mul(h).mul(h).mul(0.22))
            c.mulAssign(cloud.mul(0.24).add(0.84))
            return sRGBTransferEOTF(c) as THREE.Node<'vec3'>
        })()
        material.needsUpdate = true
    }

    private setupGui(parent: GUI) {
        const folder = parent.addFolder('grass')
        folder
            .add(this, 'palette', Object.keys(PALETTES))
            .name('palette')
            .onChange((name: PaletteName) => this.setPalette(name))

        const scatter = folder.addFolder('scatter')
        scatter.add(this.uniforms.density, 'value', 0, 1, 0.01).name('density')
        const rescatter = () => this.scatter()
        scatter.add(this.scatterParams, 'perSquareMetre', 4, 120, 1).name('clumps / m²').onFinishChange(rescatter)
        scatter.add(this.scatterParams, 'bladeSize', 0.1, 1.5, 0.01).name('clump size').onFinishChange(rescatter)
        scatter.add(this.scatterParams, 'bunchRange', 0, 1, 0.01).name('bunch range').onFinishChange(rescatter)
        scatter.add(this.scatterParams, 'bunchScale', 0, 1, 0.01).name('bunch scale').onFinishChange(rescatter)
        scatter.add(this.scatterParams, 'flowerMix', 0, 1, 0.01).name('flower mix').onFinishChange(rescatter)
        scatter.add(this.scatterParams, 'rootSink', 0, 0.2, 0.005).name('root sink').onFinishChange(rescatter)
        scatter.add(this.uniforms.chaos, 'value', 0, 1, 0.01).name('fluff / chaos')
        const seed = scatter.add(this.scatterParams, 'seed', 0, 9999, 1).name('seed').onFinishChange(rescatter)
        scatter
            .add(
                {
                    randomize: () => {
                        this.scatterParams.seed = Math.floor(Math.random() * 10000)
                        seed.updateDisplay()
                        rescatter()
                    },
                },
                'randomize',
            )
            .name('randomize seed')

        const wind = folder.addFolder('wind')
        wind.add(this.wind, 'paused').name('pause')
        wind.add(this.wind, 'speed', 0, 4, 0.05).name('speed')
        wind.add(this.uniforms.windStrength, 'value', 0, 2, 0.01).name('strength')
        wind.add(this.uniforms.windScale, 'value', 0.1, 1.5, 0.01).name('gust scale')
        wind.add(this.wind, 'direction', -180, 180, 1).name('direction (°)').onChange((d: number) => this.setWindDirection(d))

        const edge = folder.addFolder('plain edge')
        edge.add(this.uniforms.edgeNoise, 'value', 0, 0.6, 0.01).name('edge noise').onFinishChange(rescatter)
        edge.add(this.uniforms.soilRim, 'value', 0.02, 0.5, 0.01).name('soil rim')

        const shading = folder.addFolder('alpha')
        shading.add(this, 'alphaCutoff', 0, 1, 0.01).name('cutoff').onChange((v: number) => {
                this.material.alphaTest = v
                this.material.needsUpdate = true
            })
        shading.add(this, 'alphaMipBoost', 0, 1, 0.01).name('mip boost').onFinishChange(() => this.setupMaterial())
        shading.add(this, 'alphaMipBoostMaxLod', 0, 10, 0.1).name('mip boost max lod').onFinishChange(() => this.setupMaterial())
        return folder
    }
}
