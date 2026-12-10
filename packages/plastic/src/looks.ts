import type { PlasticLookConfig } from './types'

// Every asset's look file: `looks/<AssetName>.look.json`, named like the .glb in
// models/production/ (e.g. VH_Tractor_A.glb -> VH_Tractor_A.look.json). The Plastic look
// tuner (tools/plastic-tuner) writes them; the game only reads them.
const files = import.meta.glob<PlasticLookConfig>('./looks/*.look.json', { eager: true, import: 'default' })

/** Names of the assets that have a look file. */
export const lookNames = Object.keys(files).map((path) => path.slice('./looks/'.length, -'.look.json'.length))

/** The look file of an asset, by its .glb name without extension. */
export function lookFor(assetName: string): PlasticLookConfig {
    const config = files[`./looks/${assetName}.look.json`]
    if (!config) throw new Error(`[looks] no look file for ${assetName}: tune it in the Plastic look tuner (pnpm start:tools-plastic-tuner) and save.`)
    return config
}
