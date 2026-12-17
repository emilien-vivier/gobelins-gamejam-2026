import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { applyFlowPreset, FLOW_DEFAULT, FLOW_PRESETS, GAME_CONFIG } from '../common/gameConfig'
import GameLog from '../game/GameLog'
import { createState, resetGame, update } from '../game/logic'
import { Bot, SKILLS, seeded, type Skill } from './bot'

// Plays endless games with the bots, without rendering, and writes their logs (rule T2).
// Run from the repo root: `pnpm sim:mini-game -- --games 30 --skills novice,average,expert`
// (tests/mini-game/analyze.py --sim runs it for you). Node only: built by Vite in SSR mode.

declare const process: { argv: string[]; exit(code: number): never }

const args = new Map<string, string>()
for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i]
    if (a.startsWith('--')) args.set(a.slice(2), process.argv[i + 1]?.startsWith('--') ? 'true' : process.argv[++i] ?? 'true')
}
const games = Number(args.get('games') ?? 30)
const skills = (args.get('skills') ?? 'novice,average,expert').split(',')
const out = args.get('out') ?? '../../tests/mini-game/logs/bots.jsonl'
const maxTime = Number(args.get('max-time') ?? 900) // seconds; a game that lasts longer is stopped
const firstSeed = Number(args.get('seed') ?? 1)
// Flow presets to compare (gameConfig.ts FLOW_PRESETS), each played by every skill: --pacing old,lively
const pacings = (args.get('pacing') ?? FLOW_DEFAULT).split(',')
for (const p of pacings) if (!FLOW_PRESETS[p]) { console.error(`unknown pacing ${p} (${Object.keys(FLOW_PRESETS).join(', ')})`); process.exit(1) }
const sets: [Record<string, number>, string, number][] = []
// Tuning to try without editing common/gameConfig.ts: --set zone.durPerLevel=0.02,endless.levelTime=20
for (const pair of (args.get('set') ?? '').split(',').filter(Boolean)) {
    const [path, value] = pair.split('=')
    const [group, key] = path.split('.') as [keyof typeof GAME_CONFIG, string]
    const g = GAME_CONFIG[group] as Record<string, number> | undefined
    if (!g || !(key in g)) { console.error(`unknown setting ${path}`); process.exit(1) }
    sets.push([g, key, Number(value)])
}

// Skill profiles from a file (tests/mini-game/calibrate.py writes profiles.json), added to the built-in ones.
if (args.get('profiles')) Object.assign(SKILLS, JSON.parse(readFileSync(args.get('profiles') as string, 'utf8')) as Record<string, Skill>)

const DT = 1 / 60
const lines: string[] = []
for (const pacing of pacings) {
applyFlowPreset(pacing)
// --set wins over the preset.
for (const [g, key, value] of sets) g[key] = value
for (const name of skills) {
    const skill = SKILLS[name]
    if (!skill) { console.error(`unknown skill ${name} (${Object.keys(SKILLS).join(', ')})`); process.exit(1) }
    for (let g = 0; g < games; g++) {
        const seed = firstSeed + g
        const rng = seeded(seed), botRng = seeded(seed * 7919 + 13)
        const S = createState(), bot = new Bot(skill, botRng), log = new GameLog('bot', name, seed)
        const start = resetGame(S, rng)
        log.record(S, start)
        bot.events(start)
        while (S.phase !== 'over' && S.elapsed < maxTime) {
            const ev = update(S, bot.controls(S, DT), DT, rng)
            log.record(S, ev)
            bot.events(ev)
        }
        lines.push(JSON.stringify(log.finish(S)))
    }
    console.log(`${pacing} · ${name}: ${games} games`)
}
}
mkdirSync(out.replace(/\/[^/]*$/, ''), { recursive: true })
writeFileSync(out, lines.join('\n') + '\n')
console.log(`wrote ${lines.length} games to ${out}`)
