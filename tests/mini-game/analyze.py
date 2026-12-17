#!/usr/bin/env python3
"""Balance report for the endless milking mini-game (rule T2).

Reads the game logs (one game per JSON line, written by the game page in dev and by the bot
simulation), and prints, per group of games (the player, each bot skill):
survival time and level reached, what was missed (each miss stresses the cow; lives before log version 3), success per zone variant and per level,
the time it takes to reach a zone against its time limit, and tuning suggestions.

    pnpm analyze:game                       # every log in tests/mini-game/logs/
    pnpm analyze:game --sim                 # play bot games first (30 per skill), then report
    pnpm analyze:game --sim --set zone.durPerLevel=0.02,endless.levelTime=20   # try values
    pnpm analyze:game path/to/file.jsonl --out report.md

Python 3.9+, standard library only.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import statistics
import subprocess
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sanitize  # noqa: E402  (same folder)

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
LOGS = os.path.join(HERE, "logs")
SIM_OUT = os.path.join(LOGS, "bots.jsonl")


def load(paths: list[str]) -> list[dict]:
    games = []
    for p in paths:
        with open(p, encoding="utf-8") as f:
            for n, line in enumerate(f, 1):
                line = line.strip()
                if not line:
                    continue
                try:
                    games.append(json.loads(line))
                except json.JSONDecodeError as e:
                    print(f"skipped {p}:{n}: {e}", file=sys.stderr)
    return games


def pacing_of(g: dict) -> str:
    """The flow preset the game was played with (log version 4); "" before it existed (the old generator)."""
    return f" · {g['pacing']}" if g.get("pacing") else ""


def group_of(g: dict) -> str:
    who = f"bot:{g.get('bot')}" if g.get("source") == "bot" else f"player: {g.get('who', '?')}"
    return who + pacing_of(g)


def gestures(z: dict) -> int:
    """The moves a zone asks: one per point, and a slide's release at its end."""
    return 1 if z["type"] == "click" else 2


SLOW = 1.5  # seconds: a zone that takes longer than this breaks the rhythm (Claude's threshold)


def variant(z: dict) -> str:
    if z["type"] == "click":
        return "hold" if z["first"] == "hold" else "click"
    if z["type"] == "slide":
        return f"slide {z['first']}"
    return f"double {z['first']}-{z['second']}"


def pct(n: int, d: int) -> str:
    return f"{100 * n / d:.0f}%" if d else "-"


def q(values: list[float], p: float) -> float:
    """Percentile p (0..1) by linear interpolation."""
    if not values:
        return float("nan")
    v = sorted(values)
    i = (len(v) - 1) * p
    lo, hi = int(i), min(int(i) + 1, len(v) - 1)
    return v[lo] + (v[hi] - v[lo]) * (i - lo)


def clock(s: float) -> str:
    return f"{int(s // 60)}:{int(s % 60):02d}"


def table(headers: list[str], rows: list[list]) -> str:
    cells = [headers] + [[str(c) for c in r] for r in rows]
    w = [max(len(r[i]) for r in cells) for i in range(len(headers))]
    line = lambda r: "| " + " | ".join(c.ljust(w[i]) for i, c in enumerate(r)) + " |"
    return "\n".join([line(cells[0]), "|" + "|".join("-" * (x + 2) for x in w) + "|"] + [line(r) for r in cells[1:]])


def reach_time(z: dict) -> float | None:
    """Seconds to reach a click first point and press it, when the zone got that far. Hold first
    points are left out: their timer stops while held, so their time is not comparable to the limit."""
    if z["first"] != "click":
        return None
    if z["firstAt"] is not None:
        return z["firstAt"]
    if z["type"] == "click" and z["result"] == "hit" and z["first"] == "click":
        return z["took"]
    return None


def report(games: list[dict], target: float, cleaning: str = "") -> str:
    out: list[str] = []
    w = out.append
    groups: dict[str, list[dict]] = defaultdict(list)
    for g in games:
        groups[group_of(g)].append(g)
        if g.get("source") != "bot":
            groups["all players" + pacing_of(g)].append(g)
    names = sorted(groups, key=lambda k: (not k.startswith("all"), not k.startswith("player"), k))
    ref = next((k for k in names if k.startswith("all players")), next((k for k in names if k.startswith("bot:average")), names[0]))

    w(f"# Mini-game balance report\n\n{len(games)} games. Reference group for the suggestions: **{ref}**.\n")
    if cleaning:
        w("## Data cleaning\n\n" + cleaning + "\n")

    # 1. Survival
    w("## Survival\n")
    rows = []
    for k in names:
        gs = groups[k]
        t = [g["survived"] for g in gs]
        capped = sum(1 for g in gs if g["zones"] and still_alive(g))
        rows.append([k, len(gs), clock(q(t, 0.25)), clock(statistics.median(t)), clock(q(t, 0.75)), clock(max(t)),
                     statistics.median(g["level"] for g in gs) + 1, max(g["level"] for g in gs) + 1,
                     round(statistics.median(g["score"] for g in gs)), capped])
    w(table(["group", "games", "time p25", "median", "p75", "best", "level (median)", "level (max)", "score (median)", "stopped alive"], rows))
    w("\nStill playing after (share of games):\n")
    marks = [30, 60, 120, 180, 300]
    w(table(["group"] + [clock(m) for m in marks], [[k] + [pct(sum(1 for g in groups[k] if g["survived"] >= m), len(groups[k])) for m in marks] for k in names]))

    # 2. Misses (each one stresses the cow; before log version 3, each cost a life)
    w("\n## What was missed\n")
    rows = []
    for k in names:
        c = Counter()
        for g in groups[k]:
            for z in g["zones"]:
                if z["result"] == "miss":
                    c["miss (too slow)"] += 1
                elif z["result"] == "fail":
                    c["fail (let go too early)"] += 1
        n = sum(c.values())
        rows.append([k, n, pct(c["miss (too slow)"], n), pct(c["fail (let go too early)"], n)])
    w(table(["group", "zones missed", "miss (too slow)", "fail (let go)"], rows))

    # 3. Variants
    w("\n## Success per zone variant\n")
    vs = ["click", "hold", "slide click", "slide hold", "double click-hold", "double hold-hold"]
    rows = []
    for k in names:
        c, n = Counter(), Counter()
        for g in groups[k]:
            for z in g["zones"]:
                n[variant(z)] += 1
                c[variant(z)] += z["result"] == "hit"
        rows.append([k] + [f"{pct(c[v], n[v])} ({n[v]})" for v in vs])
    w(table(["group"] + vs, rows))

    # 4. Pacing: how often something happens (Émilien, 2026-12-17: slides and holds break the rhythm)
    w("\n## Pacing (the rhythm)\n")
    spans = [(0, 30), (30, 60), (60, 120), (120, 180), (180, 300)]
    rows = []
    for k in names:
        zs = [z for g in groups[k] for z in g["zones"]]
        total = sum(z["took"] for z in zs)
        long = sum(z["took"] for z in zs if z["took"] > SLOW)
        per_span = []
        for a, b in spans:
            n = sum(gestures(z) for z in zs if a <= z["t"] < b and z["result"] == "hit")
            played = sum(max(0, min(g["survived"], b) - a) for g in groups[k])
            per_span.append(f"{n / played:.2f}" if played > 5 else "-")
        rows.append([k] + per_span + [f"{statistics.median(z['took'] for z in zs):.2f}" if zs else "-", pct(long, total) if total else "-",
                     f"{q([z['took'] for z in zs], 0.9):.2f}" if zs else "-"])
    w(table(["group"] + [f"moves/s {clock(a)}-{clock(b)}" for a, b in spans] + ["zone time (median s)", f"time in zones over {SLOW} s", "zone time p90"], rows))
    w(f"\nMoves/s: moves done in that stretch of the game, per second played in it (higher = livelier). A click or a hold is one move; a slide is two (press, let go at the end); a double is two (its two points). Missed zones count none. Time in zones over {SLOW} s: share of play time spent in long zones (the rhythm breaks).\n")

    # 5. Levels
    w(f"\n## Per level ({ref})\n")
    by_level: dict[int, list[dict]] = defaultdict(list)
    for g in groups[ref]:
        for z in g["zones"]:
            by_level[z["level"]].append(z)
    rows = []
    for lv in sorted(by_level):
        zs = by_level[lv]
        hits = sum(z["result"] == "hit" for z in zs)
        ratio = [r / z["limit"] for z in zs if (r := reach_time(z)) is not None and z["limit"] > 0]
        lim = [z["limit"] for z in zs]
        rows.append([lv + 1, len(zs), pct(hits, len(zs)), f"{statistics.median(lim):.2f}",
                     f"{q(ratio, 0.5):.0%}" if ratio else "-", f"{q(ratio, 0.9):.0%}" if ratio else "-"])
    w(table(["level", "zones", "hit rate", "time limit (median s)", "time used (median)", "time used (p90)"], rows))
    w("\nTime used: time to reach a click first point and press it, as a share of its limit (zones that got that far).\n")

    # 6. Suggestions
    w("\n## Suggestions (heuristics: check them in a game before keeping them)\n")
    w("\n".join(f"- {s}" for s in suggest(groups[ref], by_level, target, ref)) or "- Nothing stands out.")
    w("")
    return "\n".join(out)


def still_alive(g: dict) -> bool:
    """The game was stopped (bot time cap), not lost: lives left (log v1-2) or the cow under its stress limit (v3)."""
    z = g["zones"][-1]
    if "livesAfter" in z:
        return z["livesAfter"] > 0
    return z.get("stressAfter", 0) <= g["config"].get("stress", {}).get("limit", 60)


def suggest(gs: list[dict], by_level: dict[int, list[dict]], target: float, ref: str) -> list[str]:
    cfg = gs[-1]["config"]
    Z, T, E = cfg["zone"], cfg["zoneTypes"], cfg["endless"]
    tips = []
    zs = [z for g in gs for z in g["zones"]]
    lost = [z for z in zs if z["result"] != "hit"]

    med = statistics.median(g["survived"] for g in gs)
    if med < target * 0.7:
        f = target / max(med, 1)
        tips.append(f"Median survival {clock(med)} is under the {clock(target)} target: a slower ramp, e.g. endless.levelTime "
                    f"{E['levelTime']} -> {E['levelTime'] * min(f, 2):.0f}, zone.durPerLevel {Z['durPerLevel']} -> {Z['durPerLevel'] / min(f, 2):.3f}.")
    elif med > target * 1.5:
        tips.append(f"Median survival {clock(med)} is well over the {clock(target)} target: a faster ramp, e.g. endless.levelTime "
                    f"{E['levelTime']} -> {E['levelTime'] * 0.7:.0f}.")

    first = by_level.get(0, [])
    ratio = [r / z["limit"] for z in first if (r := reach_time(z)) is not None and z["limit"] > 0]
    if len(ratio) >= 10 and q(ratio, 0.9) > 0.9:
        tips.append(f"At level 1, one zone in ten uses {q(ratio, 0.9):.0%} of its time or more: the start is tight. "
                    f"zone.durBase {Z['durBase']} -> {Z['durBase'] + 0.15:.2f}.")
    elif len(ratio) >= 10 and q(ratio, 0.9) < 0.5:
        tips.append(f"At level 1, nine zones in ten use under half their time: the start is easy. zone.durBase {Z['durBase']} -> {Z['durBase'] - 0.1:.2f}.")

    for lv in sorted(by_level):
        zl = by_level[lv]
        if len(zl) >= 15 and sum(z["result"] == "hit" for z in zl) / len(zl) < 0.7:
            tips.append(f"Level {lv + 1} is a wall: under 70% of its zones are validated. Its time limit is about "
                        f"{statistics.median(z['limit'] for z in zl):.2f} s (zone.durPerLevel {Z['durPerLevel']}, zone.durMin {Z['durMin']}).")
            break

    rate = lambda v: (lambda l: (sum(z["result"] == "hit" for z in l) / len(l), len(l)) if l else (None, 0))([z for z in zs if variant(z) == v])
    base, _ = rate("click")
    for v in ["hold", "slide click", "slide hold", "double click-hold", "double hold-hold"]:
        r, n = rate(v)
        if base is not None and r is not None and n >= 10 and r < base - 0.15:
            fix = (f"zoneTypes.holdPointTime {T['holdPointTime']} -> {T['holdPointTime'] * 0.8:.2f}, or a lower weight or a later arrival for it (config group variants: its weight, unlockEvery)"
                   if "hold" in v else f"zoneTypes.slideEndTolerance {T['slideEndTolerance']} -> {T['slideEndTolerance'] + 0.5}")
            tips.append(f"'{v}' succeeds {r:.0%} of the time against {base:.0%} for a click ({n} zones): {fix}.")
    if ref.startswith("bot"):
        tips.append("These come from bots, whose skill profiles are guesses (apps/game/src/sim/bot.ts): play a few games in dev to compare with real logs.")
    return tips


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("logs", nargs="*", help="log files (.jsonl); default: every file in tests/mini-game/logs/")
    ap.add_argument("--sim", action="store_true", help="play bot games first (writes tests/mini-game/logs/bots.jsonl)")
    ap.add_argument("--games", type=int, default=30, help="bot games per skill (default 30)")
    ap.add_argument("--skills", default="novice,average,expert")
    ap.add_argument("--set", default="", help="tuning values for the bots, e.g. zone.durBase=0.9,endless.levelTime=20")
    ap.add_argument("--target", type=float, default=120, help="median survival aimed for, in seconds (default 120, a guess)")
    ap.add_argument("--out", help="also write the report to this file")
    ap.add_argument("--raw", action="store_true", help="skip the cleaning (sanitize.py)")
    ap.add_argument("--pacing", help="flow presets for --sim, e.g. old,smooth,lively,nervous (default: the game's default)")
    ap.add_argument("--profiles", help="extra bot profiles for --sim (default: tests/mini-game/profiles.json)")
    a = ap.parse_args()

    if a.sim:
        cmd = ["pnpm", "--silent", "sim:game", "--", "--games", str(a.games), "--skills", a.skills]
        if a.set:
            cmd += ["--set", a.set]
        if a.pacing:
            cmd += ["--pacing", a.pacing]
        prof = a.profiles or os.path.join(HERE, "profiles.json")
        if os.path.exists(prof):
            cmd += ["--profiles", os.path.abspath(prof)]
        subprocess.run(cmd, cwd=REPO, check=True)
    paths = a.logs or sorted(glob.glob(os.path.join(LOGS, "*.jsonl")))
    if not paths:
        sys.exit("No logs: play a game in dev (pnpm start:game) or add --sim.")
    if a.raw:
        games, cleaning = load(paths), "Raw logs, not cleaned (--raw)."
    else:
        games, summary = sanitize.clean(paths)
        cleaning = sanitize.summary_text(summary)
    if not games:
        sys.exit("The logs are empty.")
    text = report(games, a.target, cleaning)
    print(text)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text + "\n")


if __name__ == "__main__":
    main()
