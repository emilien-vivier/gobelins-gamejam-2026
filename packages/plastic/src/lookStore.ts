import { formatLook } from './lookFile'
import type { PlasticLookConfig } from './types'

// Client side of the dev server's look file route (packages/plastic/vite/lookFilesPlugin.mjs).
// Only the dev servers (`pnpm start:game`, `pnpm start:tools-plastic-tuner`) serve it: a production build has no way to write files.
export const LOOK_ROUTE = '/__plastic-look/'

/** Names of the look files in the repo. */
export async function listRepoLooks(): Promise<string[]> {
    const response = await fetch(LOOK_ROUTE)
    if (!response.ok) throw new Error(`listing looks failed (${response.status})`)
    return (await response.json()).names
}

/** The look file text in the repo, or null if the asset has none yet. */
export async function readRepoLook(assetName: string): Promise<string | null> {
    const response = await fetch(LOOK_ROUTE + encodeURIComponent(assetName))
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`reading ${assetName} failed (${response.status})`)
    return response.text()
}

/** Writes `packages/plastic/src/looks/<assetName>.look.json`. Returns the repo path written. */
export async function saveRepoLook(assetName: string, config: PlasticLookConfig): Promise<string> {
    const response = await fetch(LOOK_ROUTE + encodeURIComponent(assetName), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: formatLook(config),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error ?? `saving ${assetName} failed (${response.status})`)
    return result.path
}
