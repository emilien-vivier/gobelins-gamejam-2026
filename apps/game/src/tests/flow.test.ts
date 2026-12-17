import { afterEach, describe, expect, it } from 'vitest'
import { applyFlowPreset, FLOW_DEFAULT, GAME_CONFIG, pacingName } from '../common/gameConfig'
import { createState, flowAt, flowClicks, holdTimeOf, pickFlowZone, pickZone, resetGame, update, type FlowPlan, type ZoneSpec } from '../game/logic'
import { seeded } from '../sim/bot'

// The flow generator (Émilien, 2026-12-17: more and more dynamic, slides and holds mixed in faster
// instead of piling up). Expected values written by hand from the "lively" preset.

afterEach(() => { applyFlowPreset(FLOW_DEFAULT) })

/** The zones the flow generator gives, one after another, after `elapsed` s survived. */
function phrase(elapsed: number, count: number, seed = 3): ZoneSpec[] {
    const rng = seeded(seed), plan: FlowPlan = { move: null, clicks: 0 }, out: ZoneSpec[] = []
    let from = 0.5
    for (let i = 0; i < count; i++) {
        const z = pickFlowZone(from, rng, elapsed, plan)
        out.push(z)
        from = z.type === 'click' ? z.center : z.end
    }
    return out
}

/** How many clicks come between two slow moves (a hold alone counts as a slow move). */
function clickRuns(zones: ZoneSpec[]): number[] {
    const runs: number[] = []
    let n = 0
    for (const z of zones) {
        if (z.type === 'click' && z.first !== 'hold') n++
        else { runs.push(n); n = 0 }
    }
    return runs
}

describe('flow', () => {
    it('ramps up from 0 at the start to 1 at 150 s, then stays', () => {
        expect(flowAt(0)).toBe(0)
        expect(flowAt(75)).toBe(0.5)
        expect(flowAt(150)).toBe(1)
        expect(flowAt(600)).toBe(1)
    })
    it('puts 3 quick clicks (2 to 4) between two moves at the start, 1 (0 to 2) at 150 s', () => {
        expect(flowClicks(0, () => 0.5)).toBe(3)
        expect(flowClicks(0, () => 0)).toBe(2)
        expect(flowClicks(0, () => 0.999)).toBe(4)
        expect(flowClicks(150, () => 0.5)).toBe(1)
        expect(flowClicks(150, () => 0)).toBe(0)
        expect(flowClicks(75, () => 0.5)).toBe(2)
    })
    it('mixes: a few clicks, one move, a few clicks, one move...', () => {
        const start = clickRuns(phrase(0, 400)).slice(1)
        expect(Math.min(...start)).toBe(2)
        // 4 at most, and now and then 5: a long slide that cannot start from mid-teat gets one more click leading to it.
        expect(Math.max(...start)).toBeLessThanOrEqual(5)
        expect(start.filter((n) => n > 4).length / start.length).toBeLessThan(0.15)
        const late = clickRuns(phrase(200, 400)).slice(1)
        expect(Math.min(...late)).toBe(0)
        expect(Math.max(...late)).toBeLessThanOrEqual(3)
    })
    it('keeps the clicks of a burst close: 0.25 to 0.35 from the zone before', () => {
        const zones = phrase(0, 300)
        for (let i = 1; i < zones.length; i++) {
            if (zones[i].type !== 'click') continue
            const from = zones[i - 1].type === 'click' ? zones[i - 1].center : zones[i - 1].end
            expect(Math.abs(zones[i].center - from)).toBeGreaterThanOrEqual(0.25 - 1e-9)
        }
        // Most clicks land in the burst's reach (a lead-in click may have to go further to be close to its move).
        let near = 0, clicks = 0
        for (let i = 1; i < zones.length; i++) {
            if (zones[i].type !== 'click') continue
            const from = zones[i - 1].type === 'click' ? zones[i - 1].center : zones[i - 1].end
            clicks++
            if (Math.abs(zones[i].center - from) <= 0.35 + 1e-9) near++
        }
        expect(near / clicks).toBeGreaterThan(0.9)
    })
    it('the move starts close to the last click (0.25 to 0.35), so the hand flows into it', () => {
        const zones = phrase(0, 400)
        let moves = 0, close = 0
        for (let i = 1; i < zones.length; i++) {
            if (zones[i].type === 'click' && zones[i].first !== 'hold') continue
            moves++
            const d = Math.abs(zones[i - 1].center - zones[i].center)
            expect(d).toBeGreaterThanOrEqual(0.25 - 1e-9)
            if (d <= 0.35 + 1e-9) close++
        }
        expect(moves).toBeGreaterThan(80)
        expect(close / moves).toBeGreaterThan(0.85)
    })
    it('only brings the moves already in (his sheet order): no double before 60 s', () => {
        expect(phrase(0, 400).some((z) => z.type === 'double')).toBe(false)
        expect(phrase(0, 400).some((z) => z.type === 'slide' && z.first === 'hold')).toBe(false)
        expect(phrase(200, 400).some((z) => z.type === 'double' && z.first === 'hold')).toBe(true)
    })
    it('slides are 0.45 to 0.75 long at the start, 0.3 to 0.5 at 150 s', () => {
        const len = (zs: ZoneSpec[]) => zs.filter((z) => z.type !== 'click').map((z) => z.end - z.center)
        const start = len(phrase(0, 400)), late = len(phrase(200, 400))
        expect(Math.min(...start)).toBeGreaterThanOrEqual(0.45 - 1e-9)
        expect(Math.max(...start)).toBeLessThanOrEqual(0.75 + 1e-9)
        expect(Math.min(...late)).toBeGreaterThanOrEqual(0.3 - 1e-9)
        expect(Math.max(...late)).toBeLessThanOrEqual(0.5 + 1e-9)
    })
    it('a hold point takes 0.6 s at the start, 0.35 s at 150 s', () => {
        const Z = createState().zone
        Z.pace = 0
        expect(holdTimeOf(Z)).toBe(0.6)
        Z.pace = 0.5
        expect(holdTimeOf(Z)).toBeCloseTo(0.475, 9)
        Z.pace = 1
        expect(holdTimeOf(Z)).toBeCloseTo(0.35, 9)
        Z.big = true
        expect(holdTimeOf(Z)).toBe(1.5) // the mode's big hold keeps its time
    })
    it('at 150 s a zone gives 0.75 of the time it used to', () => {
        const S = createState()
        resetGame(S, seeded(5))
        Object.assign(S, { phase: 'play', elapsed: 150, mode: 3 }) // in the last mode: no big hold comes
        Object.assign(S.zone, { type: 'click', center: 0.5, end: 0.5, first: 'click', next: { type: 'click', center: 0.8, end: 0.8 } })
        update(S, { pos: 0.5, press: 0, serial: false }, 1 / 60)
        update(S, { pos: 0.5, press: 1, serial: false }, 1 / 60) // a press inside: done, the next zone comes
        expect(S.zone.center).toBe(0.8)
        expect(S.zone.pace).toBe(1)
        // Before: 1.0 + 0.8 x 0.3 (distance) - 0.02 x 7.5 (difficulty) = 1.09 s; now x 0.75.
        expect(S.zone.duration).toBeCloseTo(1.09 * 0.75, 2)
    })
    it('off, the zones come as before', () => {
        applyFlowPreset('old')
        expect(GAME_CONFIG.flow.on).toBe(false)
        const a = createState(), b = seeded(9)
        resetGame(a, seeded(9))
        b() // resetGame draws the first zone's place first
        expect(a.zone.next).toEqual(pickZone(a.zone.end, b, 0))
    })
})

describe('flow presets', () => {
    it('the logs name the preset, with a * once a value was changed by hand', () => {
        expect(pacingName()).toBe('lively')
        applyFlowPreset('nervous')
        expect([pacingName(), GAME_CONFIG.flow.clicksEnd, GAME_CONFIG.flow.tempoEnd]).toEqual(['nervous', 0, 0.65])
        GAME_CONFIG.flow.holdEnd = 0.5
        expect(pacingName()).toBe('nervous*')
        applyFlowPreset('old')
        expect(pacingName()).toBe('old')
        expect(applyFlowPreset('nope')).toBe(false)
    })
})
