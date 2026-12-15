import { describe, expect, it } from 'vitest'
import { createState, levelAt, tierAt, variantWeights, pickCenter, pickZone, resetGame, startTutorial, TUTORIAL, update, comboMultiplier, type State } from './logic'
import { Bot, SKILLS, seeded } from './sim/bot'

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
        expect(run(S, 10, 0.4, 0)).toEqual(['zoneDirty', 'lifeLost'])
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
        expect(run(S, 10, 0.35, 0)).toEqual(['zoneDirty', 'lifeLost'])
    })
    it('ignores the second half while the first is not done', () => {
        const S = double()
        S.pos = 0.6
        expect(run(S, 30, 0.6, 1)).toEqual([])
    })
    it('is missed when time runs out before the first point', () => {
        const S = double()
        S.combo = 1
        S.zone.left = 0.01
        expect(run(S, 1, 0.5, 0)).toEqual(['zoneMiss', 'lifeLost'])
        expect(S.combo).toBe(0)
    })
    it('has no time limit once the first point is done: the slide goes at your pace', () => {
        const S = double()
        run(S, 10, 0.2, 1)
        expect(S.zone.stage).toBe(1)
        S.zone.left = 0.01
        expect(run(S, 600, 0.4, 1)).toEqual([]) // 10 s pressed half way down: no miss
        run(S, 20, 0.6, 1)
        run(S, 5, 0.6, 0)
        expect(run(S, 5, 0.6, 1)).toEqual(['zoneHit'])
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

describe('endless mode', () => {
    it('a missed zone costs a life, and the game goes on', () => {
        const S = playing()
        S.zone.center = 2
        S.zone.left = 0.01
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT)
        expect(S.lives).toBe(2)
        expect(S.phase).toBe('play')
        expect(ev[1]).toEqual({ type: 'lifeLost', lives: 2 })
    })
    it('a failed zone costs a life too', () => {
        const S = playing()
        Object.assign(S.zone, { type: 'slide', center: 0.3, end: 0.7 })
        run(S, 10, 0.3, 0)
        run(S, 10, 0.3, 1)
        expect(run(S, 10, 0.5, 0)).toEqual(['zoneDirty', 'lifeLost'])
        expect(S.lives).toBe(2)
    })
    it('ends when the last life is lost, and keeps the best score and time', () => {
        const S = playing()
        S.lives = 1
        S.milk = 4.04
        S.elapsed = 42
        S.level = 2 // already the level of 42 s
        S.zone.center = 2
        S.zone.left = 0.01
        const ev = update(S, { pos: 0, press: 0, serial: false }, DT).map((e) => e.type)
        expect(ev).toEqual(['zoneMiss', 'lifeLost', 'lose'])
        expect(S.phase).toBe('over')
        expect(S.score).toBe(40)
        expect(S.best).toBe(40)
        expect(S.bestTime).toBeCloseTo(42 + DT, 5)
    })
    it('has no round timer: a minute without a zone result changes nothing', () => {
        const S = playing()
        S.zone.duration = S.zone.left = 1000
        run(S, 3600, 0.5, 0)
        expect(S.phase).toBe('play')
        expect(S.lives).toBe(3)
    })
    it('goes up one level every 20 s survived, up to 20', () => {
        expect(levelAt(19.9)).toBe(0)
        expect(levelAt(20)).toBe(1)
        expect(levelAt(61)).toBe(3)
        expect(levelAt(10000)).toBe(20)
        const S = playing()
        S.zone.duration = S.zone.left = 1000
        S.elapsed = 19.99
        expect(run(S, 1, 0.5, 0)).toEqual(['levelUp'])
        expect(S.level).toBe(1)
    })
    it('tiers: Easy from level 0, Medium from 2, Hard from 4, Milkmaid from 6', () => {
        expect([0, 1, 2, 3, 4, 5, 6, 20].map(tierAt)).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
    })
    it('each tier brings its variant in, and newer variants grow by 25% a level, up to 3 times', () => {
        expect(variantWeights(0)).toEqual({ click: 3, slideClick: 1, hold: 1, slideHold: 0, clickHold: 0, holdHold: 0 })
        expect(variantWeights(2).slideHold).toBe(1)
        expect(variantWeights(4)).toMatchObject({ slideHold: 1.5, clickHold: 1, holdHold: 0 })
        expect(variantWeights(20)).toMatchObject({ click: 3, slideHold: 3, clickHold: 3, holdHold: 3 })
    })
    it('a new game starts full: 3 lives, level 0, no milk', () => {
        const S = playing()
        Object.assign(S, { lives: 0, level: 7, elapsed: 120, milk: 9, score: 90, phase: 'over' })
        expect(resetGame(S, () => 0.5).map((e) => e.type)).toEqual(['start'])
        expect([S.lives, S.level, S.elapsed, S.milk, S.score, S.phase]).toEqual([3, 0, 0, 0, 0, 'intro'])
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
            const z = pickZone(0.5, rng, 10)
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
        expect(run(S, 10, 0.7, 0)).toEqual(['zoneDirty', 'lifeLost'])
    })
    it('Easy only brings click, slide click and hold; the Milkmaid brings all six', () => {
        let seed = 7
        const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
        const seen = (level: number) => {
            const out = new Set<string>()
            for (let i = 0; i < 400; i++) {
                const z = pickZone(0.5, rng, level)
                out.add(`${z.type} ${z.first}${z.type === 'double' ? '-' + z.second : ''}`)
            }
            return [...out].sort()
        }
        expect(seen(0)).toEqual(['click click', 'click hold', 'slide click'])
        expect(seen(6)).toEqual(['click click', 'click hold', 'double click-hold', 'double hold-hold', 'slide click', 'slide hold'])
    })
})

describe('tutorial', () => {
    it('shows the six moves in order, without time limit or lives', () => {
        const S = createState()
        startTutorial(S)
        expect(S.phase).toBe('tutorial')
        expect(TUTORIAL.map((t) => t.name)).toEqual(['Click', 'Hold', 'Slide', 'Hold, then slide', 'Click, slide, hold', 'Hold, slide, hold'])
        expect(run(S, 600, 0.5, 0)).toEqual([]) // 10 s waiting: no miss
        expect(S.lives).toBe(3)
        expect(run(S, 1, 0.5, 1)).toEqual(['zoneHit'])
        expect(S.tutorial).toBe(1)
    })
    it('a failed move comes back, at no cost', () => {
        const S = createState()
        startTutorial(S)
        S.tutorial = 2 // the slide
        Object.assign(S.zone, TUTORIAL[2].spec)
        S.pos = 0.25
        run(S, 5, 0.25, 0)
        run(S, 5, 0.25, 1)
        expect(run(S, 5, 0.4, 0)).toEqual(['zoneDirty']) // let go on the way
        expect([S.tutorial, S.zone.stage, S.lives]).toEqual([2, 0, 3])
    })
    it('an expert bot gets through it, then it says so once', () => {
        const S = createState(), bot = new Bot(SKILLS.expert, seeded(5))
        startTutorial(S)
        bot.events([{ type: 'start' }])
        const seen: string[] = []
        for (let i = 0; i < 60 * 30 && !seen.includes('tutorialDone'); i++) {
            const ev = update(S, bot.controls(S, DT), DT, () => 0.5)
            bot.events(ev)
            seen.push(...ev.map((e) => e.type))
        }
        expect(seen.filter((e) => e === 'zoneHit')).toHaveLength(6)
        expect(seen.filter((e) => e === 'tutorialDone')).toHaveLength(1)
    })
})
