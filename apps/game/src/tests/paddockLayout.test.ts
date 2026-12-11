import { describe, expect, it } from 'vitest'
import { layoutPaddocks, placeInside, type PaddockParams, type Zone } from '../objects/paddock/layout'

// Round numbers so every panel lands where the maths says: 2 m panels, 0.2 m deep, posts 0.1 m in.
const params: PaddockParams = {
    zoneMargin: 0,
    panelWidth: 2,
    panelDepth: 0.2,
    postInset: 0.1,
    tractorAngleMin: 0.3,
    tractorAngleMax: 0.6,
    tractorMargin: 1,
    houseWidth: 6,
    houseDepth: 4,
    houseAngleMax: 0.3,
    seed: 1,
}
// 8 m x 4.4 m zone centred on (10, -5).
const zone: Zone = { minX: 6, maxX: 14, minZ: -7.2, maxZ: -2.8 }
const close = (value: number, expected: number) => expect(value).toBeCloseTo(expected, 6)

describe('layoutPaddocks', () => {
    it('fills the zone with whole panels on every side', () => {
        const { paddocks, fences } = layoutPaddocks([zone], params)
        expect(paddocks).toEqual([{ centerX: 10, centerZ: -5, width: 8, depth: 4.4 }])
        // 4 panels front and back; the sides run 4.4 - 2 x 0.2 = 4 m, so 2 panels each.
        expect(fences.length).toBe(12)
    })

    it('runs the front panels end to end, flush with the zone edge', () => {
        const front = layoutPaddocks([zone], params).fences.slice(0, 4)
        front.forEach((fence, i) => {
            close(fence.x, 7 + i * 2)
            close(fence.z, -2.9)
            expect(fence.rotation).toBe(0)
            close(fence.stretch, 1)
        })
    })

    it('stretches the panels to fill a side exactly', () => {
        // 8.8 m wide: 4 panels of 2.2 m (5 would be 1.76 m, further from 2 m).
        const wide = { ...zone, maxX: 14.8 }
        const front = layoutPaddocks([wide], params).fences.slice(0, 4)
        front.forEach((fence) => close(fence.stretch, 1.1))
        close(front[3].x + 1.1, 14.8)
    })

    it('closes the corners: side panels run between front and back, on the corner post line', () => {
        const right = layoutPaddocks([zone], params).fences.slice(8, 10)
        right.forEach((fence, i) => {
            close(fence.x, 14 - 0.1)
            close(fence.z, -7 + 1 + i * 2)
            expect(fence.rotation).toBe(Math.PI / 2)
        })
    })

    it('keeps the zone margin', () => {
        const [paddock] = layoutPaddocks([zone], { ...params, zoneMargin: 0.5 }).paddocks
        close(paddock.width, 7)
        close(paddock.depth, 3.4)
    })

    it('puts the paddock in one slot and the tractor in another', () => {
        // Five zones in a row, 10 m apart along X.
        const zones = [0, 1, 2, 3, 4].map((i) => ({ ...zone, minX: zone.minX + i * 10, maxX: zone.maxX + i * 10 }))
        const slotOf = (x: number) => Math.round((x - 10) / 10) + 0 // + 0 turns -0 into 0
        const seen = new Set<number>()
        for (let seed = 0; seed < 30; seed++) {
            const { paddocks, fenceSlot, tractorSlot, tractor } = layoutPaddocks(zones, { ...params, seed })
            expect(paddocks.length).toBe(1)
            expect(tractorSlot).not.toBe(fenceSlot)
            expect(slotOf(paddocks[0].centerX)).toBe(fenceSlot)
            expect(slotOf(tractor!.x)).toBe(tractorSlot)
            seen.add(fenceSlot!)
        }
        // The fence slot does move between seeds.
        expect(seen.size).toBeGreaterThan(1)
    })

    it('puts the tractor inside the paddock when there is one zone, clear of the fences', () => {
        for (let seed = 0; seed < 20; seed++) {
            const { tractor } = layoutPaddocks([zone], { ...params, seed })
            expect(Math.abs(tractor!.x - 10)).toBeLessThanOrEqual(3)
            expect(Math.abs(tractor!.z + 5)).toBeLessThanOrEqual(1.2)
        }
    })

    it('never uses the broken fence', () => {
        const { fences } = layoutPaddocks([zone], { ...params, seed: 3 })
        expect(fences.every((f) => f.variant === 'PR_Fence_A' || f.variant === 'PR_Fence_B')).toBe(true)
    })

    it('gives the same layout for the same seed', () => {
        expect(layoutPaddocks([zone, zone], { ...params, seed: 9 })).toEqual(layoutPaddocks([zone, zone], { ...params, seed: 9 }))
    })

    it('keeps the whole tractor inside its slot, whatever its heading', () => {
        // Tractor footprint 2.23 m x 3.16 m: half its diagonal is 1.94 m, under the 2.2 m default margin.
        const halfDiagonal = Math.hypot(2.23, 3.16) / 2
        const zones = [zone, { minX: -20, maxX: -12, minZ: 5, maxZ: 13 }]
        for (let seed = 0; seed < 50; seed++) {
            const { tractor, tractorSlot } = layoutPaddocks(zones, { ...params, tractorMargin: 2.2, seed }, { x: 0, z: 50 })
            const slot = zones[tractorSlot!]
            expect(tractor!.x - halfDiagonal).toBeGreaterThanOrEqual(slot.minX)
            expect(tractor!.x + halfDiagonal).toBeLessThanOrEqual(slot.maxX)
            expect(tractor!.z - halfDiagonal).toBeGreaterThanOrEqual(slot.minZ)
            expect(tractor!.z + halfDiagonal).toBeLessThanOrEqual(slot.maxZ)
        }
    })

    it('turns the tractor at a slant, front towards the camera', () => {
        // Camera far along +Z of the zone: facing it is rotation 0.
        const camera = { x: 10, z: 1000 }
        for (let seed = 0; seed < 30; seed++) {
            const { tractor } = layoutPaddocks([zone], { ...params, seed }, camera)
            const turn = Math.abs(tractor!.rotation)
            expect(turn).toBeGreaterThanOrEqual(0.3 - 0.01)
            expect(turn).toBeLessThanOrEqual(0.6 + 0.01)
        }
    })

    it('always spawns the paddock and the tractor', () => {
        for (let seed = 0; seed < 30; seed++) {
            const layout = layoutPaddocks([zone, zone], { ...params, seed })
            expect(layout.paddocks.length).toBe(1)
            expect(layout.tractor).not.toBeNull()
        }
    })

    it('puts the house in a third slot, whole inside it, door towards the camera', () => {
        // Five 9 m x 8 m zones, 10 m apart: room for the turned 6 x 4 house.
        const zones = [0, 1, 2, 3, 4].map((i) => ({ minX: i * 10, maxX: i * 10 + 9, minZ: 0, maxZ: 8 }))
        const camera = { x: 25, z: 1000 }
        for (let seed = 0; seed < 50; seed++) {
            const { house, houseSlot, fenceSlot, tractorSlot } = layoutPaddocks(zones, { ...params, seed }, camera)
            expect(houseSlot).not.toBe(fenceSlot)
            expect(houseSlot).not.toBe(tractorSlot)
            // Camera far along +Z: facing it is rotation ~0, plus at most houseAngleMax.
            expect(Math.abs(house!.rotation)).toBeLessThanOrEqual(0.3 + 0.02)
            // Corners of the turned 6 x 4 footprint stay in the slot.
            const slot = zones[houseSlot!]
            const c = Math.cos(house!.rotation)
            const s = Math.sin(house!.rotation)
            for (const [lx, lz] of [[-3, -2], [3, -2], [3, 2], [-3, 2]]) {
                const x = house!.x + lx * c + lz * s
                const z = house!.z - lx * s + lz * c
                expect(x).toBeGreaterThanOrEqual(slot.minX - 1e-9)
                expect(x).toBeLessThanOrEqual(slot.maxX + 1e-9)
                expect(z).toBeGreaterThanOrEqual(slot.minZ - 1e-9)
                expect(z).toBeLessThanOrEqual(slot.maxZ + 1e-9)
            }
        }
    })

    it('has no house with fewer than three zones', () => {
        expect(layoutPaddocks([zone, zone], params).house).toBeNull()
    })

    it('has no tractor when there is no zone', () => {
        expect(layoutPaddocks([], params)).toEqual({ paddocks: [], fences: [], tractor: null, house: null })
    })
})

describe('placeInside', () => {
    // 10 m x 6 m zone at the origin.
    const room: Zone = { minX: -5, maxX: 5, minZ: -3, maxZ: 3 }

    it('slides a footprint up to the zone edges', () => {
        expect(placeInside(room, 4, 2, 0, 1, -1)).toEqual({ x: 3, z: -2 })
    })

    it('uses the turned footprint: a quarter turn swaps width and depth', () => {
        const spot = placeInside(room, 4, 2, Math.PI / 2, 1, 1)
        expect(spot.x).toBeCloseTo(4, 9)
        expect(spot.z).toBeCloseTo(1, 9)
    })

    it('centres a footprint too big for the zone', () => {
        expect(placeInside(room, 20, 20, 0, 1, 1)).toEqual({ x: 0, z: 0 })
    })
})
