import { Document, WebIO } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'
import { compressGlb, compressionOf, stepNames } from '../compress'
import { PRESETS } from '../presets'

const preset = (id: string) => PRESETS.find((p) => p.id === id)!.settings

/** A .glb with one quad (2 triangles), built in memory; `skinned` adds a joint and a clip "Wave". */
async function quadGlb(skinned = false) {
    const document = new Document()
    const buffer = document.createBuffer()
    const accessor = (type: 'VEC4' | 'VEC3' | 'VEC2' | 'SCALAR', array: Float32Array | Uint16Array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer)
    const primitive = document
        .createPrimitive()
        .setAttribute('POSITION', accessor('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0])))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])))
        .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])))
        .setIndices(accessor('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3])))
    const mesh = document.createMesh('Quad').addPrimitive(primitive)
    const node = document.createNode('Quad').setMesh(mesh)
    document.createScene().addChild(node)
    if (skinned) {
        primitive.setAttribute('JOINTS_0', accessor('VEC4', new Uint16Array(16))).setAttribute('WEIGHTS_0', accessor('VEC4', new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])))
        const joint = document.createNode('Joint')
        document.getRoot().listScenes()[0].addChild(joint)
        node.setSkin(document.createSkin().addJoint(joint).setInverseBindMatrices(document.createAccessor().setType('MAT4').setArray(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])).setBuffer(buffer)))
        const sampler = document.createAnimationSampler().setInput(accessor('SCALAR', new Float32Array([0, 1]))).setOutput(accessor('VEC3', new Float32Array([0, 0, 0, 0, 1, 0])))
        document.createAnimation('Wave').addSampler(sampler).addChannel(document.createAnimationChannel().setTargetNode(joint).setTargetPath('translation').setSampler(sampler))
    }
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
    it('keeps the skin and the animation clips, simplified or not', async () => {
        for (const id of ['quantize', 'meshopt-high', 'simplify-50']) {
            const { stats } = await compressGlb(await quadGlb(true), preset(id))
            expect(stats.skinned).toBe(true)
            expect(stats.animations).toEqual(['Wave'])
        }
    })
})
