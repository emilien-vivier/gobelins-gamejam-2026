import { describe, expect, it } from 'vitest'
import { createState, pickCenter, pickZone, update, comboMultiplier, type State } from './logic'

const DT = 1 / 60

function playing(): State {
    const S = createState()
    S.phase = 'play'
    S.nextKick = 999 // no hoof unless a test asks for it
    S.zone.center = 0.5
    S.zone.prev = 0
    S.zone.half = 0.1
    S.zone.duration = S.zone.left = 5
    return S
}

/** Runs the controller for a number of frames (60 = 1 s) and collects the events. */
function run(S: State, frames: number, pos: number, press: number) {
    const ev = []
    for (let i = 0; i < frames; i++) ev.push(...update(S, { pos, press, serial: false }, DT))
    return ev.map((e) => e.type)
}

describe('pressing outside the zones', () => {
    it('going down gives no milk', () => {
        const S = playing()
        S.zone.center = 2 // out of the way
        for (let i = 0; i < 60; i++) update(S, { pos: i / 60, press: 1, serial: false }, DT)
        expect(S.milk).toBe(0)
    })
    it('going up does not make the cow nervous', () => {
        const S = playing()
        S.zone.center = 2
        S.pos = 1
        for (let i = 0; i < 60; i++) update(S, { pos: 1 - i / 60, press: 1, serial: false }, DT)
        expect(S.agit).toBe(0)
    })
})

describe('click zone', () => {
    it('is validated by a press inside it, and starts a combo', () => {
        const S = playing()
        S.pos = 0.5
        expect(run(S, 30, 0.5, 0)).toEqual([]) // being there is not enough
        expect(run(S, 10, 0.5, 1)).toEqual(['zoneHit'])
        expect(S.combo).toBe(1)
        expect(S.milk).toBeGreaterThan(0.5)
        expect(S.zone.center).not.toBe(0.5)
    })
    it('works the same coming from below', () => {
        const S = playing()
        S.zone.prev = 0.9
        S.pos = 0.9
        run(S, 20, 0.5, 0)
        expect(run(S, 10, 0.5, 1)).toEqual(['zoneHit'])
    })
    it('needs a new press when you arrive already pressed', () => {
        const S = playing()
        run(S, 10, 0, 1)
        expect(run(S, 30, 0.5, 1)).toEqual([])
        run(S, 10, 0.5, 0)
        expect(run(S, 10, 0.5, 1)).toEqual(['zoneHit'])
    })
    it('loses the combo and raises agitation when it runs out', () => {
        const S = playing()
        S.combo = 3
        S.zone.center = 2
        S.zone.left = 0.01
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT)
        expect(S.combo).toBe(0)
        expect(S.agit).toBeCloseTo(0.12, 5)
        expect(ev[0]).toEqual({ type: 'zoneMiss', lostCombo: true })
    })
})

describe('slide zone', () => {
    function sliding(): State {
        const S = playing()
        S.zone.type = 'slide'
        S.zone.center = 0.2
        S.zone.end = 0.6
        S.pos = 0.2
        return S
    }
    it('pays when pressed at the start and let go at the end', () => {
        const S = sliding()
        expect(run(S, 10, 0.2, 1)).toEqual(['zoneStep'])
        expect(run(S, 15, 0.6, 1)).toEqual([]) // still pressed: not yet
        expect(S.combo).toBe(0)
        expect(run(S, 10, 0.6, 0)).toEqual(['zoneHit'])
        expect(S.combo).toBe(1)
    })
    it('loses the combo when let go on the way', () => {
        const S = sliding()
        S.combo = 3
        S.zone.next = { type: 'click', center: 0.9, end: 0.9 } // away from where we let go
        run(S, 10, 0.2, 1)
        run(S, 10, 0.4, 1)
        expect(run(S, 10, 0.4, 0)).toEqual(['zoneDirty'])
        expect(S.combo).toBe(0)
    })
    it('does not start when the press began outside the start', () => {
        const S = sliding()
        S.pos = 0.9
        run(S, 10, 0.9, 1)
        expect(run(S, 10, 0.2, 1)).toEqual([])
        expect(S.zone.stage).toBe(0)
    })
    it('letting go for a hoof restarts the slide instead of failing it', () => {
        const S = sliding()
        run(S, 10, 0.2, 1)
        S.kick = 1
        S.kickT = 5
        S.combo = 2
        expect(run(S, 10, 0.4, 0)).toEqual([])
        expect(S.zone.stage).toBe(0)
        expect(S.combo).toBe(2)
    })
})

describe('double zone', () => {
    function double(): State {
        const S = playing()
        S.zone.type = 'double'
        S.zone.center = 0.2
        S.zone.end = 0.6
        S.pos = 0.2
        return S
    }
    it('press at the first point, stay pressed down, click again in the second', () => {
        const S = double()
        expect(run(S, 10, 0.2, 1)).toEqual(['zoneStep'])
        expect(S.combo).toBe(0)
        expect(run(S, 15, 0.6, 1)).toEqual([]) // still pressed: not done yet
        expect(run(S, 10, 0.6, 0)).toEqual([]) // letting go inside it is allowed, but not enough
        expect(run(S, 10, 0.6, 1)).toEqual(['zoneHit'])
        expect(S.combo).toBe(1)
    })
    it('fails when let go on the way down', () => {
        const S = double()
        run(S, 10, 0.2, 1)
        expect(run(S, 10, 0.35, 0)).toEqual(['zoneDirty'])
    })
    it('ignores the second half while the first is not done', () => {
        const S = double()
        S.pos = 0.6
        expect(run(S, 30, 0.6, 1)).toEqual([])
    })
    it('is missed when time runs out after the first half', () => {
        const S = double()
        S.combo = 1
        run(S, 10, 0.2, 1)
        S.zone.left = 0.01
        expect(run(S, 1, 0.2, 1)).toEqual(['zoneMiss'])
        expect(S.combo).toBe(0)
    })
})

describe('hold zone', () => {
    function holding(): State {
        const S = createState()
        S.phase = 'hold'
        S.pos = 0.18
        return S
    }
    it('starts the next difficulty after 1.2 s pressed', () => {
        const S = holding()
        expect(run(S, 66, 0.18, 1)).toEqual([]) // 1.1 s
        expect(S.level).toBe(0)
        expect(run(S, 12, 0.18, 1)).toEqual(['holdDone', 'roundStart'])
        expect(S.level).toBe(1)
    })
    it('empties when let go', () => {
        const S = holding()
        run(S, 60, 0.18, 1)
        run(S, 60, 0.18, 0)
        expect(S.holdTime).toBe(0)
        expect(S.phase).toBe('hold')
    })
    it('comes after a won round, not after a lost one', () => {
        for (const [win, phase] of [[true, 'hold'], [false, 'rest']] as const) {
            const S = createState()
            S.phase = 'result'
            S.win = win
            S.t = 5
            run(S, 1, 0.5, 0)
            expect(S.phase).toBe(phase)
        }
    })
})

describe('hoof', () => {
    it('hurts when pressed as it lands', () => {
        const S = playing()
        S.kick = 2
        S.kickT = 0.35
        S.milk = 4
        S.combo = 2
        S.press = 1
        const ev = update(S, { pos: 0, press: 1, serial: false }, DT)
        expect(ev.some((e) => e.type === 'kickHit')).toBe(true)
        expect(S.milk).toBeCloseTo(3, 5)
        expect(S.combo).toBe(0)
    })
    it('does nothing when released', () => {
        const S = playing()
        S.kick = 2
        S.kickT = 0.35
        S.milk = 4
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT)
        expect(ev.some((e) => e.type === 'kickHit')).toBe(false)
        expect(S.milk).toBe(4)
    })
})

describe('round end', () => {
    it('costs a life when time is up', () => {
        const S = playing()
        S.zone.center = 2
        S.timeLeft = 0.01
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT)
        expect(S.lives).toBe(2)
        expect(S.phase).toBe('result')
        expect(ev[0]).toEqual({ type: 'lose' })
    })
})

describe('helpers', () => {
    it('combo multiplier grows by 0.25 and stops at 6 steps', () => {
        expect(comboMultiplier(0)).toBe(1)
        expect(comboMultiplier(2)).toBe(1.5)
        expect(comboMultiplier(20)).toBe(2.5)
    })
    it('linked zones go down the teat, at least 0.3 long, and stay on it', () => {
        let seed = 1
        const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        const types = new Set<string>()
        for (let i = 0; i < 300; i++) {
            const z = pickZone(0.5, rng)
            types.add(z.type)
            if (z.type === 'click') continue
            expect(z.end - z.center).toBeGreaterThanOrEqual(0.3 - 1e-9)
            expect(z.end).toBeLessThanOrEqual(0.9 + 1e-9)
        }
        expect([...types].sort()).toEqual(['click', 'double', 'slide'])
    })
    it('next box centre is never closer than 0.25', () => {
        let seed = 1
        const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        for (let i = 0; i < 200; i++) expect(Math.abs(pickCenter(0.5, rng) - 0.5)).toBeGreaterThanOrEqual(0.25)
    })
})

describe('hold points', () => {
    it('a hold zone needs 0.6 s pressed inside, not a tap', () => {
        const S = playing()
        S.zone.first = 'hold'
        S.pos = 0.5
        expect(run(S, 6, 0.5, 1)).toEqual([]) // a tap is not enough
        run(S, 60, 0.5, 0) // let go: the progress drains back to nothing
        expect(S.zone.held).toBe(0)
        expect(run(S, 48, 0.5, 1)).toEqual(['zoneHit']) // about 0.6 s once the pressure counts
    })
    it('stops the zone timer while held: only the hold counts', () => {
        const S = playing()
        S.zone.first = 'hold'
        S.zone.left = 0.2
        S.pos = 0.5
        expect(run(S, 48, 0.5, 1)).toEqual(['zoneHit']) // 0.8 s, longer than the 0.2 s left
    })
    it('starts on the very frame of the press: 0.6 s is 37 frames, not more', () => {
        const S = playing()
        S.zone.first = 'hold'
        S.pos = 0.5
        expect(run(S, 1, 0.5, 1)).toEqual([])
        expect(S.zone.held).toBeCloseTo(1 / 60)
        expect(run(S, 36, 0.5, 1)).toEqual(['zoneHit'])
    })
    it('does not start when you arrive already pressed', () => {
        const S = playing()
        S.zone.first = 'hold'
        run(S, 10, 0, 1)
        expect(run(S, 90, 0.5, 1)).toEqual([])
        expect(S.zone.held).toBe(0)
    })
    it('a slide from a hold starts once the hold is done, then is let go at the end', () => {
        const S = playing()
        Object.assign(S.zone, { type: 'slide', first: 'hold', center: 0.3, end: 0.7 })
        S.zone.next = { type: 'click', center: 0.1, end: 0.1 }
        S.pos = 0.3
        expect(run(S, 48, 0.3, 1)).toEqual(['zoneStep'])
        run(S, 60, 0.7, 1)
        expect(run(S, 20, 0.7, 0)).toEqual(['zoneHit'])
    })
    it('a double click then hold is a slide that ends in a hold: no new press', () => {
        const S = playing()
        Object.assign(S.zone, { type: 'double', first: 'click', second: 'hold', center: 0.3, end: 0.7 })
        S.pos = 0.3
        expect(run(S, 10, 0.3, 1)).toEqual(['zoneStep'])
        expect(run(S, 20, 0.7, 1)).toEqual([]) // slid down, still pressed: the hold has started
        expect(S.zone.held).toBeGreaterThan(0)
        expect(run(S, 40, 0.7, 1)).toEqual(['zoneHit'])
    })
    it('hold to hold: hold, slide down still pressed, hold again', () => {
        const S = playing()
        Object.assign(S.zone, { type: 'double', first: 'hold', second: 'hold', center: 0.3, end: 0.7 })
        S.pos = 0.3
        expect(run(S, 48, 0.3, 1)).toEqual(['zoneStep'])
        expect(run(S, 70, 0.7, 1)).toEqual(['zoneHit'])
    })
    it('a double click then hold fails when let go before the hold is full', () => {
        const S = playing()
        Object.assign(S.zone, { type: 'double', first: 'click', second: 'hold', center: 0.3, end: 0.7 })
        S.pos = 0.3
        run(S, 10, 0.3, 1)
        run(S, 20, 0.7, 1)
        expect(run(S, 10, 0.7, 0)).toEqual(['zoneDirty'])
    })
    it('every variant comes up, hold to hold included', () => {
        let seed = 7
        const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        const seen = new Set<string>()
        for (let i = 0; i < 400; i++) {
            const z = pickZone(0.5, rng)
            seen.add(`${z.type} ${z.first}${z.type === 'double' ? '-' + z.second : ''}`)
        }
        expect([...seen].sort()).toEqual(['click click', 'click hold', 'double click-click', 'double click-hold', 'double hold-click', 'double hold-hold', 'slide click', 'slide hold'])
    })
})

describe('slow motion', () => {
    it('slows the zone timer but not the hand', () => {
        const S = playing()
        S.zone.center = 2 // out of the way
        S.pos = 0
        // 10 real frames at a quarter of the speed: the zone loses 10 * DT / 4, the hand moves as at full speed
        for (let i = 0; i < 10; i++) update(S, { pos: 1, press: 0, serial: false }, DT / 4, Math.random, DT)
        expect(S.zone.left).toBeCloseTo(5 - 10 * DT / 4, 6)
        const full = playing()
        full.zone.center = 2
        full.pos = 0
        for (let i = 0; i < 10; i++) update(full, { pos: 1, press: 0, serial: false }, DT)
        expect(S.pos).toBeCloseTo(full.pos, 6)
    })
})
