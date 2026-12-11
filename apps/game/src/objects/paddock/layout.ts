import { mulberry32 } from '../grass/random'

/** Fence variants, by their .glb name in models/production/props/ (Émilien: no broken fence C). */
export type FenceVariant = 'PR_Fence_A' | 'PR_Fence_B'

/** A rectangle on the ground (m), e.g. a blue zone of the terrain map. */
export interface Zone {
    minX: number
    maxX: number
    minZ: number
    maxZ: number
}

export interface PaddockParams {
    /** Space kept between a zone's edge and its fences (m); 0 fills the whole zone. */
    zoneMargin: number
    /** Width of one fence panel, post to post outside (m): 1.76 for PR_Fence_A/B. */
    panelWidth: number
    /** Depth of one fence panel (m): 0.18 for PR_Fence_A/B. */
    panelDepth: number
    /** Distance from a panel's end to the centre of its end post (m). */
    postInset: number
    /** Smallest and largest turn of the tractor away from facing the camera (radians), to either side. */
    tractorAngleMin: number
    tractorAngleMax: number
    /** Distance the tractor centre keeps from its slot's edges (m). */
    tractorMargin: number
    /** The house's footprint (m), width along X and depth along Z of the .glb: 5.90 x 5.24 for EN_House_A. */
    houseWidth: number
    houseDepth: number
    /** Largest turn of the house away from facing the camera (radians), to either side. */
    houseAngleMax: number
    seed: number
}

export interface Placement {
    x: number
    z: number
    /** Rotation around Y (radians). */
    rotation: number
}

export interface FencePlacement extends Placement {
    variant: FenceVariant
    /** Stretch along the panel's width, so whole panels fill a side exactly. */
    stretch: number
}

export interface Paddock {
    centerX: number
    centerZ: number
    width: number
    depth: number
}

export interface PaddockLayout {
    paddocks: Paddock[]
    fences: FencePlacement[]
    /** Null when it doesn't spawn, or there is no zone to put it in. */
    tractor: Placement | null
    /** Null when no slot is left for it (fewer than three zones). */
    house: Placement | null
    /** Index of the zone holding the paddock, the tractor and the house. */
    fenceSlot?: number
    tractorSlot?: number
    houseSlot?: number
}

/**
 * The blue zones are slots (Émilien, 2026-12-11): one slot, picked at random, gets a
 * rectangular paddock filling it, and another slot, also picked at random, gets the
 * tractor, turned at an angle but with its front towards the camera, and a third one the
 * house, door towards the camera. All always spawn when there are enough zones; with a
 * single zone the paddock and the tractor share it, the tractor inside the paddock. The same zones
 * and params always give the same layout (seeded), so a layout seen in the GUI can be kept.
 *
 * The panels run end to end with no gap: each side holds a whole number of panels, stretched
 * a little along their width to fill it exactly. The front and back sides run the full
 * width; the left and right sides run between them, on the line of their corner posts, so
 * every corner closes.
 *
 * A fence .glb faces +Z with its width along X, so a panel on a side along X keeps its
 * rotation and a panel on a side along Z is turned a quarter. Each panel faces outwards.
 */
export function layoutPaddocks(zones: Zone[], params: PaddockParams, camera = { x: 0, z: 0 }): PaddockLayout {
    if (!zones.length) return { paddocks: [], fences: [], tractor: null, house: null }
    const random = mulberry32(params.seed)
    const signed = () => random() * 2 - 1
    const pick = (count: number) => Math.min(count - 1, Math.floor(random() * count))

    const fenceSlot = pick(zones.length)
    // Any other slot for the tractor: skip over the fence slot.
    let tractorSlot = fenceSlot
    if (zones.length > 1) {
        tractorSlot = pick(zones.length - 1)
        if (tractorSlot >= fenceSlot) tractorSlot++
    }

    const zone = zones[fenceSlot]
    const minX = zone.minX + params.zoneMargin
    const maxX = zone.maxX - params.zoneMargin
    const minZ = zone.minZ + params.zoneMargin
    const maxZ = zone.maxZ - params.zoneMargin
    const paddock: Paddock = { centerX: (minX + maxX) / 2, centerZ: (minZ + maxZ) / 2, width: maxX - minX, depth: maxZ - minZ }

    const halfDepth = params.panelDepth / 2
    const fences: FencePlacement[] = []
    const variant = (): FenceVariant => (random() < 0.5 ? 'PR_Fence_A' : 'PR_Fence_B')
    // `count` panels from (x0, z0) along (dx, dz) over `length`, all with `rotation`.
    const run = (x0: number, z0: number, dx: number, dz: number, length: number, rotation: number) => {
        const count = Math.max(1, Math.round(length / params.panelWidth))
        const step = length / count
        for (let i = 0; i < count; i++) {
            const t = (i + 0.5) * step
            fences.push({ variant: variant(), x: x0 + dx * t, z: z0 + dz * t, rotation, stretch: step / params.panelWidth })
        }
        return step / params.panelWidth
    }

    // Front (+Z) and back (-Z) span the whole width, their outer face on the zone's edge.
    const stretch = run(minX, maxZ - halfDepth, 1, 0, paddock.width, 0)
    run(minX, minZ + halfDepth, 1, 0, paddock.width, Math.PI)
    // Right (+X) and left (-X) fit between the front and back panels, in line with their corner posts.
    const sideX = params.postInset * stretch
    const sideLength = Math.max(0, paddock.depth - 2 * params.panelDepth)
    run(maxX - sideX, minZ + params.panelDepth, 0, 1, sideLength, Math.PI / 2)
    run(minX + sideX, minZ + params.panelDepth, 0, 1, sideLength, -Math.PI / 2)

    // The tractor keeps `tractorMargin` from its slot's edges (or from the fences when it shares the paddock).
    const room = zones[tractorSlot] === zone ? { minX, maxX, minZ, maxZ } : zones[tractorSlot]
    const roomX = Math.max(0, (room.maxX - room.minX) / 2 - params.tractorMargin)
    const roomZ = Math.max(0, (room.maxZ - room.minZ) / 2 - params.tractorMargin)
    const x = (room.minX + room.maxX) / 2 + signed() * roomX
    const z = (room.minZ + room.maxZ) / 2 + signed() * roomZ
    // The .glb's front is +Z, so this rotation points it at the camera; then turn it a random
    // angle to one side, so it stands at a slant but still shows its front (Émilien, 2026-12-11).
    const facing = Math.atan2(camera.x - x, camera.z - z)
    const side = random() < 0.5 ? -1 : 1
    const angle = params.tractorAngleMin + random() * (params.tractorAngleMax - params.tractorAngleMin)
    const tractor: Placement = { x, z, rotation: facing + side * angle }

    // The house gets a third slot (Émilien, 2026-12-11), drawn last so the paddock and the
    // tractor stay where a seed put them before the house existed.
    const free = zones.map((_, i) => i).filter((i) => i !== fenceSlot && i !== tractorSlot)
    let house: Placement | null = null
    let houseSlot: number | undefined
    if (free.length) {
        houseSlot = free[pick(free.length)]
        const slot = zones[houseSlot]
        // Door (+Z) towards the camera, turned a little to a random side.
        const cx = (slot.minX + slot.maxX) / 2
        const cz = (slot.minZ + slot.maxZ) / 2
        const rotation = Math.atan2(camera.x - cx, camera.z - cz) + signed() * params.houseAngleMax
        house = { ...placeInside(slot, params.houseWidth, params.houseDepth, rotation, signed(), signed()), rotation }
    }
    return { paddocks: [paddock], fences, tractor, house, fenceSlot, tractorSlot, houseSlot }
}

/**
 * A spot for a `width` x `depth` footprint turned by `rotation` that keeps it whole inside
 * `zone`; `u` and `v` (-1..1) pick where in the room left. Centred when it doesn't fit.
 */
export function placeInside(zone: Zone, width: number, depth: number, rotation: number, u: number, v: number) {
    const cos = Math.abs(Math.cos(rotation))
    const sin = Math.abs(Math.sin(rotation))
    // Half size of the turned footprint's bounding box on the ground.
    const halfX = (width * cos + depth * sin) / 2
    const halfZ = (width * sin + depth * cos) / 2
    const roomX = Math.max(0, (zone.maxX - zone.minX) / 2 - halfX)
    const roomZ = Math.max(0, (zone.maxZ - zone.minZ) / 2 - halfZ)
    return { x: (zone.minX + zone.maxX) / 2 + u * roomX, z: (zone.minZ + zone.maxZ) / 2 + v * roomZ }
}
