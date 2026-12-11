import type { CompressSettings } from './presets'

// Client side of the dev server route (vite/compressedFilesPlugin.mjs).
const ROUTE = '/__glb-compress/'

export interface ManifestEntry {
    file: string
    version: string
    settings: CompressSettings
    bytesBefore: number
    bytes: number
    date: string
}

/** models/production/compression.json: the version picked for each asset. */
export async function readManifest(): Promise<Record<string, ManifestEntry>> {
    const response = await fetch(ROUTE + 'manifest')
    if (!response.ok) throw new Error(`reading compression.json failed (${response.status})`)
    return response.json()
}

/** Replaces models/production/<file> with `glb` and records the choice. Returns the path written. */
export async function useVersion(file: string, glb: Uint8Array, version: string, settings: CompressSettings): Promise<string> {
    const query = new URLSearchParams({ version, settings: JSON.stringify(settings) })
    const response = await fetch(`${ROUTE}${file}?${query}`, { method: 'PUT', headers: { 'Content-Type': 'model/gltf-binary' }, body: glb as BufferSource })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error ?? `writing ${file} failed (${response.status})`)
    return result.path
}
