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

## Bots that play like a real player, and the tuning loop

```bash
python3 tests/mini-game/calibrate.py                     # one profile per player or session + "human" -> profiles.json
python3 tests/mini-game/calibrate.py --name emilien --who "session A"   # one named profile
pnpm analyze:mini-game --sim --skills emilien,novice,average   # compare the bots with the real games
python3 tests/mini-game/tune.py                          # search values for the survival targets
python3 tests/mini-game/tune.py --target novice=45,average=120 --hoof both --out tuning.md
```

- `calibrate.py` estimates each player's profile from their logs (games with no zone done are left out): reaction time and hand speed (a line through time to reach a click point against distance), aim error (clicks missed without a hoof), slips during a slide, letting go on arriving at an end hold, and how often a hoof is ignored. It writes `profiles.json`, which the bot simulation reads. With few games the numbers are rough: replay the calibration as logs accumulate.
- `tune.py` is the "simulate, measure, adjust" loop: one setting at a time (zone time, its decrease per level, level length, hoof frequency, tier levels, variant weights and their growth) it plays bot games, measures the median survival per profile and the level 1 success rate, and keeps the values closest to the targets (default novice 45 s, average 2 min, Claude's guess; level 1 success 80% for the calibrated profile). It also tries `kick.pauseZoneTimer` (the zone's timer stopping during a hoof, on in the game since 2026-12-15) with `--hoof off|on|both`. It never edits `config.ts`: it prints a before/after table.

## Cleaning and players

Every script first cleans the logs (`sanitize.py`, also runs alone): it leaves out corrupt lines, duplicates, idle games (no zone done), games abandoned mid-game, games whose tuning changed during play (debug panel), impossible times, and drops impossible zones; the report says how many and why. Name the player before a test with `?player=name` in the URL (or "player" in the debug panel's "game logs" folder): each name is analysed apart. Unnamed games are grouped in sessions, cut by a pause of over 2 minutes or 3 idle games in a row.

## Where the logs come from

- **Player games:** in dev (`pnpm start:mini-game`), every finished game is appended to `logs/player-YYYY-MM-DD.jsonl` by the dev server. Games where no zone was done (nobody playing, since the game restarts on its own) are not saved. A production build keeps the last 50 games in the browser; the debug GUI folder "game logs" downloads them as a `.jsonl` to drop in `logs/`.
- **Bot games:** `mini-game/src/sim/run.ts` plays games without rendering, through the same controls as a player, and writes `logs/bots.jsonl` (replaced on each run). The bots (`mini-game/src/sim/bot.ts`) have three skill profiles (novice, average, expert: reaction time, hand speed, aim error, slips); these profiles are guesses, to tune against real games.

The end screen and the browser console say where each game's log went. `logs/` is not committed (it is in `.gitignore`, so some editors grey it out or hide it). One game per line: its tuning values, survival time, level, score, every zone (variant, level, distance, time limit, time taken, result, lives after, whether a hoof came during it) and every hoof (`mini-game/src/gameLog.ts`).
