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

    python3 tests/mini-game/calibrate.py --name emilien tests/mini-game/logs/player-*.jsonl
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROFILES = os.path.join(HERE, "profiles.json")
CLICK_TIME = 0.1  # seconds a bot's click stays pressed


def active(games: list[dict]) -> list[dict]:
    return [g for g in games if g.get("source") == "player" and any(z["result"] == "hit" for z in g["zones"])]


def fit(games: list[dict]) -> dict:
    zs = [z for g in games for z in g["zones"]]
    pts = [(z["distance"], z["took"]) for z in zs
           if z["type"] == "click" and z["first"] == "click" and z["result"] == "hit" and not z["hoof"] and z["t"] > 0]
    pts += [(z["distance"], z["firstAt"]) for z in zs
            if z["type"] != "click" and z["first"] == "click" and z["firstAt"] is not None and not z["hoof"]]
    if len(pts) < 5:
        sys.exit(f"Only {len(pts)} usable zones: play a few more games first.")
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
    ap.add_argument("--name", default="player", help="profile name (default: player)")
    a = ap.parse_args()
    paths = a.logs or sorted(glob.glob(os.path.join(HERE, "logs", "player-*.jsonl")))
    games = active([json.loads(l) for p in paths for l in open(p, encoding="utf-8") if l.strip()])
    if not games:
        sys.exit("No player games with at least one zone done.")
    profile = {"name": a.name, **fit(games)}
    profiles = json.load(open(PROFILES, encoding="utf-8")) if os.path.exists(PROFILES) else {}
    profiles[a.name] = profile
    with open(PROFILES, "w", encoding="utf-8") as f:
        json.dump(profiles, f, indent=2)
        f.write("\n")
    print(json.dumps(profile, indent=2))
    print(f"saved to {os.path.relpath(PROFILES)}")


if __name__ == "__main__":
    main()
