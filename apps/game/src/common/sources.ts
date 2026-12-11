import type { Source } from '../utils/Ressources'
// The .glb stays in models/production/ (its single home); Vite serves it in dev and copies
// it into the build, so nothing is duplicated into public/.
import tractorUrl from '../../../../models/production/vehicles/VH_Tractor_A.glb?url'
import fenceAUrl from '../../../../models/production/props/PR_Fence_A.glb?url'
import fenceBUrl from '../../../../models/production/props/PR_Fence_B.glb?url'
import houseUrl from '../../../../models/production/environment/EN_House_A.glb?url'
import cowUrl from '../../../../models/production/characters/CH_Cow_A.glb?url'

// Assets to preload before the world is created. Paths are relative to /public, or URLs
// from a Vite `?url` import.
// e.g. { name: 'model', type: 'GLTFModel', path: ['model.glb'] }
//      { name: 'color', type: 'texture', path: ['color.jpg'] }
const sources: Source[] = [
    { name: 'terrainMap', type: 'texture', path: ['ressources/utils/terrain.jpg'] },
    { name: 'tractor', type: 'GLTFModel', path: [tractorUrl] },
    // Named like the .glb, so the paddock can find each fence variant by name.
    { name: 'PR_Fence_A', type: 'GLTFModel', path: [fenceAUrl] },
    { name: 'PR_Fence_B', type: 'GLTFModel', path: [fenceBUrl] },
    { name: 'EN_House_A', type: 'GLTFModel', path: [houseUrl] },
    { name: 'CH_Cow_A', type: 'GLTFModel', path: [cowUrl] },
]

export default sources
