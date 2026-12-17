# The game: milking

The game is the milking game (Émilien, 2026-12-16: it replaced the earlier terrain and tractor scene). It started as the 2D canvas prototype "Traite – proto mini-jeu anneau", remade in three.js as `mini-game/` (PR 29), then moved here. Logs, bot tests and some names (`tests/mini-game/`, the browser's saved settings) still say "mini-game".

```bash
pnpm start:game        # http://localhost:5173
pnpm start:storybook   # the same server, opened on /storybook (if it already runs, just open that page)
pnpm --filter @gob/game test
pnpm build:game        # production build in apps/game/dist (pnpm preview:game serves it)
pnpm sim:game          # bot games, no rendering (see tests/mini-game/README.md)
```

## How it plays

- **Ring position** = mouse height (the screen height of the teat is mapped onto 0..1). **Pressure** = held click or Space.
- A round target zone appears on the teat. Move the ring into it, then **press**, before it fills up. Pressing is only needed inside a zone, whatever the direction; arriving already pressed does not count. Each validated zone builds the combo (x0.25 per step, up to 6).
- **Slide length** (Émilien, 2026-12-16: longer and random): the two ends of a slide or a double are 0.45 to 0.75 of the teat apart, a fresh random length each time, then placed where it fits on the teat (`zoneTypes.linkMin`/`linkMax`, were 0.3 to 0.5; Claude's values, to confirm).
- Milk comes from validated zones (and from going down during a slide). A missed zone loses the combo and stresses the cow.
- Only the udder is played: there are no hoofs (removed, Émilien, 2026-12-15).
- **Endless** (Émilien, 2026-12-15): no rounds and no round timer, you milk as long as you can. There are no title, intro or end screens: the game starts when the page has loaded and starts again at once when it is lost.
- **The cow's stress** (Émilien, 2026-12-16) replaces the lives: you may miss as many zones as you like, but each missed zone (its time ran out) or failed one (let go on the way, or before a hold was full) adds 20 stress (`stress.perMiss`); past 60 (`stress.limit`, Émilien) the game is lost and logged. The cow calms down by 1.5 a second (`stress.decay`; Claude's values, to confirm). The stress shows as Émilien's red blurred frame along the window's edges (full screen, refitted on resize): as strong as the stress, its blur radius moving a little (`src/ui/StressFrame.ts`).
- **Screen** (Émilien, 2026-12-16): only the score, top left, in his font (Modulator, `public/fonts/`). The score sits on his milk splash. Each validated zone pops a red-orange "+N" beside it: it scales up fast, stays a moment, then flies into the score while scaling down, and disappears there; the score counts it and bounces (a spring, so several in a row keep it bouncing). The combo still multiplies the points but has no text on screen (Émilien, 2026-12-16). The earlier counters (time, lives, nervous cow bar, last game line) are gone. No action word by the zone ("PRESS", "PRESS AND HOLD"...: removed, Émilien 2026-12-16; the storybook keeps it). Still shown: a short reason when a zone fails, the tutorial step, PAUSE. The controller bar shows only with the debug panel (H). Looks in the GUI folder "juicy (looks)".
- **Modes, backgrounds and title cards** (Émilien, 2026-12-16): the game goes through four modes, each with his background (`public/backgrounds/`: easy cow spots, medium hearts, hard flames, "La laitière" magenta; white blurred rims cropped). When the difficulty reaches the next mode (levels 1.5, 3 and 4.5, about 0:30, 1:00, 1:30; `GAME_CONFIG.modes`, Claude's values to confirm), the next zone is a big hold in the middle of the teat (1.8 times a zone's size, 1.5 s to hold, 3 s to reach it; missing it costs no stress). Then his title card for the mode that starts ("Le traiteur", "La trayeuse", "La laitière ultime"; `public/titles/`, his SVGs unchanged): the back layer is drawn behind the udder, over the background (`src/objects/backdrop/DifficultyBackdrops.ts`), the front layer (outline) in front of everything (`src/ui/TitleCards.ts`); it pops in, stays, fades out, for 2.8 s, while the game waits (no timer, no stress decay), and the new mode's background comes down from the top over the old one (1.1 s, easing "outBack": fast, a small overshoot past the bottom, then it settles; Claude's pick, to confirm; also outBounce, inOutCubic, outExpo), the lights following it. Then play goes on. The tutorial stays on easy. Debug: "gameplay · modes", "title cards (looks)", and "background" → "difficulty backgrounds" (slide time and easing, on/off, "show" to force one).
- **Lights and reflections per background** (Émilien, 2026-12-16): each background has a mood (`src/objects/backdrop/moods.ts`): key light colour and strength, a rim light from behind in the background's accent colour, a bounce in its dominant colour, and the colours the plastic reflects (environment horizon, sky, ground). Taken from the images, then tuned by eye (Claude's values, to confirm). The mood blends with the backgrounds' crossfade: lights every frame, reflections in 6 steps (the environment map is costly to rebuild). Debug: "background" → "background moods", one folder per background; while on, it drives the "lights & environment" values.
- **Tutorial** (Émilien, 2026-12-15): before the first game in a browser, each of the six moves comes once, in order (click, hold, slide, hold then slide, click slide hold, hold slide hold), with its name at the top. No time limit or life: a failed try shakes, says "TRY AGAIN" and comes back; a done one says "WELL DONE" and the next comes. After the sixth, the first game starts. It is remembered in the browser; T replays it, and the debug folder "tutorial" turns it off on first launch, replays or skips it. It is never logged, and the bots never play it.
- **Pause (dev):** P, or "pause (P)" in the debug panel, freezes the game where it is (rules, timers, springs); the controller does nothing until it resumes, and the survival time does not run. The debug panel stays usable; a game whose values were changed meanwhile is left out of the analysis.
- **No tiers, no transition** (Émilien, 2026-12-16): the difficulty just keeps rising with the time survived, smoothly, one level's worth every 20 s (up to 20): less time to reach a zone (`zone.durPerLevel`) and smaller zones. The moves come in one after another, in the order of Émilien's difficulty sheet: click, slide click and hold from the start, then slide hold from 0:30, double click-hold from 1:00, hold to hold from 1:30 (`variants.unlockEvery`). Each new move fades in over 15 s (`variants.fadeIn`) to its weight (`GAME_CONFIG.variants`: click 3, the others 1), then grows 25% per 20 s, up to 3 times. Nothing is announced; the HUD shows only the time. GUI folders "gameplay · variants" and "gameplay · endless".
- The bucket (hidden on the pink background) fills over 30 milk, then stays full; it is looks only.
- The udder squashes and wobbles (damped springs) on every validated box, while milk flows, and when the cow is hurt. The player's hand follows the position and its fingers close when you squeeze.
- **The arcade controller** (Émilien's Arduino, `controller/`): on the Axis cabinet it comes through the cabinet's launcher (see "Arcade cabinet (Axis)"); on a computer it connects through Web Serial in Chrome or Edge ("Connect the controller" in the bar at the bottom, or debug folder "controller"). It speaks Émilien's line protocol (`type:ready…`, `type:alternative__key:sensor__pressure:…__position:…`, read in `src/game/serialProtocol.ts`); the laser's height in mm (60 to 130 by default, Émilien's values) becomes the ring position, the pressure (0 to 500 by default) the squeeze. Once allowed, it reconnects on its own on the next load and when plugged back in. The mouse and Space work until its first values arrive and again when it is unplugged. A squeeze past `zoneTypes.pressOn` plays the press sound, as a click does. Calibration and live values in the debug folder "controller", remembered in the browser; `?fakeController` (dev) plays the protocol without hardware. Prototype controllers sending plain lines of numbers still work (channels picked in the bar). See [`controller/README.md`](../../controller/README.md).

## Arcade cabinet (Axis)

The game runs on Gobelins' Axis arcade cabinet. Its documentation is the [axis-api README](https://github.com/gobelins-axis/axis-api#readme), also shown at [axis-hub.netlify.app/documentation](https://axis-hub.netlify.app/documentation). How the cabinet works, from that README and the launcher's code (`gobelins-axis/axis-launcher-electron`):

- A game is a **web page at a public URL**, entered on the Axis hub. The cabinet's launcher (Electron, on a Mac) opens it full screen; sound may play before any input there. So the cabinet needs a hosted build: `pnpm build:game`, then put `apps/game/dist/` on a static host: Émilien deploys it on Netlify, set up by `netlify.toml` at the root (`pnpm build:game`, publishes `apps/game/dist`).
- Every game embeds **axis-api** (`axis-api` in `package.json`, from GitHub over https at a pinned commit: a `github:` spec would be locked as an SSH clone, which fails on Netlify). The launcher looks for it on the page as it loads, then hands it its link to the cabinet. On a computer nothing is connected and the game plays as before.
- `src/utils/Cabinet.ts` is the game's side of it (made in `Experience`, before the page finishes loading):
  - **The ring controller.** The launcher opens every USB board plugged into the cabinet itself, pings it (`type:ping`, 115200 baud) and keeps the ones that answer `type:ready__controller:<name>`: our firmware already speaks this. The page cannot open the port then, so Web Serial is not used there; the board's lines come through axis-api (`Axis.getAlternativeController('paf_controller')`, name in `CONTROLLER_CONFIG.cabinetName`), are put back into text lines (`fieldsToLine` in `game/serialProtocol.ts`) and read as before. The calibration is the same (debug folder "controller").
  - **Seeing what the cabinet does:** add `#debug` to the game's URL on the hub (or press H with a keyboard): the controller bar at the bottom says whether the game runs on the cabinet, waits for `paf_controller`, sees a board with another name, or reads values (its last line, live). The launcher's console also gets `[cabinet]` lines.
  - **Home button.** axis-api shows its own "quit?" overlay (A: quit, X: back to the game). While it shows, the game holds still, as in the dev pause but without the PAUSE text. On a computer, Escape plays the Home button.
  - **Sleep.** The launcher puts the cabinet to sleep after a while without input; the game holds still until it wakes.
  - **No cursor** on the cabinet (class `cabinet` on the page).
- Not used (nothing in the game asks for them yet): the cabinet's own buttons and joysticks, its LEDs, the leaderboard and its virtual keyboard.

## Game logs and balance

Every finished game is logged (`src/game/GameLog.ts`): in dev to `tests/mini-game/logs/player-YYYY-MM-DD.jsonl`, in a build in the browser (GUI folder "game logs" downloads them). `pnpm analyze:game` turns the logs into a balance report, and `--sim` first plays bot games at three skill levels (`src/sim/`): see [`tests/mini-game/README.md`](../../tests/mini-game/README.md).

## Art direction

It keeps the art direction of the earlier game scene: the plastic look and look files (`@gob/plastic`), the studio lighting of the tractor's look, the post preset (`@gob/post`, off by default as in the game), the WebGPU renderer, the real `CH_Cow_A` (idle clip), `PR_Fence_A` and `EN_House_A` behind, a 35 degree raised camera, the meadow green as ground. "Nervous": short transitions, fast input smoothing, camera shake and field-of-view punch on hits.

## Code

Same structure and conventions as the earlier game: an `Experience` wires the shared utilities, builds a world once the assets are loaded, and runs it each frame; each object owns its values (`params`) and its debug GUI folder.

```
src/
  main.ts                 entry point: an Experience with the GameWorld
  Experience.ts           wires everything together, owns the scene and the loop; builds the world once the assets and the renderer are ready
  classes/
    World.ts              base class for worlds
    Piece.ts              a loaded .glb with its plastic look file
  worlds/
    MilkingWorld.ts       the milking scene shared by the game and the storybook: station, cow, farm or pink background, lighting
    GameWorld.ts          the game: rules each frame, sounds, HUD, title cards, logs, tutorial, dev pause
    StorybookWorld.ts     the zone storybook: one zone at a time (storybook.html)
  objects/
    milking/MilkingStation.ts  udder, milked teat, the player's arm, ring, milk jet and drops, bucket, zone icons placement
    udder/                UdderBounce (the jelly springs), MilkedTeat (reshapes the rigged udder's teat)
    hand/RiggedHand.ts    the first-person arm (two-bone IK, grip)
    cow/Cow.ts            CH_Cow_A close up, idle, its own udder hidden, trembles when stressed
    scenery/Scenery.ts    ground, fence row, farmhouse
    backdrop/             StudioBackdrop (pink gradient), DifficultyBackdrops (his backgrounds by mode), MoodLighting + moods.ts (lights per background)
    rewards/Rewards.ts    reward effects that grow with the combo and the time survived (GUI folder "rewards")
  game/
    logic.ts              the rules: pure, no DOM or three.js (tested in tests/logic.test.ts)
    serialProtocol.ts     the controller's line protocol and calibration mapping (tests/serialProtocol.test.ts)
    GameLog.ts            one game's log for the balance analysis
    rewards.ts            pure helpers of the rewards: intensity, rising notes, milestones, score roll-up (tests/rewards.test.ts)
  common/
    gameConfig.ts         GAME_CONFIG: every gameplay tuning value (rule C6)
    sources.ts            the .glb to preload, straight from models/production/
  audio/                  GameAudio (every sound), metalSound.ts (his pipes, latex), squirtSound.ts
  ui/                     DOM overlays: Hud, PointsFlyers (+N and score), StressFrame, TitleCards, ZoneIcons; juicy.ts (their looks)
  utils/
    Camera.ts             studio and farm framings, shake and field-of-view punch
    Renderer.ts           WebGPURenderer, no tone mapping; draws through PostFx (@gob/post)
    Ressources.ts         asset loader (meshopt-ready), emits 'ready'
    Input.ts              mouse, Space and the ring controller (mapping, calibration, GUI folder "controller")
    SerialLink.ts         Web Serial link: port, ping/ready handshake, auto reconnect, fake controller; on the cabinet, the launcher's relay
    Cabinet.ts            the Axis arcade cabinet through axis-api: controller relay, Home overlay and sleep hold the game, no cursor
    Sizes.ts, Time.ts     window size ('resize') and the loop ('tick')
    Helpers.ts            lil-gui debug panel, emits 'toggle'
    EventEmitter.ts       tiny event emitter
  storybook/main.ts       entry point of storybook.html: an Experience with the StorybookWorld
  sim/                    bot games without rendering (pnpm sim:game)
  tests/                  Vitest, pure logic only
  types/axis-api.d.ts     the few typings the game needs from axis-api (plain JavaScript)
```

- **Sounds** (`src/audio/GameAudio.ts`): his `public/sounds/moo.wav` on every missed or failed zone (random pitch ±1 semitone, a new one cuts the last; volume, mute, pitch in "audio"), a few 8-bit blips (game start, stress, lost; none on presses or validated zones, where the press sounds play), and Émilien's metal pipe sounds (`src/audio/metalSound.ts`, ported from his "Atelier tuyaux" artifact, rendered on the first press, no audio files): a metal click on every press (6 variations, never the same twice in a row) and the slide loop whenever the hand is pressed and moving, in any zone (Émilien), louder and slightly faster as the hand moves faster. A **latex** test set (Claude's interpretation, Émilien has no latex preset yet: a dull elastic snap on each press, a rubber squeak while sliding, same recipes as the pipes) can replace them live: "press & slide sounds" in the debug folder "audio", remembered in this browser. A third choice, **his WAVs**, plays Émilien's own recordings (`public/sounds/press.wav` on each press, its leading silence skipped; `public/sounds/hold.wav` while a hold point fills, faded out when the hold stops) and his `public/sounds/slide.wav` while sliding (its 0.4 to 5 s part looped, the end crossfaded into the start; louder and slightly faster with the hand's speed, as the synth slides). "his WAVs: slide sound" can switch this set's slide back to the latex or pipes synth. Every press, in every set, is pitched: "press pitch" shifts it (semitones, 0 by default) and "press pitch random ±" adds a random shift on each press (±2 semitones by default). In every set, a milk squirt plays ("squirt sound": his `public/sounds/squirt.wav`, or one of four synth variants of Claude's in `src/audio/squirtSound.ts`: short and dry, wet with bubbles, low and thick, two steps; "wet, bubbles" by default, Émilien's pick; remembered in this browser) each time milk starts coming out (the jet becomes visible: a validated zone, or milk drawn on a slide down); a new jet cuts the last squirt short (40 ms fade) rather than piling copies up, with a random pitch (±2 semitones by default; volume, mute and pitch in the same folder). Volume, mute and the speed for the full slide sound are in the same folder.
- **Rewards** (Émilien, 2026-12-17: the further you go, the more rewarded it should feel; `src/objects/rewards/Rewards.ts`, values in `REWARDS_CONFIG` in `common/gameConfig.ts`, all Claude's, to confirm): one intensity, 0 to 1, made of the combo (60%, full at 20 hits) and the time survived (40%, full at 2:00); it rises fast and falls slowly when the combo breaks. Every effect grows with it: the press and the squirt rise one note per combo hit (major pentatonic, 8 notes, back down when the combo breaks); each validated zone throws a burst of milk drops from the teat (4 to 28 drops, faster and bigger as it grows); holds, slides, doubles and the big hold also freeze the picture for a blink (hit-stop, 30 to 80 ms, the rules keep running) and shake the camera; the camera's zoom kick (×1 to ×1.8) and the udder's bounce (×1 to ×1.7) grow; the +N grows (×1 to ×1.6), the score bounces harder and counts up instead of jumping (0.3 s). Every 10 combo hits, a milestone: a cream flash, 45 drops, a 0.12 s freeze and the squirt an octave up; no text. The mode's big hold: the camera slowly closes in (5°) while it waits, then releases with a flash, 70 drops, a 0.18 s freeze and a shake. Looks and sounds only: rules and score untouched. Debug: folder "rewards" (on/off, the live intensity, every value).
- **Debug GUI** (rule C7, `experience.helpers.GUI`): shown in dev, `#debug` in a build, `H` toggles it (and the controller bar). Folders: camera, renderer, controller, post-processing, gameplay · (one per `GAME_CONFIG` group), audio, rewards, juicy and title card looks, game logs, pause, tutorial, scene test, background (pink gradient, difficulty backgrounds, moods), milking, udder, first-person hand, plastic grain, cow, scenery, lights & environment, plastic looks.

## Udder models

The GUI folder "udder" switches between `PR_Udder_B` (rigged, the default) and `PR_Udder_A` (the first one). With the rigged one, the cow's own modelled udder is hidden (its triangles are left out of the cow's index) and the separate big teat too: the player milks the udder's own front right teat (`teat_F_R`). `src/objects/udder/MilkedTeat.ts` reshapes that teat in its bind pose (longer, thinner, pinched under the ring), so its bone stays free for the bounce. The udder is placed so this teat hangs where the ring runs. Scale, turn (45° by default, so the milked teat faces the player), lift, teat width and ring size are in the same folder.

## Studio background

"pink studio background" (GUI folder "background", on by default) shows the milking pieces alone on the pink gradient of the Blender file: the cow, ground, shadow catcher, fence, house and bucket are hidden ("bucket on pink background", folder "milking", brings the bucket back). It has its own camera ("camera" → "studio camera"), close to the milked teat; "aim: udder / teat" slides it back towards the udder's centre. Without the bucket, nothing on screen shows how much milk is left to collect. The gradient (`src/objects/backdrop/StudioBackdrop.ts`) is drawn in screen space through `scene.backgroundNode`; its colours, centre and shape are in the "studio gradient" sub-folder. Off, the render is the farm scene as before.

## First-person hand

The player sees their own right arm: Émilien's rigged `CH_Hand_A`, placed by `src/objects/hand/RiggedHand.ts` as in `exploration/hand/main_autour_du_pis_fps.blend` (the arm comes from the bottom right, the hand holds the front teat). The hand slides along the teat with the controller's position, the elbow bends with two-bone IK, and the fingers hold the teat in the `CH_Hand_A@Milk` pose, then tighten with the pressure. The hand is resized to the teat's thickness where it is, so it touches it at every height as in Blender; "milked teat evenness" makes the teat less conical, so that size changes little. The arm fades a little towards the elbow and shoulder. Settings are in the GUI folder "first-person hand" (grip, size, turn, fade). The milking ring is hidden, since the hand now holds the teat itself; "show the milking ring" brings it back.

The udder (both models, and the first udder's separate teat) and the whole arm have a fine plastic grain (`PlasticGrain` from `@gob/plastic`, attached and ticked by `MilkingStation`): debug folder "plastic grain" (on/off, strength, scale, roughness noise).

The pink background's camera is close and wide like that file's, so the arm leaves the picture before its cut end. The udder is raised (`riggedUdder.lift`) so the whole hand fits under it.

## Zone storybook

http://localhost:5173/storybook (`storybook.html`, `src/worlds/StorybookWorld.ts`) shows one zone kind at a time, again and again, with the game's own rules, scene and controller, but no stress or rising difficulty. Keys 1 to 6 pick the zone variant, R resets. It says why a try passed or failed, shows live position and pressure, and its sliders change that zone's values; "Copy changed values" lists them, ready to put in `src/common/gameConfig.ts` (nothing is saved). The zone's time limit is on, as in the game: the dot grows until the time runs out, then the try fails and the zone comes back. Untick "time limit" to take your time. Dev only: it is not in the build.

## Target zones

Four kinds (Émilien's sketch, 2026-12-14); rules in `src/game/logic.ts`, values in the GUI folders "gameplay · zoneTypes" and "gameplay · hold":

| Zone | What to do | Looks like |
|---|---|---|
| Click | Bring the hand in, then press | a disc in a ring |
| Hold | Press inside it, then stay pressed there for 0.6 s (`holdPointTime`) | a rounded hexagon |
| Slide click | Press at the top point, stay pressed going down, let go at the end of the tail | a disc with a tail |
| Slide hold | Hold the top point until done, stay pressed going down, let go at the end of the tail | a hexagon with a tail |
| Double click-hold | Press at the top point, stay pressed going down, hold the bottom point until done | a disc joined to a small hexagon |
| Hold to hold | Hold the top point until done, stay pressed going down, hold the bottom point until done | two hexagons joined by a neck |

Variants (Émilien, 2026-12-15): the six variants are drawn by weight as they come in (see above); a double's second point is always a hold. A linked zone is played without letting go between its two points: letting go on the way, or before a hold is done, fails it. The zone's time limit is only to reach its first point (`durBase` + `durPerDistance` × distance from where the hand was): once a hold point is pressed the timer stops and only the hold counts, and once the first point is done the rest of the gesture (slide, second point) has no time limit, you slide at your own pace (Émilien, 2026-12-15). Letting go before the second point still fails the zone. The dot on the second point stays small, since it no longer times anything. The doubles that end on a click (click-click and hold-click: slide, then click again in the bottom disc) were removed (Émilien, 2026-12-15): a double always ends on a hold. The storybook has the six variants on keys 1 to 6.

A weight of 0 in `GAME_CONFIG.variants` removes a variant, handy to test one.

`src/ui/ZoneIcons.ts` draws each zone as a flat 2D icon (SVG over the canvas), from Émilien's icon sheet: pink `#FFB2C2` for the zone to do, lighter `#FFCCDD` for the next one, a see-through body (40%), a ring round it and a dot (80%) on the point to reach now. That dot (a hexagon for a hold) grows as its time runs out, until it fills its point (the time left to reach the first point); a hold's ring disappears evenly as it is held; a missed or failed zone shakes sideways as it fades out ("error shake" values in the GUI); a first point already done stays full; the ring gets thicker while the hand is in. Only the current zone shows ("show the next zone" brings the preview back). The ring's radius is the zone's height on screen, so it marks the limits that count. The rules still only use that height (`src/game/logic.ts`). Colours, opacities, ring widths and size are in "milking" → "zone icons".

## Assets

`CH_Hand_A` comes from `models/source/characters/CH_Hand_A.blend`, which Émilien retouches by hand: never rebuild it with `build_ch_hand_a.py`. Export it with `models/scripts/build_ch_hand_a_game.py`, which only reads it (and takes the milking pose from the FPS framing file) and also writes `CH_Hand_A_Game.blend`, the exported version, for looking only.

`CH_FarmerHand_A` and `CH_FarmerFingers_A` are no longer used by the mini-game.

`PR_Udder_B` comes from `models/source/props/PR_Udder_B.blend`, exported by `models/scripts/build_pr_udder_b_game.py`. The script also writes `PR_Udder_B_Game.blend`, the exported version (round milked teat) to look at in Blender: edit `PR_Udder_B.blend`, never that one.


The milking pieces come from `models/source/props/PR_Milking_A.blend`, rebuilt headless by `models/scripts/build_pr_milking_game.py` (see `models/README.md`): `PR_Udder_A`, `PR_Teat_A`, `PR_MilkRing_A`, `PR_MilkBucket_A`, `CH_FarmerHand_A`, `CH_FarmerFingers_A` in `models/production/`, with their look files in `packages/plastic/src/looks/`. They are not compressed or simplified (Émilien: simplest path). The teat has 30 height rings so it can be pinched under the ring every frame.

```bash
"/Applications/Blender 2.app/Contents/MacOS/Blender" -b --python models/scripts/build_pr_milking_game.py
```
