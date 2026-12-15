#!/usr/bin/env python3
"""Cleans mini-game logs before any analysis, and says who played each game (rule T2).

Used by analyze.py, calibrate.py and tune.py; also runs alone:

    python3 tests/mini-game/sanitize.py [logs...]      # what would be kept, left out, and why

A game is left out when:
- its line is not valid JSON or lacks the fields the analysis reads (corrupt);
- it is the same game twice (duplicate: same end time, length and score);
- no zone was done (idle: nobody playing, the game restarts on its own);
- it ends in a run of misses at full time and the next game is idle (walked away mid-game);
- its tuning values changed during the game, from the debug panel (configChanged, or values that
  differ from the rest of its session in older logs);
- a time in it is impossible (negative, or a game longer than an hour).
Zones with impossible times are dropped from the game (counted): a click reached in under 0.12 s
from more than 0.15 teat lengths away (not the first zone, which can be ready before it starts),
or a zone that took longer than its limit when no hold could pause it.
Games closed or reloaded before their end are never logged, so they need no rule.

Who played: the `player` field when set (?player=name or the debug panel). Otherwise games are
grouped in sessions, cut where more than 2 minutes pass between two games or 3 idle games follow
each other (someone left; the next person starts): "session A", "session B"...
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import string
from collections import Counter
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
LOGS = os.path.join(HERE, "logs")
REQUIRED = ("source", "date", "survived", "level", "score", "zones", "kicks", "config")
ZONE_KEYS = ("t", "level", "type", "first", "second", "distance", "limit", "firstAt", "took", "result")
SESSION_GAP = 120  # seconds between two games that start a new session
IDLE_RUN = 3  # idle games in a row that end a session


def is_idle(g: dict) -> bool:
    return not any(z["result"] == "hit" for z in g["zones"])


def when(g: dict) -> float:
    try:
        return datetime.fromisoformat(g["date"].replace("Z", "+00:00")).timestamp()
    except (ValueError, AttributeError):
        return 0.0


def read(paths: list[str]) -> tuple[list[dict], Counter, list[str]]:
    games, dropped, notes = [], Counter(), []
    for p in paths:
        with open(p, encoding="utf-8") as f:
            for n, line in enumerate(f, 1):
                if not line.strip():
                    continue
                try:
                    g = json.loads(line)
                    ok = isinstance(g, dict) and all(k in g for k in REQUIRED) and all(all(k in z for k in ZONE_KEYS) for z in g["zones"])
                except json.JSONDecodeError:
                    ok = False
                if not ok:
                    dropped["corrupt"] += 1
                    notes.append(f"{os.path.basename(p)}:{n} corrupt")
                    continue
                g["_file"] = os.path.basename(p)
                games.append(g)
    return games, dropped, notes


def assign_sessions(players: list[dict]) -> None:
    """Gives each player game a `who`: its player name, or a session letter."""
    players.sort(key=when)
    idx, last, idle_run, cut = 0, None, 0, False
    for g in players:
        if g.get("player"):
            g["who"] = g["player"]
            continue
        t = when(g)
        # A long pause, or the first game played after a run of idle ones, starts a new session.
        if last is not None and (t - last > SESSION_GAP or (cut and not is_idle(g))):
            idx += 1
            cut = False
        last = t
        idle_run = idle_run + 1 if is_idle(g) else 0
        if idle_run >= IDLE_RUN:
            cut = True  # someone left: the next game that is played starts a new session
        letters = string.ascii_uppercase
        g["who"] = "session " + (letters[idx] if idx < 26 else str(idx + 1))


def clean(paths: list[str]) -> tuple[list[dict], dict]:
    """The games to analyse, and a summary of what was left out."""
    games, dropped, notes = read(paths)
    for g in games:  # tests/mini-game/play.py plays in the browser as player "pybot-<profile>": a bot
        if str(g.get("player") or "").startswith("pybot-"):
            g["source"], g["bot"] = "bot", "py-" + g["player"][6:]
    seen, unique = set(), []
    for g in games:
        key = (g.get("source"), g.get("bot"), g.get("seed"), g["date"], g["survived"], g["score"])
        if key in seen:
            dropped["duplicate"] += 1
            continue
        seen.add(key)
        unique.append(g)
    bots = [g for g in unique if g["source"] == "bot"]
    players = [g for g in unique if g["source"] != "bot"]
    assign_sessions(players)

    # Tuning values: the session's most common ones; a game with others had them changed in the panel.
    usual: dict[str, Counter] = {}
    for g in players:
        usual.setdefault(g["who"], Counter())[json.dumps(g["config"], sort_keys=True)] += 1

    kept, zones_dropped = [], Counter()
    for i, g in enumerate(players):
        nxt = players[i + 1] if i + 1 < len(players) else None
        if g["survived"] < 0 or g["survived"] > 3600 or any(z["took"] < 0 or z["t"] < 0 for z in g["zones"]):
            dropped["impossible time"] += 1
            continue
        if is_idle(g):
            dropped["idle (no zone done)"] += 1
            continue
        tail = g["zones"][-3:]
        if (len(tail) == 3 and all(z["result"] == "miss" and z["took"] >= z["limit"] - 0.05 for z in tail)
                and nxt is not None and nxt["who"] == g["who"] and is_idle(nxt) and when(nxt) - when(g) < 15):
            dropped["walked away mid-game"] += 1
            continue
        top = usual[g["who"]].most_common(1)[0][0]
        if g.get("configChanged") or json.dumps(g["config"], sort_keys=True) != top:
            dropped["tuning changed during the game"] += 1
            continue
        good = []
        for j, z in enumerate(g["zones"]):
            too_fast = j > 0 and z["type"] == "click" and z["first"] == "click" and z["result"] == "hit" and z["distance"] > 0.15 and z["took"] < 0.12
            too_long = z["first"] == "click" and z["type"] == "click" and z["took"] > z["limit"] + 0.1
            if too_fast or too_long:
                zones_dropped["too fast to be human" if too_fast else "longer than its limit"] += 1
            else:
                good.append(z)
        g["zones"] = good
        kept.append(g)
    summary = {
        "read": len(games) + sum(v for k, v in dropped.items() if k == "corrupt"),
        "kept players": len(kept), "bots": len(bots), "dropped": dict(dropped), "zones dropped": dict(zones_dropped),
        "who": Counter(g["who"] for g in kept), "notes": notes,
        "sessions": session_spans(players),
    }
    return kept + bots, summary


def session_spans(players: list[dict]) -> dict[str, str]:
    spans: dict[str, list[float]] = {}
    for g in players:
        spans.setdefault(g["who"], []).append(when(g))
    fmt = lambda t: datetime.fromtimestamp(t).strftime("%H:%M")
    return {w: f"{fmt(min(ts))}-{fmt(max(ts))}, {len(ts)} games" for w, ts in spans.items()}


def summary_text(s: dict) -> str:
    lines = [f"Read {s['read']} games: {s['kept players']} player games kept, {s['bots']} bot games."]
    for reason, n in sorted(s["dropped"].items(), key=lambda kv: -kv[1]):
        lines.append(f"- left out, {reason}: {n}")
    for reason, n in s["zones dropped"].items():
        lines.append(f"- zones dropped, {reason}: {n}")
    if s["sessions"]:
        lines.append("\nWho played (sessions cut by a pause of over 2 min or 3 idle games; name players with ?player=name):\n")
        for w, span in s["sessions"].items():
            lines.append(f"- {w}: {span} ({s['who'].get(w, 0)} kept)")
    return "\n".join(lines)


def default_paths() -> list[str]:
    return sorted(glob.glob(os.path.join(LOGS, "*.jsonl")))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("logs", nargs="*")
    a = ap.parse_args()
    _, s = clean(a.logs or default_paths())
    print(summary_text(s))


if __name__ == "__main__":
    main()
