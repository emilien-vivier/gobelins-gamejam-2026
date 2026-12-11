import { Document, WebIO } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'
import { compressGlb, compressionOf, stepNames } from '../compress'
import { PRESETS } from '../presets'

const preset = (id: string) => PRESETS.find((p) => p.id === id)!.settings

/** A .glb with one quad (2 triangles), built in memory. */
async function quadGlb() {
    const document = new Document()
    const buffer = document.createBuffer()
    const accessor = (type: 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array | Uint16Array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer)
    const primitive = document
        .createPrimitive()
        .setAttribute('POSITION', accessor('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0])))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])))
        .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])))
        .setIndices(accessor('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3])))
    const mesh = document.createMesh('Quad').addPrimitive(primitive)
    document.createScene().addChild(document.createNode('Quad').setMesh(mesh))
    return new WebIO().writeBinary(document)
}

describe('stepNames', () => {
    it('runs only the clean-up for no geometry compression', () => {
        expect(stepNames({ ...preset('quantize'), geometry: 'none' })).toEqual(['dedup', 'prune', 'weld'])
    })
    it('simplifies before compressing', () => {
        expect(stepNames(preset('simplify-50'))).toEqual(['dedup', 'prune', 'weld', 'simplify', 'meshopt-high'])
    })
})

describe('compressionOf', () => {
    it('keeps only compression extensions', () => {
        expect(compressionOf(['KHR_materials_clearcoat'])).toEqual([])
        expect(compressionOf(['KHR_materials_clearcoat', 'EXT_meshopt_compression', 'KHR_mesh_quantization'])).toEqual(['EXT_meshopt_compression', 'KHR_mesh_quantization'])
    })
})

describe('compressGlb', () => {
    it('quantizes without meshopt', async () => {
        const { stats } = await compressGlb(await quadGlb(), preset('quantize'))
        expect(stats.triangles).toBe(2)
        expect(stats.extensions).toEqual(['KHR_mesh_quantization'])
    })
    it('meshopt adds its extension and keeps the triangles', async () => {
        const { glb, stats } = await compressGlb(await quadGlb(), preset('meshopt'))
        expect(stats.triangles).toBe(2)
        expect(stats.extensions.sort()).toEqual(['EXT_meshopt_compression', 'KHR_mesh_quantization'])
        expect(glb.byteLength).toBe(stats.bytes)
    })
})
