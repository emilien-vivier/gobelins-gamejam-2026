import { formatPreset } from './preset'
import type { PostPreset } from './types'

// Client side of the dev server's preset route (packages/post/vite/postPresetPlugin.mjs).
// Only the dev servers that add `@gob/post/vite` serve it (none does since the post tuner was removed on 2026-12-16).
export const PRESET_ROUTE = '/__post-preset'

/** Writes `packages/post/src/game.post.json`. Returns the repo path written. */
export async function savePreset(preset: PostPreset): Promise<string> {
    const response = await fetch(PRESET_ROUTE, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: formatPreset(preset),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.error ?? `saving the preset failed (${response.status})`)
    return result.path
}
