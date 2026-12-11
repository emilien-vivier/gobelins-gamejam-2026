import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import GUI from 'lil-gui'
import PlasticLook from '@gob/plastic/PlasticLook'
import StudioLighting from '@gob/plastic/StudioLighting'
import { lookFor, lookNames } from '@gob/plastic/looks'
import { compressGlb, compressionOf, inspectGlb, type GlbStats } from './compress'
import { CUSTOM_DEFAULTS, PRESETS, type CompressSettings } from './presets'
import { readManifest, useVersion, type ManifestEntry } from './store'

/*
 * GLB compression tool (dev only: `pnpm start:tools-glb-compress` from the repo root).
 *
 * Pick a .glb from models/production/: the tool makes every version of PRESETS (plus a
 * custom one tuned in the GUI) in memory, and shows them with the game's PlasticLook and
 * StudioLighting so they can be compared on the same camera. Keys 1-9 switch version, hold
 * Space to see the original. Nothing is written until "use this version", which replaces
 * the .glb in models/production/ and records the choice in models/production/compression.json.
 * Assets are never compressed automatically: an asset still being worked on keeps its plain export.
 */

// Every production .glb, as URLs (Vite serves them from models/production/).
const glbUrls = import.meta.glob<string>('../../models/production/**/*.glb', { query: '?url', import: 'default', eager: true })
const assets = Object.entries(glbUrls)
    .map(([file, url]) => ({ name: file.split('/').pop()!.replace(/\.glb$/, ''), file: file.replace('../../models/production/', ''), url }))
    .sort((a, b) => a.name.localeCompare(b.name))

// View values of the tool itself.
const VIEW = { fov: 32, ground: 40, frameDistance: 1.25, turntableSpeed: 0.4, maxPixelRatio: 2 }

const canvas = document.getElementById('view') as HTMLCanvasElement
const statusEl = document.getElementById('status') as HTMLDivElement
const tableEl = document.getElementById('versions') as HTMLTableSectionElement
const warningEl = document.getElementById('warning') as HTMLDivElement

// Renderer setup as in the game (apps/game/src/utils/Renderer.ts): no tone mapping, the look applies its own.
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true })
renderer.toneMapping = THREE.NoToneMapping
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.setPixelRatio(Math.min(devicePixelRatio, VIEW.maxPixelRatio))
await renderer.init()

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(VIEW.fov, 1, 0.1, 100)
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.maxPolarAngle = Math.PI * 0.495
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

interface Version {
    id: string
    label: string
    /** null for the original file. */
    settings: CompressSettings | null
    glb: Uint8Array
    stats: GlbStats
    model: THREE.Object3D
    /** Milliseconds to make it (0 for the original). */
    time: number
}

interface Open {
    asset: (typeof assets)[number]
    versions: Version[]
    look: PlasticLook | null
    lighting: StudioLighting
}

let current: Open | null = null
let openToken = 0
let manifest: Record<string, ManifestEntry> = {}

const state = {
    asset: assets[0]?.name ?? '',
    version: '',
    holdOriginal: false,
    plasticLook: true,
    wireframe: false,
    turntable: false,
}
const custom: CompressSettings = { ...CUSTOM_DEFAULTS }

const gui = new GUI({ title: 'GLB compression' })
if (assets.length) gui.add(state, 'asset', assets.map((a) => a.name)).onChange((name: string) => open(name))
let versionController = gui.add(state, 'version', ['original'])
gui.add(state, 'plasticLook').name('plastic look').onChange(() => current && open(current.asset.name))
gui.add(state, 'wireframe').onChange(() => applyWireframe())
gui.add(state, 'turntable')
const actions = {
    use: () => pick(),
    download: () => download(),
    remakeCustom: () => remakeCustom(),
}
gui.add(actions, 'use').name('✅ use this version (replaces the .glb)')
gui.add(actions, 'download').name('download this version')

const customFolder = gui.addFolder('custom version')
customFolder.add(custom, 'geometry', ['none', 'quantize', 'meshopt'])
customFolder.add(custom, 'meshoptLevel', ['medium', 'high']).name('meshopt level')
customFolder.add(custom, 'positionBits', 8, 16, 1).name('position bits')
customFolder.add(custom, 'normalBits', 6, 16, 1).name('normal bits')
customFolder.add(custom, 'texcoordBits', 8, 16, 1).name('UV bits')
customFolder.add(custom, 'simplifyRatio', 0.05, 1, 0.05).name('simplify (keep)')
customFolder.add(custom, 'simplifyError', 0.0001, 0.05, 0.0001).name('simplify max error')
customFolder.add(actions, 'remakeCustom').name('remake custom version')
customFolder.close()

function setStatus(text: string, error = false) {
    statusEl.textContent = text
    statusEl.classList.toggle('error', error)
}

async function open(name: string) {
    const asset = assets.find((a) => a.name === name)
    if (!asset) return
    const token = ++openToken
    close()
    setStatus(`Loading ${name}…`)
    try {
        manifest = await readManifest().catch(() => ({}))
        const original = new Uint8Array(await (await fetch(asset.url)).arrayBuffer())
        const lookName = lookNames.includes(name) ? name : null
        const look = state.plasticLook && lookName ? new PlasticLook(structuredClone(lookFor(lookName))) : null
        const lightingConfig = lookFor(lookName ?? lookNames[0]).scene
        const lighting = new StudioLighting(scene, renderer, lightingConfig, { width: VIEW.ground, depth: VIEW.ground })
        scene.background = new THREE.Color(lightingConfig.background)
        const open: Open = { asset, versions: [], look, lighting }
        current = open

        const add = async (id: string, label: string, settings: CompressSettings | null) => {
            const start = performance.now()
            const made = settings ? await compressGlb(original, settings) : { glb: original, stats: await inspectGlb(original) }
            const time = settings ? performance.now() - start : 0
            const model = await parse(made.glb, look)
            if (token !== openToken) return
            model.visible = false
            scene.add(model)
            open.versions.push({ id, label, settings, glb: made.glb, stats: made.stats, model, time })
            renderTable()
        }

        await add('original', 'original (file as is)', null)
        if (token !== openToken) return
        frame(open.versions[0].model)
        lighting.setTarget(new THREE.Box3().setFromObject(open.versions[0].model).getCenter(new THREE.Vector3()))
        show(open.versions[0].id)
        showWarning(open.versions[0].stats)

        for (const [i, preset] of PRESETS.entries()) {
            setStatus(`${name}: making version ${i + 1} of ${PRESETS.length + 1}…`)
            await add(preset.id, preset.label, preset.settings)
            if (token !== openToken) return
        }
        await add('custom', 'custom (GUI)', { ...custom })
        if (token !== openToken) return

        versionController = versionController.options(open.versions.map((v) => v.id))
        const picked = manifest[name]?.version
        show(open.versions.some((v) => v.id === picked) ? picked! : 'original')
        setStatus(`${name}: ${open.versions.length} versions ready. Nothing written yet.`)
    } catch (error) {
        console.error(error)
        if (token === openToken) setStatus(`${name}: ${error instanceof Error ? error.message : error}`, true)
    }
}

async function parse(glb: Uint8Array, look: PlasticLook | null) {
    const buffer = glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) as ArrayBuffer
    const gltf = await loader.parseAsync(buffer, '')
    const model = gltf.scene as unknown as THREE.Object3D
    model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        object.castShadow = true
        object.receiveShadow = true
    })
    look?.apply(model)
    return model
}

function close() {
    if (!current) return
    for (const version of current.versions) disposeModel(version.model)
    current.look?.dispose()
    current.lighting.dispose()
    current = null
    tableEl.innerHTML = ''
    warningEl.hidden = true
}

function disposeModel(model: THREE.Object3D) {
    model.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
    })
    model.removeFromParent()
}

/** Shows one version (the camera stays put, so switching compares the same view). */
function show(id: string) {
    if (!current) return
    state.version = id
    versionController.updateDisplay()
    updateVisibility()
    renderTable()
}

function updateVisibility() {
    if (!current) return
    const id = state.holdOriginal ? 'original' : state.version
    for (const version of current.versions) version.model.visible = version.id === id
    applyWireframe()
}

function applyWireframe() {
    current?.versions.forEach((version) =>
        version.model.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return
            for (const material of [object.material].flat() as THREE.Material[]) (material as THREE.MeshStandardMaterial).wireframe = state.wireframe
        }),
    )
}

function selected() {
    return current?.versions.find((v) => v.id === state.version) ?? null
}

async function remakeCustom() {
    if (!current) return
    const open = current
    const index = open.versions.findIndex((v) => v.id === 'custom')
    if (index < 0) return
    setStatus('Making the custom version…')
    try {
        const original = open.versions[0].glb
        const start = performance.now()
        const made = await compressGlb(original, { ...custom })
        const model = await parse(made.glb, open.look)
        if (current !== open) return disposeModel(model)
        disposeModel(open.versions[index].model)
        scene.add(model)
        open.versions[index] = { ...open.versions[index], settings: { ...custom }, glb: made.glb, stats: made.stats, model, time: performance.now() - start }
        show('custom')
        setStatus('Custom version remade.')
    } catch (error) {
        setStatus(`Custom version failed: ${error instanceof Error ? error.message : error}`, true)
    }
}

async function pick() {
    const open = current
    const version = selected()
    if (!open || !version) return
    if (!version.settings) return setStatus('The original is already the file: nothing to write.')
    try {
        const path = await useVersion(open.asset.file, version.glb, version.id, version.settings)
        setStatus(`Saved ${version.label} to ${path} and compression.json. Re-open the asset to compress again from it.`)
        manifest = await readManifest().catch(() => manifest)
        renderTable()
    } catch (error) {
        setStatus(`Not saved: ${error instanceof Error ? error.message : error}`, true)
    }
}

function download() {
    const version = selected()
    if (!current || !version) return
    const url = URL.createObjectURL(new Blob([version.glb as BlobPart], { type: 'model/gltf-binary' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: `${current.asset.name}.${version.id}.glb` })
    link.click()
    URL.revokeObjectURL(url)
}

function showWarning(stats: GlbStats) {
    const used = compressionOf(stats.extensions)
    const entry = current ? manifest[current.asset.name] : undefined
    warningEl.hidden = used.length === 0
    warningEl.textContent = used.length
        ? `This file is already compressed (${used.join(', ')}${entry ? `, "${entry.version}" picked on ${entry.date}` : ''}). Versions start from it; export again from Blender to start from the plain file.`
        : ''
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`

function renderTable() {
    if (!current) return
    const original = current.versions[0]?.stats
    const picked = manifest[current.asset.name]?.version
    tableEl.innerHTML = ''
    current.versions.forEach((version, i) => {
        const row = tableEl.insertRow()
        row.classList.toggle('selected', version.id === state.version)
        row.title = version.settings ? JSON.stringify(version.settings) : current!.asset.file
        const cells = [
            `${i + 1}`,
            version.label + (version.id === picked ? ' ✅' : ''),
            kb(version.stats.bytes),
            original ? `${Math.round((version.stats.bytes / original.bytes) * 100)}%` : '',
            version.stats.triangles.toLocaleString('en'),
            version.time ? `${Math.round(version.time)} ms` : '',
        ]
        for (const text of cells) row.insertCell().textContent = text
        row.addEventListener('click', () => show(version.id))
    })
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
    controls.minDistance = radius * 0.1
    controls.maxDistance = distance * 4
}

addEventListener('keydown', (event) => {
    if (!current || (event.target as HTMLElement).matches('input, textarea, select')) return
    const index = Number(event.key) - 1
    if (index >= 0 && index < current.versions.length) show(current.versions[index].id)
    if (event.code === 'Space' && !event.repeat) {
        event.preventDefault()
        state.holdOriginal = true
        updateVisibility()
    }
    if (event.key.toLowerCase() === 'w') {
        state.wireframe = !state.wireframe
        gui.controllersRecursive().forEach((controller) => controller.updateDisplay())
        applyWireframe()
    }
})
addEventListener('keyup', (event) => {
    if (event.code !== 'Space') return
    state.holdOriginal = false
    updateVisibility()
})
versionController.onChange((id: string) => show(id))

function resize() {
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

const timer = new THREE.Timer()
renderer.setAnimationLoop((time) => {
    timer.update(time)
    const delta = timer.getDelta()
    if (current && state.turntable) for (const version of current.versions) version.model.rotation.y += delta * VIEW.turntableSpeed
    controls.update()
    renderer.render(scene, camera)
})

if (assets.length) open(state.asset)
else setStatus('No .glb in models/production/.', true)
