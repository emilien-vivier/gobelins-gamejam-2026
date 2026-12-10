import type { Source } from '../utils/Ressources'
// The .glb stays in models/production/ (its single home); Vite serves it in dev and copies
// it into the build, so nothing is duplicated into public/.
import tractorUrl from '../../../../models/production/vehicles/VH_Tractor_A.glb?url'

// Assets to preload before the world is created. Paths are relative to /public, or URLs
// from a Vite `?url` import.
// e.g. { name: 'model', type: 'GLTFModel', path: ['model.glb'] }
//      { name: 'color', type: 'texture', path: ['color.jpg'] }
const sources: Source[] = [
    { name: 'terrainMap', type: 'texture', path: ['ressources/utils/terrain.jpg'] },
    { name: 'tractor', type: 'GLTFModel', path: [tractorUrl] },
]

export default sources
