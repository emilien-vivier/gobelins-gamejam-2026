import { Document, WebIO, type Transform } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, meshopt, prune, quantize, simplify, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import type { CompressSettings } from './presets'

// Extensions that mean a .glb was already compressed (by this tool or something else).
export const COMPRESSION_EXTENSIONS = ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_draco_mesh_compression']

export interface GlbStats {
    bytes: number
    triangles: number
    extensions: string[]
    /** Animation clips, by name: compression must keep them all. */
    animations: string[]
    skinned: boolean
}

/** Names of the gltf-transform steps a version runs, in order. */
export function stepNames(settings: CompressSettings): string[] {
    const steps = ['dedup', 'prune', 'weld']
    if (settings.simplifyRatio < 1) steps.push('simplify')
    if (settings.geometry === 'quantize') steps.push('quantize')
    if (settings.geometry === 'meshopt') steps.push(`meshopt-${settings.meshoptLevel}`)
    return steps
}

/** The compression extensions a file uses (empty = not compressed). */
export function compressionOf(extensions: string[]): string[] {
    return extensions.filter((name) => COMPRESSION_EXTENSIONS.includes(name))
}

function transforms(settings: CompressSettings): Transform[] {
    const bits = { quantizePosition: settings.positionBits, quantizeNormal: settings.normalBits, quantizeTexcoord: settings.texcoordBits }
    const list: Transform[] = [dedup(), prune(), weld()]
    if (settings.simplifyRatio < 1) list.push(simplify({ simplifier: MeshoptSimplifier, ratio: settings.simplifyRatio, error: settings.simplifyError }))
    if (settings.geometry === 'quantize') list.push(quantize(bits))
    if (settings.geometry === 'meshopt') list.push(meshopt({ encoder: MeshoptEncoder, level: settings.meshoptLevel, ...bits }))
    return list
}

let io: WebIO | null = null
async function getIO() {
    if (io) return io
    await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready])
    io = new WebIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
    return io
}

export function statsOf(document: Document, bytes: number): GlbStats {
    let triangles = 0
    for (const mesh of document.getRoot().listMeshes()) {
        for (const primitive of mesh.listPrimitives()) {
            const count = primitive.getIndices()?.getCount() ?? primitive.getAttribute('POSITION')?.getCount() ?? 0
            triangles += Math.floor(count / 3)
        }
    }
    const root = document.getRoot()
    return {
        bytes,
        triangles,
        extensions: root.listExtensionsUsed().map((extension) => extension.extensionName),
        animations: root.listAnimations().map((animation) => animation.getName()),
        skinned: root.listSkins().length > 0,
    }
}

/** Reads a .glb's stats without changing it. */
export async function inspectGlb(glb: Uint8Array): Promise<GlbStats> {
    const document = await (await getIO()).readBinary(glb)
    return statsOf(document, glb.byteLength)
}

/** One compressed version of a .glb. Never writes anything: the bytes stay in memory. */
export async function compressGlb(glb: Uint8Array, settings: CompressSettings): Promise<{ glb: Uint8Array; stats: GlbStats }> {
    const reader = await getIO()
    const document = await reader.readBinary(glb)
    document.setLogger(quietLogger)
    await document.transform(...transforms(settings))
    const out = await reader.writeBinary(document)
    return { glb: out, stats: statsOf(document, out.byteLength) }
}

// gltf-transform logs every pruned accessor; the tool shows its own status instead.
const quietLogger = { debug() {}, info() {}, warn: console.warn, error: console.error } as unknown as Parameters<Document['setLogger']>[0]
