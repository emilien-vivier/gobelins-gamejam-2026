import { CFG } from './config'
import type { GameEvent, PointKind, State, ZoneType } from './logic'

// Structured log of one game, for the balance analysis (rule T2: tests/mini-game/analyze.py reads it).
// Pure: fed the state and the events after each update, no DOM. The game page and the bot
// simulation (sim/run.ts) write the same format, one game per JSON line.

export const LOG_VERSION = 3 // 2: no hoofs (no `hoof`, `kicks`); 3: the cow's stress replaces the lives (`stressAfter`, `stressMax`)

export type ZoneResult = 'hit' | 'miss' | 'fail' // miss: its time ran out; fail: let go too early

export interface ZoneEntry {
    t: number // seconds survived when the zone appeared
    level: number
    type: ZoneType
    first: PointKind
    second: PointKind
    distance: number // teat length from where the hand was expected to the first point
    limit: number // seconds to reach the first point (the zone's time limit)
    firstAt: number | null // seconds after it appeared that the first point was done (linked zones)
    took: number // seconds from appearing to its result
    result: ZoneResult
    perfect: boolean
    stressAfter: number // the cow's stress after this zone
    comboBefore: number
}

export interface GameRecord {
    version: number
    source: 'player' | 'bot'
    bot?: string // the bot's skill profile
    player?: string // who played, when set (URL ?player=name or the debug panel)
    date: string
    seed?: number
    survived: number // seconds
    level: number // level reached
    stressMax: number // the cow's highest stress in the game (past CFG.stress.limit: lost)
    score: number
    milk: number
    zones: ZoneEntry[]
    config: typeof CFG // the tuning values at the end of the game
    configChanged?: boolean // the values changed during the game (debug panel): not comparable
    rhythm?: { bpm: number; grid: number; snapTime: boolean } // the game followed the music's beat (zones on its grid); absent: no rhythm
}

interface Open { entry: Omit<ZoneEntry, 'took' | 'result' | 'perfect' | 'stressAfter' | 'comboBefore'>; start: number; combo: number }

export class GameLog {
    private zones: ZoneEntry[] = []
    private open: Open | null = null
    private source: GameRecord['source']
    private bot?: string
    private seed?: number
    private configAtStart = ''
    player?: string
    /** Set by the caller while the game follows the music's beat; left out of the record otherwise. */
    rhythm?: GameRecord['rhythm']

    constructor(source: GameRecord['source'], bot?: string, seed?: number) {
        this.source = source
        this.bot = bot
        this.seed = seed
    }

    /** Call with the events of each update (and of resetGame), after it ran. */
    record(S: State, events: GameEvent[]) {
        for (const e of events) {
            if (e.type === 'start') {
                this.zones = []
                this.configAtStart = JSON.stringify(CFG)
                this.openZone(S)
            } else if (e.type === 'zoneStep' && this.open && this.open.entry.firstAt === null) {
                this.open.entry.firstAt = S.elapsed - this.open.start
            } else if (e.type === 'zoneHit' || e.type === 'zoneMiss' || e.type === 'zoneDirty') {
                this.closeZone(S, e.type === 'zoneHit' ? 'hit' : e.type === 'zoneMiss' ? 'miss' : 'fail', e.type === 'zoneHit' && e.perfect)
                this.openZone(S) // the rules already moved on to the next zone
            }
        }
    }

    /** The finished game. */
    finish(S: State): GameRecord {
        return {
            version: LOG_VERSION, source: this.source, bot: this.bot, player: this.player, date: new Date().toISOString(), seed: this.seed,
            configChanged: JSON.stringify(CFG) !== this.configAtStart,
            rhythm: this.rhythm,
            survived: round(S.elapsed), level: S.level, stressMax: round(Math.max(S.stress, ...this.zones.map((z) => z.stressAfter), 0)), score: S.score, milk: round(S.milk),
            zones: this.zones, config: structuredClone(CFG),
        }
    }

    private openZone(S: State) {
        const Z = S.zone
        this.open = {
            start: S.elapsed + Z.wait, // on the beat, a zone waits for its grid line before it can be played
            combo: S.combo,
            entry: {
                t: round(S.elapsed), level: S.level, type: Z.type, first: Z.first ?? 'click', second: Z.second ?? 'click',
                distance: round(Math.abs(Z.center - Z.prev)), limit: round(Z.duration), firstAt: null,
            },
        }
    }

    private closeZone(S: State, result: ZoneResult, perfect: boolean) {
        const o = this.open
        if (!o) return
        const firstAt = o.entry.firstAt === null ? null : round(o.entry.firstAt)
        this.zones.push({ ...o.entry, firstAt, took: round(S.elapsed - o.start), result, perfect, stressAfter: round(S.stress), comboBefore: o.combo })
        this.open = null
    }
}

const round = (x: number) => Math.round(x * 1000) / 1000
