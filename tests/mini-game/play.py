#!/usr/bin/env python3
"""A Python bot that plays the mini-game in a real browser, with the mouse, like a person.

It opens the dev game (http://localhost:5177), reads where the zone is on each frame and moves
the mouse and presses its button the way the chosen skill profile would: a reaction time before
moving, a limited hand speed, an aim error, slides let go too early, hoofs not noticed, holds let
go on arrival. The same profiles as the TypeScript bots (mini-game/src/sim/bot.ts: novice,
average, expert) and the calibrated ones (profiles.json: human, emilien, session-a...).

Each finished game is logged by the game itself, in the same format as a real game
(tests/mini-game/logs/player-YYYY-MM-DD.jsonl, player "pybot-<profile>", which the analysis
groups as a bot), and a summary is printed.

The browser plays in real time: a 1-minute game takes a minute. To play many games fast, --fast
runs the TypeScript bot (same skills, same rules, no rendering) from here instead.

Needs (once): pip install playwright && playwright install chromium
Then, with the game running (pnpm start:mini-game, or the script starts it):

    python3 tests/mini-game/play.py                      # 3 games, calibrated "human", visible browser
    python3 tests/mini-game/play.py --profile expert --games 1
    python3 tests/mini-game/play.py --headless --games 5 # no window
    python3 tests/mini-game/play.py --video out/         # record each game (.webm)
    python3 tests/mini-game/play.py --fast 200 --profile human   # 200 games in seconds, no browser
"""
from __future__ import annotations

import argparse
import json
import math
import random
import re
import statistics
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
TIERS = ["EASY", "MEDIUM", "HARD", "MILKMAID"]


# --- Profiles -----------------------------------------------------------------------------------

def load_profiles(extra: str | None) -> dict[str, dict]:
    """The TypeScript bots' built-in skills (read from bot.ts, one source) plus profiles.json."""
    src = (REPO / "mini-game/src/sim/bot.ts").read_text()
    out: dict[str, dict] = {}
    for name, body in re.findall(r"(\w+): \{ name: '\w+', ([^}]*)\}", src):
        out[name] = {"name": name, **{k: float(v) for k, v in re.findall(r"(\w+): ([\d.]+)", body)}}
    path = Path(extra) if extra else HERE / "profiles.json"
    if path.exists():
        out.update(json.loads(path.read_text()))
    return out


# --- The player ---------------------------------------------------------------------------------

def point_kind(z: dict) -> str | None:
    """What the point to play now is: 'click', 'hold', or None (the end of a slide: let go)."""
    if z["stage"] == 0:
        return z.get("first") or "click"
    return (z.get("second") or "click") if z["type"] == "double" else None


class Player:
    """Port of the TypeScript Bot (mini-game/src/sim/bot.ts), driven by what the page shows."""

    def __init__(self, skill: dict, rng: random.Random):
        self.k, self.rng = skill, rng
        self.pos = 0.0
        self.press = 0
        self.wait = 0.0
        self.aim = 0.0
        self.key = None
        self.last_left = 0.0
        self.click_left = 0.0
        self.stuck = 0.0
        self.slip_at = -1.0
        self.kick_wait = 0.0
        self.kick_seen = False
        self.ignore_kick = False
        self.end_slip = False

    def set_aim(self, z: dict, noise: float) -> None:
        target = z["end"] if z["stage"] == 1 else z["center"]
        self.aim = min(1.0, max(0.0, target + self.rng.gauss(0, 1) * self.k["aimNoise"] * noise * z["half"]))

    def correct(self, z: dict, arrived: bool, dt: float) -> None:
        """Arrived and nothing happens (aimed outside the zone): notice it, aim again, closer."""
        if not arrived or z["held"] > 0:
            self.stuck = 0
            return
        self.stuck += dt
        if self.stuck < 0.2 + self.k["reaction"] * 0.5:
            return
        self.stuck = 0
        self.set_aim(z, 0.4)
        # Nothing happens: let go, so the next press is a new one (a point only counts a new press,
        # e.g. after staying pressed through a hoof). Not on the way down, where letting go fails.
        if z["stage"] == 0:
            self.press, self.click_left = 0, 0

    def step(self, s: dict, dt: float) -> tuple[float, int]:
        """Mouse height (0 top of the teat, 1 tip) and button (0/1) for this frame."""
        k, z = self.k, s["zone"]
        if s["phase"] not in ("play", "intro", "tutorial"):
            return self.pos, 0
        # A new zone (or the same one again after a failure): its timer starts over.
        key = (z["type"], z["center"], z["end"], z["first"], z["second"], z["stage"])
        fresh = z["left"] > self.last_left + 0.05
        self.last_left = z["left"]
        if key != self.key or fresh:
            self.key = key
            self.set_aim(z, 1)
            self.wait = k["reaction"] if z["stage"] == 0 else 0
            self.stuck = 0
            if z["stage"] == 0:
                self.press, self.click_left = 0, 0
                self.slip_at = (z["center"] + (z["end"] - z["center"]) * self.rng.random()
                                if z["type"] != "click" and self.rng.random() < k["slip"] else -1)
            else:
                self.end_slip = point_kind(z) == "hold" and self.rng.random() < k.get("endHoldSlip", 0)

        self.wait -= dt
        move = k["speed"] * dt
        if self.wait <= 0:
            self.pos += max(-move, min(move, self.aim - self.pos))

        # The hoof: let go after the reaction time, stay released while it lasts, keep moving.
        if s["kick"] != 0 and not self.kick_seen:
            self.kick_seen = True
            self.ignore_kick = self.rng.random() < k.get("kickMiss", 0)
            self.kick_wait = k["kickReaction"]
        if s["kick"] != 0 and not self.ignore_kick:
            self.kick_wait -= dt
            if self.kick_wait <= 0:
                self.press, self.click_left = 0, 0
            return self.pos, self.press
        if s["kick"] == 0:
            self.kick_seen = False
        if self.wait > 0:
            return self.pos, self.press

        # Arrived once the game's own (smoothed) hand is there too, as seen on screen.
        arrived = abs(self.pos - self.aim) < 1e-3 and abs(s["pos"] - self.aim) < 0.02
        kind = point_kind(z)
        if z["stage"] == 1:
            if self.slip_at >= 0 and self.pos >= self.slip_at:  # slips on the way down
                self.press, self.slip_at = 0, -1
            elif kind is None:
                if arrived:
                    self.press = 0  # the slide's end: let go
            elif arrived and self.end_slip:
                self.press = 0  # thinks the zone is done on arrival
            else:
                self.press = 1
                self.correct(z, arrived, dt)
            return self.pos, self.press
        if not arrived:
            if self.click_left <= 0:
                self.press = 0
            return self.pos, self.press
        if kind == "hold" or z["type"] != "click":
            self.press = 1
            self.correct(z, arrived, dt)
            return self.pos, self.press
        # A click: press briefly, let go, try again closer if nothing happened.
        if self.click_left > 0:
            self.click_left -= dt
            if self.click_left <= 0:
                self.press = 0
        elif self.press == 0:
            self.press, self.click_left = 1, k["clickTime"]
        else:
            self.press = 0
        self.correct(z, arrived, dt)
        return self.pos, self.press


# --- Summary ------------------------------------------------------------------------------------

def clock(t: float) -> str:
    return f"{int(t // 60)}:{int(t % 60):02d}"


def tier(level: int) -> str:
    # Read from config.ts would be better; these are its defaults (tiers 2/4/6).
    return TIERS[3 if level >= 6 else 2 if level >= 4 else 1 if level >= 2 else 0]


def describe(g: dict) -> str:
    lost = {"too slow": 0, "during a hoof": 0, "let go": 0}
    for z in g["zones"]:
        if z["result"] == "miss":
            lost["during a hoof" if z.get("hoof") else "too slow"] += 1
        elif z["result"] == "fail":
            lost["let go"] += 1
    hits = sum(z["result"] == "hit" for z in g["zones"])
    level = max((z["level"] for z in g["zones"]), default=0)
    causes = ", ".join(f"{n} {c}" for c, n in lost.items() if n) or "none"
    return (f"survived {clock(g['survived'])}, tier {tier(level)} (level {level + 1}), score {g['score']}, "
            f"{hits} zones done, lives lost: {causes}")


def summary(games: list[dict], name: str) -> None:
    if not games:
        print("No finished game.")
        return
    times = [g["survived"] for g in games]
    print(f"\n{name}: {len(games)} games, median survival {clock(statistics.median(times))}, best {clock(max(times))}")
    lost: dict[str, int] = {}
    for g in games:
        for z in g["zones"]:
            if z["result"] != "hit":
                c = "missed during a hoof" if z["result"] == "miss" and z.get("hoof") else \
                    "too slow" if z["result"] == "miss" else "let go too early"
                lost[c] = lost.get(c, 0) + 1
    n = sum(lost.values()) or 1
    print("lives lost: " + ", ".join(f"{c} {100 * v // n}%" for c, v in sorted(lost.items(), key=lambda x: -x[1])))
    tiers: dict[str, int] = {}
    for g in games:
        t = tier(max((z["level"] for z in g["zones"]), default=0))
        tiers[t] = tiers.get(t, 0) + 1
    print("tier reached: " + ", ".join(f"{t} {tiers.get(t, 0)}" for t in TIERS))


# --- Fast mode: the TypeScript bot, no browser --------------------------------------------------

def fast(a: argparse.Namespace) -> None:
    out = REPO / "tests/mini-game/logs/pybot-fast.jsonl"
    cmd = ["pnpm", "--silent", "sim:mini-game", "--", "--games", str(a.fast), "--skills", a.profile,
           "--profiles", str(Path(a.profiles) if a.profiles else HERE / "profiles.json"),
           "--out", str(out), "--seed", str(a.seed)]
    subprocess.run(cmd, cwd=REPO, check=True)
    games = [json.loads(line) for line in out.read_text().splitlines() if line.strip()]
    summary(games, f"{a.profile} (fast, TypeScript bot)")
    print(f"logs: {out.relative_to(REPO)}")


# --- Browser mode -------------------------------------------------------------------------------

STATE_JS = """() => {
    const m = window.__mg; if (!m) return null
    const S = m.S, Z = S.zone, r = m.scene.tubeScreenRange()
    return { phase: S.phase, kick: S.kick, pos: S.pos, lives: S.lives, level: S.level, elapsed: S.elapsed,
        zone: { type: Z.type, center: Z.center, end: Z.end, stage: Z.stage, half: Z.half, held: Z.held,
                left: Z.left, first: Z.first ?? null, second: Z.second ?? null },
        y0: r[0], y1: r[1], w: innerWidth }
}"""


def server_up(url: str) -> bool:
    try:
        urllib.request.urlopen(url, timeout=2)
        return True
    except OSError:
        return False


def browser(a: argparse.Namespace, skill: dict) -> None:
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        sys.exit("Needs Playwright for Python: pip install playwright && playwright install chromium\n"
                 "(or --fast N, which needs no browser)")
    base = a.url.rstrip("/")
    server = None
    if not server_up(base):
        print(f"Starting the game ({base})...")
        server = subprocess.Popen(["pnpm", "start:mini-game"], cwd=REPO, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            if server_up(base):
                break
            time.sleep(0.5)
        else:
            sys.exit("The game did not start: run pnpm start:mini-game yourself.")

    rng = random.Random(a.seed)
    games: list[dict] = []
    args = ["--use-gl=angle", "--use-angle=swiftshader", "--disable-features=WebGPU"] if a.headless else []
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=a.headless, args=args, executable_path=a.chromium or None)
            size = {"width": 640, "height": 400} if a.headless else {"width": 1280, "height": 800}
            ctx = b.new_context(viewport=size,
                                record_video_dir=a.video or None, record_video_size={"width": 640, "height": 400})
            if not a.tutorial:  # the tutorial counts as seen, so a game starts at once
                ctx.add_init_script("localStorage.setItem('mini-game-tutorial-seen', '1')")
            page = ctx.new_page()

            def on_request(req):  # the game posts each finished game: same record as a real one
                if req.method == "POST" and req.url.endswith("/__game-log"):
                    g = json.loads(req.post_data)
                    games.append(g)
                    print(f"game {len(games)}: {describe(g)}")
            page.on("request", on_request)
            page.goto(f"{base}/?player=pybot-{a.profile}")
            page.wait_for_function("() => window.__mg", timeout=20000)
            page.mouse.move(size["width"] / 2, size["height"] / 2)

            player, down, last = Player(skill, rng), False, time.perf_counter()
            start, elapsed = last, 0.0
            while len(games) < a.games and time.perf_counter() - start < a.max_time:
                s = page.evaluate(STATE_JS)
                now = time.perf_counter()
                # The bot lives on the game's clock: when the browser draws slowly (software rendering,
                # headless), the game runs slower than real time (each frame's step is capped), and a
                # bot on the wall clock would be unfairly fast.
                dt = s["elapsed"] - elapsed if s["phase"] == "play" and s["elapsed"] >= elapsed else min(0.05, now - last)
                last, elapsed = now, s["elapsed"]
                pos, press = player.step(s, dt)
                page.mouse.move(s["w"] * 0.5, s["y0"] + pos * (s["y1"] - s["y0"]))
                if press and not down:
                    page.mouse.down()
                elif not press and down:
                    page.mouse.up()
                down = bool(press)
                if s["phase"] == "over" or s["lives"] <= 0:
                    player = Player(skill, rng)  # a new game starts by itself
                page.wait_for_timeout(max(0, 1000 / 60 - (time.perf_counter() - now) * 1000))
            page.wait_for_timeout(300)  # let the last log request go out
            ctx.close()
            b.close()
    finally:
        if server:
            server.terminate()
    summary(games, f"{a.profile} (browser)")
    if games:
        print("logs: tests/mini-game/logs/player-<date>.jsonl (player pybot-" + a.profile + ")")
    if a.video:
        print(f"videos: {a.video}")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--profile", default="human", help="skill profile: novice, average, expert, or one of profiles.json (default human)")
    ap.add_argument("--games", type=int, default=3, help="games to play in the browser (default 3)")
    ap.add_argument("--headless", action="store_true", help="no browser window")
    ap.add_argument("--tutorial", action="store_true", help="play the tutorial first, as on a first launch")
    ap.add_argument("--video", help="folder where each game is recorded (.webm)")
    ap.add_argument("--fast", type=int, metavar="N", help="play N games fast with the TypeScript bot, no browser")
    ap.add_argument("--max-time", type=float, default=900, help="stop after this many seconds (default 900)")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--profiles", help="profiles file (default tests/mini-game/profiles.json)")
    ap.add_argument("--url", default="http://localhost:5177")
    ap.add_argument("--chromium", help="path to a Chromium to use instead of Playwright's")
    a = ap.parse_args()
    profiles = load_profiles(a.profiles)
    if a.profile not in profiles:
        sys.exit(f"unknown profile {a.profile} ({', '.join(profiles)})")
    if a.fast:
        fast(a)
    else:
        browser(a, profiles[a.profile])


if __name__ == "__main__":
    main()
