// Pure logic of the cows in the paddock (no three.js), so it can be unit tested.
// Émilien (2026-12-11): each cow alternates between idle and walk; to walk, it picks a
// point in the paddock and goes there.

/** Where the cows may stand: the paddock's inside, already shrunk by their margin (m). */
export interface Area {
    minX: number
    maxX: number
    minZ: number
    maxZ: number
}

export interface HerdParams {
    /** Walking speed (m/s). */
    walkSpeed: number
    /** Fastest turn while walking (rad/s). */
    turnSpeed: number
    /** Random idle time between two walks (s). */
    idleMin: number
    idleMax: number
    /** Distance at which a cow has reached its target (m). */
    arriveDistance: number
    /** Distance a new target keeps from the other cows and their targets, when it can (m). */
    spacing: number
}

export interface CowState {
    x: number
    z: number
    /** Rotation around Y; the .glb's head faces +Z, so heading 0 walks towards +Z. */
    heading: number
    mode: 'idle' | 'walk'
    /** Idle time left (s). */
    timer: number
    targetX: number
    targetZ: number
}

const TRIES = 12

const randomPoint = (area: Area, random: () => number) => ({
    x: area.minX + random() * (area.maxX - area.minX),
    z: area.minZ + random() * (area.maxZ - area.minZ),
})

/**
 * A random point of `area` at least `spacing` from every point of `others`. After a few
 * tries it keeps the point furthest from them, so a crowded paddock still gives an answer.
 */
export function pickPoint(area: Area, others: { x: number; z: number }[], spacing: number, random: () => number) {
    let best = randomPoint(area, random)
    let bestDistance = -1
    for (let i = 0; i < TRIES; i++) {
        const point = i === 0 ? best : randomPoint(area, random)
        const distance = others.length ? Math.min(...others.map((o) => Math.hypot(o.x - point.x, o.z - point.z))) : Infinity
        if (distance >= spacing) return point
        if (distance > bestDistance) {
            best = point
            bestDistance = distance
        }
    }
    return best
}

/** `count` idle cows spread over `area`, facing random ways, with staggered idle times. */
export function spawnHerd(count: number, area: Area, params: HerdParams, random: () => number): CowState[] {
    const cows: CowState[] = []
    for (let i = 0; i < count; i++) {
        const { x, z } = pickPoint(area, cows, params.spacing, random)
        cows.push({ x, z, heading: (random() * 2 - 1) * Math.PI, mode: 'idle', timer: idleTime(params, random), targetX: x, targetZ: z })
    }
    return cows
}

const idleTime = (params: HerdParams, random: () => number) => params.idleMin + random() * (params.idleMax - params.idleMin)

/** Smallest signed angle from `from` to `to`, in -PI..PI. */
export function angleTo(from: number, to: number) {
    return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

/**
 * Advances one cow by `dt` seconds. Idle: wait, then pick a target point (away from the
 * other cows and their targets). Walk: turn towards the target, at most `turnSpeed`, and
 * move forward along the heading; within `arriveDistance`, stop and idle again. The cow is
 * kept inside `area`. Returns the cow, changed in place.
 */
export function stepCow(cow: CowState, others: CowState[], area: Area, params: HerdParams, dt: number, random: () => number) {
    if (cow.mode === 'idle') {
        cow.timer -= dt
        if (cow.timer > 0) return cow
        const avoid = others.flatMap((o) => [
            { x: o.x, z: o.z },
            { x: o.targetX, z: o.targetZ },
        ])
        const target = pickPoint(area, avoid, params.spacing, random)
        cow.targetX = target.x
        cow.targetZ = target.z
        cow.mode = 'walk'
        return cow
    }

    const dx = cow.targetX - cow.x
    const dz = cow.targetZ - cow.z
    const distance = Math.hypot(dx, dz)
    if (distance <= params.arriveDistance) {
        cow.mode = 'idle'
        cow.timer = idleTime(params, random)
        return cow
    }

    const turn = angleTo(cow.heading, Math.atan2(dx, dz))
    const maxTurn = params.turnSpeed * dt
    cow.heading += Math.max(-maxTurn, Math.min(maxTurn, turn))
    // Slow down while facing away, so a cow turns on the spot instead of circling its target.
    const step = Math.min(distance, params.walkSpeed * dt * Math.max(0, Math.cos(turn)))
    cow.x = Math.min(area.maxX, Math.max(area.minX, cow.x + Math.sin(cow.heading) * step))
    cow.z = Math.min(area.maxZ, Math.max(area.minZ, cow.z + Math.cos(cow.heading) * step))
    return cow
}
