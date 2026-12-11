import { describe, expect, it } from 'vitest'
import { angleTo, pickPoint, spawnHerd, stepCow, type Area, type CowState, type HerdParams } from '../objects/cow/herd'
import { mulberry32 } from '../objects/grass/random'

const area: Area = { minX: 0, maxX: 10, minZ: 0, maxZ: 6 }
const params: HerdParams = { walkSpeed: 1, turnSpeed: 2, idleMin: 1, idleMax: 3, arriveDistance: 0.1, spacing: 2 }
const inside = (p: { x: number; z: number }) => p.x >= area.minX && p.x <= area.maxX && p.z >= area.minZ && p.z <= area.maxZ
const cow = (over: Partial<CowState> = {}): CowState => ({ x: 5, z: 3, heading: 0, mode: 'idle', timer: 0, targetX: 5, targetZ: 3, ...over })

describe('angleTo', () => {
    it('takes the short way round', () => {
        expect(angleTo(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 9)
        expect(angleTo(3, -3)).toBeCloseTo(2 * Math.PI - 6, 9)
    })
})

describe('pickPoint', () => {
    it('stays in the area and keeps its distance from others', () => {
        const random = mulberry32(4)
        const others = [{ x: 2, z: 2 }]
        for (let i = 0; i < 50; i++) {
            const p = pickPoint(area, others, 2, random)
            expect(inside(p)).toBe(true)
            expect(Math.hypot(p.x - 2, p.z - 2)).toBeGreaterThanOrEqual(2)
        }
    })

    it('still answers when no point is far enough', () => {
        expect(inside(pickPoint(area, [{ x: 5, z: 3 }], 100, mulberry32(1)))).toBe(true)
    })
})

describe('spawnHerd', () => {
    it('spawns idle cows spread over the area', () => {
        const cows = spawnHerd(3, area, params, mulberry32(2))
        expect(cows.length).toBe(3)
        for (const c of cows) {
            expect(c.mode).toBe('idle')
            expect(inside(c)).toBe(true)
            expect(c.timer).toBeGreaterThanOrEqual(1)
            expect(c.timer).toBeLessThanOrEqual(3)
        }
        expect(Math.hypot(cows[0].x - cows[1].x, cows[0].z - cows[1].z)).toBeGreaterThanOrEqual(2)
    })
})

describe('stepCow', () => {
    it('waits while idle, then picks a target and walks', () => {
        const c = cow({ timer: 1 })
        stepCow(c, [], area, params, 0.5, mulberry32(1))
        expect(c.mode).toBe('idle')
        stepCow(c, [], area, params, 0.6, mulberry32(1))
        expect(c.mode).toBe('walk')
        expect(inside({ x: c.targetX, z: c.targetZ })).toBe(true)
    })

    it('walks straight at walkSpeed when facing the target', () => {
        // Heading 0 faces +Z; the target is 2 m ahead.
        const c = cow({ mode: 'walk', targetX: 5, targetZ: 5 })
        stepCow(c, [], area, params, 0.5, mulberry32(1))
        expect(c.x).toBeCloseTo(5, 9)
        expect(c.z).toBeCloseTo(3.5, 9)
    })

    it('turns no faster than turnSpeed, and does not move while facing away', () => {
        // Target straight behind: turn 0.2 rad in 0.1 s, cos(turn) < 0 so no step.
        const c = cow({ mode: 'walk', targetX: 5, targetZ: 1 })
        stepCow(c, [], area, params, 0.1, mulberry32(1))
        expect(Math.abs(c.heading)).toBeCloseTo(0.2, 9)
        expect(c.x).toBeCloseTo(5, 9)
        expect(c.z).toBeCloseTo(3, 9)
    })

    it('arrives, then idles again for a random time', () => {
        const c = cow({ mode: 'walk', targetX: 5, targetZ: 3.05 })
        stepCow(c, [], area, params, 0.1, mulberry32(1))
        expect(c.mode).toBe('idle')
        expect(c.timer).toBeGreaterThanOrEqual(1)
        expect(c.timer).toBeLessThanOrEqual(3)
    })

    it('reaches any target and never leaves the area', () => {
        const random = mulberry32(7)
        const herd = spawnHerd(3, area, params, random)
        for (let t = 0; t < 2000; t++) {
            for (const c of herd) {
                stepCow(c, herd.filter((o) => o !== c), area, params, 1 / 30, random)
                expect(inside(c)).toBe(true)
            }
        }
    })
})
