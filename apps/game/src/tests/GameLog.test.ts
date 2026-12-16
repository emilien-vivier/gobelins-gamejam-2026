import { describe, expect, it } from 'vitest'
import GameLog from '../game/GameLog'
import { createState, practiceZone, resetGame, update, type State } from '../game/logic'
import { Bot, SKILLS, seeded } from '../sim/bot'

const DT = 1 / 60
const run = (S: State, log: GameLog, frames: number, pos: number, press: number) => {
    for (let i = 0; i < frames; i++) log.record(S, update(S, { pos, press, serial: false }, DT, () => 0.5))
}

describe('game log', () => {
    it('logs a validated zone with its type, time taken and the stress after it', () => {
        const S = createState(), log = new GameLog('player')
        log.record(S, resetGame(S, () => 0.5))
        S.phase = 'play'
        practiceZone(S, { type: 'click', center: 0.5, end: 0.5 })
        S.zone.duration = S.zone.left = 5
        log.record(S, [{ type: 'start' }]) // opens this zone
        run(S, log, 30, 0.5, 0) // 0.5 s to get there
        run(S, log, 1, 0.5, 1)
        const game = log.finish(S)
        expect(game.zones).toHaveLength(1)
        expect(game.zones[0]).toMatchObject({ type: 'click', first: 'click', result: 'hit', stressAfter: 0 })
        expect(game.zones[0].took).toBeCloseTo(31 / 60, 2)
    })
    it('logs a missed zone and the stress it brought', () => {
        const S = createState(), log = new GameLog('player')
        log.record(S, resetGame(S, () => 0.5))
        S.phase = 'play'
        S.zone.left = 0.01
        run(S, log, 1, 0, 0)
        expect(log.finish(S).zones[0]).toMatchObject({ result: 'miss', stressAfter: 20 })
    })
})

describe('bot', () => {
    it('an expert validates a slide: press at the top, slide down, let go at the tip', () => {
        const S = createState(), bot = new Bot(SKILLS.expert, seeded(3))
        practiceZone(S, { type: 'slide', center: 0.3, end: 0.7, first: 'click', second: 'click' })
        bot.events([{ type: 'start' }])
        const seen: string[] = []
        for (let i = 0; i < 120 && !seen.includes('zoneHit'); i++) {
            const ev = update(S, bot.controls(S, DT), DT, () => 0.5)
            bot.events(ev)
            seen.push(...ev.map((e) => e.type))
        }
        expect(seen).toEqual(['zoneStep', 'zoneHit'])
    })
})
