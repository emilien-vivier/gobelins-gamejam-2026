import type { Source } from '../utils/Ressources'
// The .glb stay in models/production/ (their single home); Vite serves them in dev and copies
// them into the build, so nothing is duplicated into public/.
import cowUrl from '../../../../models/production/characters/CH_Cow_A.glb?url'
import handUrl from '../../../../models/production/characters/CH_Hand_A.glb?url'
import udderUrl from '../../../../models/production/props/PR_Udder_A.glb?url'
import udderRiggedUrl from '../../../../models/production/props/PR_Udder_B.glb?url'
import teatUrl from '../../../../models/production/props/PR_Teat_A.glb?url'
import ringUrl from '../../../../models/production/props/PR_MilkRing_A.glb?url'
import bucketUrl from '../../../../models/production/props/PR_MilkBucket_A.glb?url'
import fenceUrl from '../../../../models/production/props/PR_Fence_A.glb?url'
import houseUrl from '../../../../models/production/environment/EN_House_A.glb?url'

// Assets to preload before the world is created, named like their .glb (which also names their
// look file). Paths are relative to /public, or URLs from a Vite `?url` import.
const sources: Source[] = [
    { name: 'CH_Cow_A', type: 'GLTFModel', path: [cowUrl] },
    { name: 'CH_Hand_A', type: 'GLTFModel', path: [handUrl] },
    { name: 'PR_Udder_A', type: 'GLTFModel', path: [udderUrl] },
    { name: 'PR_Udder_B', type: 'GLTFModel', path: [udderRiggedUrl] },
    { name: 'PR_Teat_A', type: 'GLTFModel', path: [teatUrl] },
    { name: 'PR_MilkRing_A', type: 'GLTFModel', path: [ringUrl] },
    { name: 'PR_MilkBucket_A', type: 'GLTFModel', path: [bucketUrl] },
    { name: 'PR_Fence_A', type: 'GLTFModel', path: [fenceUrl] },
    { name: 'EN_House_A', type: 'GLTFModel', path: [houseUrl] },
]

export default sources
