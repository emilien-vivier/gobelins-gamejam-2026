#!/usr/bin/env python3
"""Simulate, measure, adjust: searches tuning values so bot games hit survival targets (rule T2).

For each candidate set of values it plays bot games (mini-game/src/sim/run.ts, the game's real
rules), measures the median survival per profile and the level 1 success rate, and keeps the
values closest to the targets (a coordinate search: one setting at a time, a few passes).
It does not change config.ts: it prints a before/after table to copy from.

    python3 tests/mini-game/tune.py                       # targets: novice 45 s, average 120 s
    python3 tests/mini-game/tune.py --target novice=45,average=120,emilien=60 --games 30
    python3 tests/mini-game/tune.py --hoof both           # compare with the hoof pausing the zone timer

Profiles come from mini-game/src/sim/bot.ts and tests/mini-game/profiles.json (calibrate.py).
"""
from __future__ import annotations

import argparse
import json
import math
import os
import statistics
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
GAME = os.path.join(REPO, "mini-game")
PROFILES = os.path.join(HERE, "profiles.json")

# The settings searched, with the values tried; the first of each is the starting point (read from config.ts by --from-config).
SEARCH: dict[str, list] = {
    "zone.durBase": [0.7, 0.85, 1.0, 1.2],
    "zone.durPerLevel": [0.03, 0.02, 0.01],
    "endless.levelTime": [15, 20, 30],
    "kick.gapBase,kick.afterGapBase": [(1.8, 1.5), (2.7, 2.25), (4.0, 3.3)],
    "tiers.mediumLevel,tiers.hardLevel,tiers.milkmaidLevel": [(2, 4, 6), (1, 3, 5), (3, 6, 9), (2, 5, 8)],
    "variants.slideClick,variants.hold": [(1.5, 1.5), (1, 1), (0.6, 0.6)],
    "variants.growPerLevel": [0.25, 0.15, 0.4],
}


def flat(choice: dict) -> dict[str, float]:
    out = {}
    for key, value in choice.items():
        keys = key.split(",")
        values = value if isinstance(value, (tuple, list)) else (value,)
        out.update(zip(keys, values))
    return out


def simulate(values: dict[str, float], profiles: list[str], games: int, seed: int) -> list[dict]:
    with tempfile.NamedTemporaryFile(suffix=".jsonl", delete=False) as f:
        out = f.name
    cmd = ["node", ".sim/run.js", "--games", str(games), "--skills", ",".join(profiles), "--out", out,
           "--seed", str(seed), "--max-time", "600", "--set", ",".join(f"{k}={v}" for k, v in values.items())]
    if os.path.exists(PROFILES):
        cmd += ["--profiles", PROFILES]
    subprocess.run(cmd, cwd=GAME, check=True, stdout=subprocess.DEVNULL)
    with open(out, encoding="utf-8") as f:
        games_ = [json.loads(l) for l in f if l.strip()]
    os.unlink(out)
    return games_


def measure(games: list[dict]) -> dict[str, dict]:
    by: dict[str, list[dict]] = {}
    for g in games:
        by.setdefault(g["bot"], []).append(g)
    res = {}
    for name, gs in by.items():
        l1 = [z for g in gs for z in g["zones"] if z["level"] == 0]
        lost = [z for g in gs for z in g["zones"] if z["result"] != "hit"]
        res[name] = {
            "median": statistics.median(g["survived"] for g in gs),
            "l1": sum(z["result"] == "hit" for z in l1) / len(l1) if l1 else 0,
            "hoof": sum(1 for z in lost if z["result"] == "miss" and z.get("hoof")) / len(lost) if lost else 0,
        }
    return res


def score(m: dict[str, dict], targets: dict[str, float], wall: str) -> float:
    s = sum(math.log(max(m[p]["median"], 1) / t) ** 2 for p, t in targets.items())
    return s + 4 * max(0.0, 0.8 - m[wall]["l1"]) ** 2  # the level 1 wall, for the wall profile


def search(base: dict, targets: dict, wall: str, profiles: list[str], games: int, passes: int) -> tuple[dict, dict]:
    choice = dict(base)
    best = score(measure(simulate(flat(choice), profiles, games, 1)), targets, wall)
    for _ in range(passes):
        changed = False
        for key, options in SEARCH.items():
            for opt in options:
                if opt == choice[key]:
                    continue
                trial = {**choice, key: opt}
                s = score(measure(simulate(flat(trial), profiles, games, 1)), targets, wall)
                if s < best - 1e-6:
                    best, choice, changed = s, trial, True
            print(f"  {key} = {choice[key]}  (score {best:.3f})", file=sys.stderr)
        if not changed:
            break
    return choice, measure(simulate(flat(choice), profiles, games * 2, 1000))  # checked again on other seeds


def clock(s: float) -> str:
    return f"{int(s // 60)}:{int(s % 60):02d}"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--target", default="human=60,novice=45,average=120", help="median survival per profile, in seconds (human: calibrated on real players)")
    ap.add_argument("--wall", default="", help="profile whose level 1 success should reach 80%% (default: human if calibrated, else emilien, else novice)")
    ap.add_argument("--games", type=int, default=24, help="games per profile per trial (default 24)")
    ap.add_argument("--passes", type=int, default=2)
    ap.add_argument("--hoof", choices=["off", "on", "both"], default="both", help="kick.pauseZoneTimer: as now (off), paused during a hoof (on), or both")
    ap.add_argument("--out", help="also write the table to this file")
    a = ap.parse_args()

    targets = {k: float(v) for k, v in (p.split("=") for p in a.target.split(","))}
    known = json.load(open(PROFILES, encoding="utf-8")) if os.path.exists(PROFILES) else {}
    wall = a.wall or next((p for p in ("human", "emilien") if p in known), "novice")
    profiles = sorted(set(targets) | {wall})
    subprocess.run(["pnpm", "--silent", "exec", "vite", "build", "--ssr", "src/sim/run.ts", "--outDir", ".sim", "--emptyOutDir", "--logLevel", "warn"], cwd=GAME, check=True)

    # Today's values, as config.ts has them (read from a one-game run), tried first.
    cfg = simulate({}, ["average"], 1, 1)[0]["config"]
    current = {}
    for key in list(SEARCH):
        vals = tuple(cfg[k.split(".")[0]][k.split(".")[1]] for k in key.split(","))
        current[key] = vals if len(vals) > 1 else vals[0]
        if current[key] not in SEARCH[key]:
            SEARCH[key] = [current[key]] + SEARCH[key]
    rows, lines = [], []
    now_pause = int(cfg["kick"]["pauseZoneTimer"])
    before = measure(simulate(flat(current), profiles, a.games * 2, 1000))
    rows.append(("now", current, now_pause, before))
    for hoof in ([0, 1] if a.hoof == "both" else [int(a.hoof == "on")]):
        print(f"searching, hoof pauses the timer: {'yes' if hoof else 'no'}", file=sys.stderr)
        SEARCH["kick.pauseZoneTimer"] = [hoof]
        base = {**current, "kick.pauseZoneTimer": hoof}
        choice, after = search(base, targets, wall, profiles, a.games, a.passes)
        del SEARCH["kick.pauseZoneTimer"]
        rows.append((f"tuned, hoof {'pauses' if hoof else 'does not pause'} the timer", choice, hoof, after))

    head = ["setting"] + [r[0] for r in rows]
    lines.append("| " + " | ".join(head) + " |")
    lines.append("|" + "---|" * len(head))
    for key in SEARCH:
        if key == "kick.pauseZoneTimer":
            continue
        lines.append(f"| `{key}` | " + " | ".join(str(r[1][key]) for r in rows) + " |")
    lines.append("| `kick.pauseZoneTimer` | " + " | ".join(str(r[2]) for r in rows) + " |")
    for p in profiles:
        t = f" (target {clock(targets[p])})" if p in targets else ""
        lines.append(f"| **{p}** median survival{t} | " + " | ".join(clock(r[3][p]["median"]) for r in rows) + " |")
        lines.append(f"| {p}: level 1 success | " + " | ".join(f"{r[3][p]['l1']:.0%}" for r in rows) + " |")
        lines.append(f"| {p}: lives lost during a hoof | " + " | ".join(f"{r[3][p]['hoof']:.0%}" for r in rows) + " |")
    text = "\n".join(lines)
    print(text)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text + "\n")


if __name__ == "__main__":
    main()
