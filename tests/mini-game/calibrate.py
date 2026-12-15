#!/usr/bin/env python3
"""Turns real games into a bot skill profile, so the bots play like a given player (rule T2).

Reads player logs and estimates, from what the logs record:
- reaction (s) and hand speed (teat lengths/s): a straight line through the time taken to reach a
  click first point against the distance to it (zones without a hoof; the first zone is left out);
- aim error: from the share of click zones missed without a hoof;
- slip: letting go too early during a slide; endHoldSlip: letting go on arriving at a hold at the end;
- kickMiss: share of hoofs the player did not let go for.
Writes them to tests/mini-game/profiles.json (merged with what is there), which the bot simulation
reads (`--profiles`). Games with no zone done (nobody playing) are left out.

    python3 tests/mini-game/calibrate.py                 # one profile per player or session, and "human" for them all
    python3 tests/mini-game/calibrate.py --name emilien --who "session A,session B"   # one profile from chosen sessions

The logs are cleaned first (sanitize.py).
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sanitize  # noqa: E402  (same folder)

HERE = os.path.dirname(os.path.abspath(__file__))
PROFILES = os.path.join(HERE, "profiles.json")
CLICK_TIME = 0.1  # seconds a bot's click stays pressed


def fit(games: list[dict]) -> dict | None:
    zs = [z for g in games for z in g["zones"]]
    pts = [(z["distance"], z["took"]) for z in zs
           if z["type"] == "click" and z["first"] == "click" and z["result"] == "hit" and not z["hoof"] and z["t"] > 0]
    pts += [(z["distance"], z["firstAt"]) for z in zs
            if z["type"] != "click" and z["first"] == "click" and z["firstAt"] is not None and not z["hoof"]]
    if len(pts) < 5:
        return None  # too few zones to say anything
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    mx, my = statistics.mean(xs), statistics.mean(ys)
    var = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in pts) / var if var else 0.0
    intercept = my - slope * mx
    # The game smooths the hand (about 0.03 s) and a bot presses on arrival: the rest is reaction.
    reaction = max(0.1, intercept - 0.03)
    speed = min(6.0, 1 / slope) if slope > 0.05 else 6.0

    clicks = [z for z in zs if z["type"] == "click" and z["first"] == "click" and not z["hoof"]]
    click_miss = 1 - sum(z["result"] == "hit" for z in clicks) / len(clicks) if clicks else 0.1
    # A wider aim error makes the hand land outside the zone and correct itself, which costs time.
    aim = round(min(1.0, 0.25 + 1.5 * click_miss), 2)

    slides = [z for z in zs if z["type"] == "slide" and z["firstAt"] is not None]
    slip = sum(z["result"] == "fail" for z in slides) / len(slides) if slides else 0.05
    doubles = [z for z in zs if z["type"] == "double" and z["firstAt"] is not None]
    double_fail = sum(z["result"] == "fail" for z in doubles) / len(doubles) if doubles else slip
    # A double fails on the way (slip) or on arriving at its end hold: 1 - (1 - slip)(1 - endHoldSlip).
    end_slip = max(0.0, 1 - (1 - double_fail) / (1 - slip)) if slip < 1 else 0.0

    kicks = [k for g in games for k in g["kicks"]]
    kick_miss = sum(k["hit"] for k in kicks) / len(kicks) if kicks else 0.0
    return {
        "reaction": round(reaction, 3), "speed": round(speed, 2), "aimNoise": aim, "slip": round(slip, 3),
        "endHoldSlip": round(end_slip, 3), "kickMiss": round(kick_miss, 3), "kickReaction": 0.25, "clickTime": CLICK_TIME,
        "_from": {"games": len(games), "zones": len(zs), "reachPoints": len(pts), "slides": len(slides), "doubles": len(doubles), "kicks": len(kicks)},
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("logs", nargs="*", help="player logs (.jsonl); default: tests/mini-game/logs/player-*.jsonl")
    ap.add_argument("--name", help="make one profile with this name (default: one per player or session, and 'human')")
    ap.add_argument("--who", help="with --name: the players or sessions to use, comma-separated (default: all)")
    a = ap.parse_args()
    paths = a.logs or sorted(glob.glob(os.path.join(HERE, "logs", "player-*.jsonl")))
    games, summary = sanitize.clean(paths)
    games = [g for g in games if g.get("source") != "bot"]
    print(sanitize.summary_text(summary) + "\n")
    if not games:
        sys.exit("No player games left after cleaning.")
    wanted: dict[str, list[dict]] = {}
    if a.name:
        who = set(a.who.split(",")) if a.who else None
        wanted[a.name] = [g for g in games if who is None or g["who"] in who]
    else:
        for g in games:
            wanted.setdefault(slug(g["who"]), []).append(g)
        wanted["human"] = games  # everyone together: the average real player
    profiles = json.load(open(PROFILES, encoding="utf-8")) if os.path.exists(PROFILES) else {}
    for name, gs in wanted.items():
        p = fit(gs)
        if p is None:
            print(f"{name}: too few zones to calibrate ({len(gs)} games), skipped")
            continue
        profiles[name] = {"name": name, **p}
        print(f"{name}: " + ", ".join(f"{k} {v}" for k, v in p.items() if not k.startswith("_")))
    with open(PROFILES, "w", encoding="utf-8") as f:
        json.dump(profiles, f, indent=2)
        f.write("\n")
    print(f"saved to {os.path.relpath(PROFILES)}")


def slug(who: str) -> str:
    return who.lower().replace(" ", "-")


if __name__ == "__main__":
    main()
