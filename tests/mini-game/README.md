# Mini-game balance runs (rule T2)

`analyze.py` reads the logs of endless mini-game games and prints a balance report: survival time and level reached, why lives were lost (too slow, during a hoof, let go too early), success per zone variant and per level, the time used to reach a zone against its limit, and tuning suggestions (heuristics to check in a game).

```bash
pnpm analyze:mini-game                 # every log in tests/mini-game/logs/
pnpm analyze:mini-game --sim           # play 30 bot games per skill first, then report
pnpm analyze:mini-game --sim --set zone.durBase=0.9,endless.levelTime=20   # try values without editing config.ts
pnpm analyze:mini-game --target 180 --out report.md
pnpm sim:mini-game -- --games 50 --skills average   # bot games only
```

Python 3.9+, standard library only.

## Where the logs come from

- **Player games:** in dev (`pnpm start:mini-game`), every finished game is appended to `logs/player-YYYY-MM-DD.jsonl` by the dev server. A production build keeps the last 50 games in the browser; the debug GUI folder "game logs" downloads them as a `.jsonl` to drop in `logs/`.
- **Bot games:** `mini-game/src/sim/run.ts` plays games without rendering, through the same controls as a player, and writes `logs/bots.jsonl` (replaced on each run). The bots (`mini-game/src/sim/bot.ts`) have three skill profiles (novice, average, expert: reaction time, hand speed, aim error, slips); these profiles are guesses, to tune against real games.

The end screen and the browser console say where each game's log went. `logs/` is not committed (it is in `.gitignore`, so some editors grey it out or hide it). One game per line: its tuning values, survival time, level, score, every zone (variant, level, distance, time limit, time taken, result, lives after, whether a hoof came during it) and every hoof (`mini-game/src/gameLog.ts`).
