# Mini-game balance runs (rule T2)

`analyze.py` reads the logs of endless mini-game games and prints a balance report: survival time and level reached, what was missed (too slow, let go too early; each miss stresses the cow), success per zone variant and per level, the time used to reach a zone against its limit, and tuning suggestions (heuristics to check in a game).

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
python3 tests/mini-game/tune.py --target novice=45,average=120 --out tuning.md
```

- `calibrate.py` estimates each player's profile from their logs (games with no zone done are left out): reaction time and hand speed (a line through time to reach a click point against distance), aim error (clicks missed), slips during a slide, and letting go on arriving at an end hold (zones a hoof disturbed in logs from before 2026-12-15 are left out). It writes `profiles.json`, which the bot simulation reads. With few games the numbers are rough: replay the calibration as logs accumulate.
- `tune.py` is the "simulate, measure, adjust" loop: one setting at a time (zone time, its decrease per level, level length, how often a new move comes in, stress per miss and how fast the cow calms down, variant weights and their growth) it plays bot games, measures the median survival per profile and the level 1 success rate, and keeps the values closest to the targets (default novice 45 s, average 2 min, Claude's guess; level 1 success 80% for the calibrated profile). It never edits `config.ts`: it prints a before/after table.

## Cleaning and players

Every script first cleans the logs (`sanitize.py`, also runs alone): it leaves out corrupt lines, duplicates, idle games (no zone done), games abandoned mid-game, games whose tuning changed during play (debug panel), impossible times, and drops impossible zones; the report says how many and why. Name the player before a test with `?player=name` in the URL (or "player" in the debug panel's "game logs" folder): each name is analysed apart. Unnamed games are grouped in sessions, cut by a pause of over 2 minutes or 3 idle games in a row.

## Where the logs come from

- **Player games:** in dev (`pnpm start:mini-game`), every finished game is appended to `logs/player-YYYY-MM-DD.jsonl` by the dev server. Games where no zone was done (nobody playing, since the game restarts on its own) are not saved. A production build keeps the last 50 games in the browser; the debug GUI folder "game logs" downloads them as a `.jsonl` to drop in `logs/`.
- **Bot games:** `mini-game/src/sim/run.ts` plays games without rendering, through the same controls as a player, and writes `logs/bots.jsonl` (replaced on each run). The bots (`mini-game/src/sim/bot.ts`) have three skill profiles (novice, average, expert: reaction time, hand speed, aim error, slips); these profiles are guesses, to tune against real games.

The browser console says where each game's log went. `logs/` is not committed (it is in `.gitignore`, so some editors grey it out or hide it). One game per line: its tuning values, survival time, level, score, every zone (variant, level, distance, time limit, time taken, result, the cow's stress after it) and the game's highest stress (`mini-game/src/gameLog.ts`, log version 3; version 1 also recorded the hoofs, versions 1 and 2 the lives, both since removed).

## A Python bot in the browser

`play.py` plays the real game in a browser with the mouse, like a person with a chosen profile (novice, average, expert, or one from `profiles.json` such as `human`): reaction time, hand speed, aim error, slides let go too early, end holds let go on arrival. The game logs each game as usual (player `pybot-<profile>`, which the analysis treats as a bot), and the script prints a summary per game and overall. Needs Playwright for Python once: `pip install -r tests/mini-game/requirements.txt && playwright install chromium`.

```sh
python3 tests/mini-game/play.py                               # 3 games, "human" profile, visible browser
python3 tests/mini-game/play.py --profile expert --games 1
python3 tests/mini-game/play.py --headless --games 5 --video videos/   # no window, one .webm per run
python3 tests/mini-game/play.py --fast 200 --profile human    # 200 games in seconds: the TypeScript bot, no browser
```

It starts the dev server if it is not running. The browser plays in real time; the bot follows the game's own clock, so a slow machine slows both. It skips the tutorial unless `--tutorial`.
