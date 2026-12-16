import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import GUI from 'lil-gui'
import PlasticLook from '@gob/plastic/PlasticLook'
import StudioLighting from '@gob/plastic/StudioLighting'
import { addPlasticLookGui, deepAssign } from '@gob/plastic/lookGui'
import { buildStarterLook, formatLook, isPlasticLook, PALETTE_CELLS, STARTER_DEFAULTS, type PaletteCell } from '@gob/plastic/lookFile'
import { listRepoLooks, readRepoLook, saveRepoLook } from '@gob/plastic/lookStore'
import type { PlasticLookConfig } from '@gob/plastic/types'

/*
 * Plastic look tuner, in the repo (dev only: `pnpm start:tools-plastic-tuner` from the repo root).
 * Port of Émilien's Plastic look tuner artifact (claude.ai/artifact/FZMAAtZskXhpnHJaBD9BGB)
 * onto the game's own code: the same PlasticLook, StudioLighting and WebGPURenderer, so what
 * you tune here is what the game draws.
 *
 * Every .glb in models/production/ is listed. Each asset has its look file
 * packages/plastic/src/looks/<AssetName>.look.json; "save to repo" writes it through
 * the dev server (@gob/plastic/vite, lookFilesPlugin.mjs). An asset with no look file yet gets a starter look:
 * one role per distinct part of its palette, with the gloss its .glb carries, and the
 * global gloss and lighting of an existing look.
 */

// Every production .glb, as URLs (Vite serves them from models/production/).
const glbUrls = import.meta.glob<string>('../../models/production/**/*.glb', { query: '?url', import: 'default', eager: true })
const assets = Object.entries(glbUrls)
    .map(([file, url]) => ({ name: file.split('/').pop()!.replace(/\.glb$/, ''), file: file.replace('../../', ''), url }))
    .sort((a, b) => a.name.localeCompare(b.name))
const duplicates = assets.filter((a, i) => assets.findIndex((b) => b.name === a.name) !== i)
if (duplicates.length) console.warn('[tuner] two .glb files share a name, so they share a look file:', duplicates.map((a) => a.file))

// View values of the tool itself (not part of any look).
const VIEW = { fov: 32, ground: 40, frameDistance: 1.25, turntableSpeed: 0.4, maxPixelRatio: 2 }

const canvas = document.getElementById('view') as HTMLCanvasElement
const statusEl = document.getElementById('status') as HTMLDivElement
const fileInput = document.getElementById('file') as HTMLInputElement

// Renderer setup as in the game (apps/game/src/utils/Renderer.ts): no tone mapping, the look applies its own.
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
renderer.toneMapping = THREE.NoToneMapping
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap // WebGPURenderer has no PCFSoftShadowMap
renderer.setPixelRatio(Math.min(devicePixelRatio, VIEW.maxPixelRatio))
await renderer.init()

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.1, 100)
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.maxPolarAngle = Math.PI * 0.495
// Meshopt: .glb files compressed with tools/glb-compress use EXT_meshopt_compression.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
// How near two palette cells must be to share a role in a starter look.
const starter = { ...STARTER_DEFAULTS }

interface Open {
    name: string
    model: THREE.Object3D
    look: PlasticLook
    lighting: StudioLighting
    folder: GUI
    partFolders: Record<string, GUI>
    parts: GUI
    /** The file's text (or the starter's), to tell unsaved changes and to revert. */
    baseline: string
    hasFile: boolean
}
let current: Open | null = null
let openToken = 0

const gui = new GUI({ title: 'Plastic look tuner' })
const state = { asset: assets[0]?.name ?? '', turntable: false }
if (assets.length) gui.add(state, 'asset', assets.map((a) => a.name)).name('asset').onChange((name: string) => open(name))
gui.add(state, 'turntable')

function setStatus(text: string, dirty = false) {
    statusEl.textContent = text
    statusEl.classList.toggle('dirty', dirty)
}

function updateStatus() {
    if (!current) return
    const file = `looks/${current.name}.look.json`
    const dirty = formatLook(current.look.config) !== current.baseline
    if (!current.hasFile) setStatus(`${current.name}: no look file yet. Save to repo creates ${file}.`, true)
    else if (dirty) setStatus(`${current.name}: unsaved changes (${file})`, true)
    else setStatus(`${current.name}: same as ${file}`)
}

/**
 * Opens an asset with its look file (or a starter look if it has none). `override` is an
 * imported file, or 'starter' to rebuild the starter look; either shows as unsaved.
 */
async function open(name: string, override?: PlasticLookConfig | 'starter') {
    const asset = assets.find((a) => a.name === name)
    if (!asset) return
    const token = ++openToken
    setStatus(`Loading ${name}…`)
    try {
        const [gltf, saved] = await Promise.all([loader.loadAsync(asset.url), readRepoLook(name)])
        if (token !== openToken) return // another asset was picked meanwhile
        const model = gltf.scene as unknown as THREE.Object3D
        const useStarter = override === 'starter' || (!override && !saved)
        const config: PlasticLookConfig = useStarter
            ? buildStarterLook(PALETTE_CELLS, readPalette(model), await template(), starter)
            : typeof override === 'object'
              ? override
              : JSON.parse(saved!)
        const baseline = saved ?? formatLook(config)
        if (token !== openToken) return
        close()
        mount(name, model, config, baseline, saved !== null)
    } catch (error) {
        console.error(error)
        setStatus(`${name}: ${error instanceof Error ? error.message : error}`, true)
    }
}

/** Global gloss and lighting for a starter look: the first look file in the repo. */
async function template(): Promise<PlasticLookConfig> {
    const names = await listRepoLooks()
    const text = names.length ? await readRepoLook(names[0]) : null
    if (!text) throw new Error('no look file in the repo to start from')
    return JSON.parse(text)
}

function mount(name: string, model: THREE.Object3D, config: PlasticLookConfig, baseline: string, hasFile: boolean) {
    const look = new PlasticLook(config)
    model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        object.castShadow = true
        object.receiveShadow = true
    })
    look.apply(model)
    scene.add(model)

    const lighting = new StudioLighting(scene, renderer, config.scene, { width: VIEW.ground, depth: VIEW.ground })
    lighting.setTarget(model.position)
    applyBackground(config)
    frame(model)

    const folder = gui.addFolder(name)
    const actions = {
        save: async () => {
            if (!current) return
            const open = current
            try {
                const path = await saveRepoLook(open.name, open.look.toJSON())
                open.baseline = formatLook(open.look.config)
                open.hasFile = true
                revert.name('revert to file')
                updateStatus()
                statusEl.textContent += ` Saved to ${path}.`
            } catch (error) {
                setStatus(`Not saved: ${error instanceof Error ? error.message : error}`, true)
            }
        },
        revert: () => {
            if (!current) return
            deepAssign(current.look.config, JSON.parse(current.baseline))
            sync()
        },
        copy: () => {
            if (!current) return
            navigator.clipboard?.writeText(formatLook(current.look.config)).then(
                () => setStatus('Look JSON copied.'),
                () => setStatus('Clipboard blocked: use save to repo instead.', true),
            )
        },
        load: () => fileInput.click(),
        rebuildStarter: () => open(name, 'starter'),
    }
    folder.add(actions, 'save').name(`💾 save to repo (${name}.look.json)`)
    const revert = folder.add(actions, 'revert').name(hasFile ? 'revert to file' : 'revert to starter')
    folder.add(actions, 'copy').name('copy look JSON')
    folder.add(actions, 'load').name('load a .look.json file…')
    const starterFolder = folder.addFolder('starter look (from the .glb palette)')
    starterFolder.add(starter, 'colorTolerance', 0, 0.5, 0.01).name('colour tolerance')
    starterFolder.add(starter, 'glossTolerance', 0, 0.5, 0.01).name('gloss tolerance')
    starterFolder.add(actions, 'rebuildStarter').name('rebuild starter look (replaces the roles)')

    const { parts, partFolders } = addPlasticLookGui(folder, look)
    const lights = lighting.addGui(folder)
    lights.addColor(config.scene, 'background').onChange(() => applyBackground(config))
    for (const child of [...folder.folders, ...parts.folders, ...lights.folders]) child.close()
    parts.open()
    folder.onChange(() => updateStatus())

    current = { name, model, look, lighting, folder, partFolders, parts, baseline, hasFile }
    updateStatus()
}

function close() {
    if (!current) return
    const { model, look, lighting, folder } = current
    folder.destroy()
    lighting.dispose()
    look.dispose()
    model.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
    })
    model.removeFromParent()
    current = null
}

/** Re-applies everything after the whole config changed (revert). */
function sync() {
    if (!current) return
    current.folder.controllersRecursive().forEach((controller) => controller.updateDisplay())
    current.look.update()
    current.lighting.apply()
    current.lighting.rebuildEnv()
    applyBackground(current.look.config)
    updateStatus()
}

function applyBackground(config: PlasticLookConfig) {
    scene.background = new THREE.Color(config.scene.background)
}

/** Points the camera at the model from the tuner's usual three-quarter front view. */
function frame(model: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(model)
    const center = box.getCenter(new THREE.Vector3())
    const radius = Math.max(0.1, box.getSize(new THREE.Vector3()).length() / 2)
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(VIEW.fov / 2))) * VIEW.frameDistance
    controls.target.copy(center)
    camera.position.copy(center).add(new THREE.Vector3(0.55, 0.32, 0.67).normalize().multiplyScalar(distance))
    camera.near = radius / 50
    camera.far = distance * 20
    camera.updateProjectionMatrix()
    controls.minDistance = radius * 0.8
    controls.maxDistance = distance * 4
}

/**
 * What the .glb's palette says about each used cell (colour, roughness, metalness, coat),
 * for a starter look. A cell is used when a triangle's UV centre falls in it.
 */
function readPalette(model: THREE.Object3D): (PaletteCell | null)[] {
    const n = PALETTE_CELLS
    const cellOf = (x: number) => Math.min(n - 1, Math.max(0, Math.floor(x * n)))
    const used = new Set<number>()
    let material: THREE.MeshPhysicalMaterial | null = null

    model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        material ??= object.material as THREE.MeshPhysicalMaterial
        const uv = object.geometry.attributes.uv as THREE.BufferAttribute | undefined
        if (!uv) return
        const index = object.geometry.index
        const count = index ? index.count : uv.count
        for (let t = 0; t + 2 < count; t += 3) {
            let u = 0
            let v = 0
            for (let k = 0; k < 3; k++) {
                const i = index ? index.getX(t + k) : t + k
                u += uv.getX(i)
                v += uv.getY(i)
            }
            used.add(cellOf(v / 3) * n + cellOf(u / 3))
        }
    })
    const m = material as THREE.MeshPhysicalMaterial | null
    if (!m) throw new Error('no mesh in the .glb')

    const base = pixels(m.map)
    const orm = pixels(m.roughnessMap)
    const coat = pixels(m.clearcoatMap)
    const sample = (image: ImageData | null, row: number, col: number, channel: number) => {
        if (!image) return 1
        const x = Math.floor(((col + 0.5) * image.width) / n)
        const y = Math.floor(((row + 0.5) * image.height) / n) // row 0 = top, as glTF images are not flipped
        return image.data[(y * image.width + x) * 4 + channel] / 255
    }
    const hex = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0')

    const cells: (PaletteCell | null)[] = []
    for (let row = 0; row < n; row++) {
        for (let col = 0; col < n; col++) {
            if (!used.has(row * n + col)) {
                cells.push(null)
                continue
            }
            cells.push({
                color: base ? `#${hex(sample(base, row, col, 0))}${hex(sample(base, row, col, 1))}${hex(sample(base, row, col, 2))}` : `#${m.color.getHexString()}`,
                roughness: m.roughness * sample(orm, row, col, 1),
                metalness: m.metalness * sample(orm, row, col, 2),
                clearcoat: (m.clearcoat ?? 0) * sample(coat, row, col, 0),
                clearcoatRoughness: (m.clearcoatRoughness ?? 0) * sample(coat, row, col, 1),
            })
        }
    }
    return cells
}

function pixels(texture: THREE.Texture | null | undefined): ImageData | null {
    const image = texture?.image as (CanvasImageSource & { width: number; height: number }) | undefined
    if (!image?.width) return null
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    context.drawImage(image, 0, 0)
    return context.getImageData(0, 0, image.width, image.height)
}

// Import a look file (e.g. one exported by the old artifact) into the open asset.
fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (!file || !current) return
    try {
        const config = JSON.parse(await file.text())
        if (!isPlasticLook(config)) throw new Error('not a plastic look file (version 1)')
        await open(current.name, config)
    } catch (error) {
        setStatus(`Could not load ${file.name}: ${error instanceof Error ? error.message : error}`, true)
    }
})

// Click (not drag) a part to open its sliders.
const raycaster = new THREE.Raycaster()
let down: { x: number; y: number } | null = null
canvas.addEventListener('pointerdown', (event) => (down = { x: event.clientX, y: event.clientY }))
canvas.addEventListener('pointerup', (event) => {
    if (!current || !down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return
    const rect = canvas.getBoundingClientRect()
    const pointer = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObject(current.model, true)[0]
    if (!hit?.uv) return
    const role = current.look.roleAtUV(hit.uv.x, hit.uv.y)
    current.parts.open()
    for (const [name, folder] of Object.entries(current.partFolders)) {
        if (name === role) folder.open()
        else folder.close()
    }
    current.partFolders[role]?.domElement.scrollIntoView({ block: 'nearest' })
})

addEventListener('keydown', (event) => {
    if (!current || (event.target as HTMLElement).matches('input, textarea')) return
    if (event.key.toLowerCase() === 'c') {
        current.look.config.global.cheap = !current.look.config.global.cheap
        current.look.update()
        sync()
    }
})

function resize() {
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

addEventListener('beforeunload', (event) => {
    if (current && formatLook(current.look.config) !== current.baseline) event.preventDefault()
})

const timer = new THREE.Timer()
renderer.setAnimationLoop((time) => {
    timer.update(time)
    const delta = timer.getDelta()
    if (current && state.turntable) current.model.rotation.y += delta * VIEW.turntableSpeed
    controls.update()
    renderer.render(scene, camera)
})

if (assets.length) open(state.asset)
else setStatus('No .glb in models/production/.', true)
