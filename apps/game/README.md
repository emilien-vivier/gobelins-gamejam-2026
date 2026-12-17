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
- **Thumb on the point** (Émilien, 2026-12-17): the click point (the milking ring, the zone icons, where the mouse or the controller aims) sits `pointLift` (0.1 design units, his value) above the hand's middle, so it meets the thumb at the top of the fist. The hand itself stays where it was.
- **Hidden ring tolerance** (Émilien, 2026-12-17): the milking ring's height (`ringHeight` 2.69, his value; the ring stays hidden) widens every zone and every slide end: a point counts when it is within the zone (`zone.halfBase`) plus the ring's half height (`State.grace`, 0 in the bot simulations). Switch: debug › udder › "ring height = tolerance (hidden)". Debug › first-person hand › "aim preview" draws the real tolerance (green inside, red outside) and the aimed point.
- Milk comes from validated zones (and from going down during a slide). A missed zone loses the combo and stresses the cow.
- Only the udder is played: there are no hoofs (removed, Émilien, 2026-12-15).
- **Title, menu and pause** (Émilien, 2026-12-17, his mock-ups; `src/ui/Menu.ts`, rules in `src/game/menu.ts`, looks in `MENU`, GUI folder "menu (looks)"): the page opens on his title "BRANLE-BAS DE COMBAT" (2.5 s, or A1 skips it), then the menu: START and LEADERBOARD on his badge clouds, the first selected. On the cabinet joystick 1 moves the selection and A1 validates (axis-api: `Axis.joystick1` "joystick:quickmove", `Axis` "keydown" a/1); on a computer the arrows and Enter stand in. START plays the tutorial before the first game in a browser, else a game. In game, A1 (or P) opens the pause screen: RESUME, or BACK TO MENU (the game left is not logged); P also resumes. The title fades in and out (Émilien: a plain fade); the selected button eases to a slightly bigger size with a soft cream halo, the other is a bit smaller and faded (Émilien asked for less cheap animations). The game holds still behind every screen. LEADERBOARD does nothing yet (what it shows is Émilien's call). Claude's choices, to confirm: the title's time (2.5 s, 0.6 s fades), selected x1.06 with a halo, other x0.94 at 65% opacity, eased over about 0.12 s, no wrap-around.
- **Endless** (Émilien, 2026-12-15): no rounds and no round timer, you milk as long as you can. It starts again at once when it is lost (no end screen).
- **The cow's stress** (Émilien, 2026-12-16) replaces the lives: you may miss as many zones as you like, but each missed zone (its time ran out) or failed one (let go on the way, or before a hold was full) adds 20 stress (`stress.perMiss`); past 60 (`stress.limit`, Émilien) the game is lost and logged. The cow calms down by 1.5 a second (`stress.decay`; Claude's values, to confirm). The stress shows as Émilien's red blurred frame along the window's edges (full screen, refitted on resize): as strong as the stress, its blur radius moving a little (`src/ui/StressFrame.ts`).
- **Screen** (Émilien, 2026-12-16): only the score, top right (Émilien, 2026-12-17; was top left), in his font (Modulator Var, `public/fonts/ModulatorVar.woff2`, Émilien 2026-12-17: a weight axis from 25 to 500, which also widens the letters). The score follows his mock-up (2026-12-17): his milk splash on the left, the digits on its right in cream, both in a soft red glow, 32 px from the top and right of the screen (`JUICY.scoreRight`, `scoreTop`, `scoreSize`, `scoreWeight` 320, `scoreGlow`, `scoreGlowBlur`, Claude's values matched to the mock-up). Each validated zone pops his speed tier badge beside it (see **Speed tiers** below), whose milk drops dive into the score; the score counts them and bounces (a spring, so several in a row keep it bouncing). The red-orange "+N" is only shown with the badges off, or next to them with "also show the +N" (folder "tier badges (looks)"). The combo still multiplies the points but has no text on screen (Émilien, 2026-12-16). The earlier counters (time, lives, nervous cow bar, last game line) are gone. No action word by the zone ("PRESS", "PRESS AND HOLD"...: removed, Émilien 2026-12-16; the storybook keeps it). No text when a zone is missed or failed ("MISSED", "HOLD UNTIL FULL", "LET GO AT THE END": removed, Émilien 2026-12-17). Still shown: the tutorial step and its TRY AGAIN / WELL DONE, FROZEN (debug). The debug panel and the controller bar are hidden at start, in dev too (Émilien, 2026-12-17): H shows them, as does `#debug` in the URL (the storybook still opens with the panel). The zone icons (where to click) are `#FFE0E0` (Émilien, 2026-12-17). Looks in the GUI folder "juicy (looks)".
- **Modes, backgrounds and title cards** (Émilien, 2026-12-16): the game goes through four modes, each with his background (`public/backgrounds/`: easy cow spots, medium hearts, hard flames, "La laitière" magenta; white blurred rims cropped). When the difficulty reaches the next mode (levels 1.5, 3 and 4.5, about 0:30, 1:00, 1:30; `GAME_CONFIG.modes`, Claude's values to confirm), the next zone is a big hold in the middle of the teat (1.8 times a zone's size, 1.5 s to hold, 3 s to reach it; missing it costs no stress). Then his title card for the mode that starts ("Le traiteur", "La trayeuse", "La laitière ultime"; `public/titles/`, his SVGs unchanged): the back layer is drawn behind the udder, over the background (`src/objects/backdrop/DifficultyBackdrops.ts`), the front layer (outline) in front of everything (`src/ui/TitleCards.ts`); it pops in, stays, fades out, for 2.8 s, while the game waits (no timer, no stress decay), and the new mode's background comes down from the top over the old one (1.1 s, easing "outBack": fast, a small overshoot past the bottom, then it settles; Claude's pick, to confirm; also outBounce, inOutCubic, outExpo), the lights following it. Then play goes on. The tutorial stays on easy. Debug: "gameplay · modes", "title cards (looks)", and "background" → "difficulty backgrounds" (slide time and easing, on/off, "show" to force one).
- **Lights and reflections per background** (Émilien, 2026-12-16): each background has a mood (`src/objects/backdrop/moods.ts`): key light colour and strength, a rim light from behind in the background's accent colour, a bounce in its dominant colour, and the colours the plastic reflects (environment horizon, sky, ground). Taken from the images, then tuned by eye (Claude's values, to confirm). The mood blends with the backgrounds' crossfade: lights every frame, reflections in 6 steps (the environment map is costly to rebuild). Debug: "background" → "background moods", one folder per background; while on, it drives the "lights & environment" values.
- **Tutorial** (Émilien, 2026-12-15): before the first game in a browser, each of the six moves comes once, in order (click, hold, slide, hold then slide, click slide hold, hold slide hold), with its name at the top. No time limit or life: a failed try shakes, says "TRY AGAIN" and comes back; a done one says "WELL DONE" and the next comes. After the sixth, the first game starts. It is remembered in the browser; T replays it, and the debug folder "tutorial" turns it off on first launch, replays or skips it. It is never logged, and the bots never play it.
- **Freeze (dev):** "freeze (debug)" in the debug panel (P until 2026-12-17; P now opens the pause screen, as A1) freezes the game where it is (rules, timers, springs); the controller does nothing until it resumes, and the survival time does not run. The debug panel stays usable; a game whose values were changed meanwhile is left out of the analysis.
- **No tiers, no transition** (Émilien, 2026-12-16): the difficulty just keeps rising with the time survived, smoothly, one level's worth every 20 s (up to 20): less time to reach a zone (`zone.durPerLevel`) and smaller zones. The moves come in one after another, in the order of Émilien's difficulty sheet: click, slide click and hold from the start, then slide hold from 0:30, double click-hold from 1:00, hold to hold from 1:30 (`variants.unlockEvery`). Each new move fades in over 15 s (`variants.fadeIn`) to its weight (`GAME_CONFIG.variants`: click 3, the others 1), then grows 25% per 20 s, up to 3 times. Nothing is announced; the HUD shows only the time. GUI folders "gameplay · variants" and "gameplay · endless".
- The bucket (hidden on the pink background) fills over 30 milk, then stays full; it is looks only.
- The udder squashes and wobbles (damped springs) on every validated box, while milk flows, and when the cow is hurt. The player's hand follows the position and its fingers close when you squeeze.
- **The arcade controller** (Émilien's Arduino, `controller/`): connects through Web Serial in Chrome or Edge ("Connect the controller" in the bar at the bottom, or debug folder "controller"). It speaks Émilien's line protocol (`type:ready…`, `type:alternative__key:sensor__pressure:…__position:…`, read in `src/game/serialProtocol.ts`); the laser's height in mm (30 to 110 by default) becomes the ring position, the pressure (0 to 500 by default) the squeeze. Once allowed, it reconnects on its own on the next load and when plugged back in. The mouse and Space work until its first values arrive and again when it is unplugged. A squeeze past `zoneTypes.pressOn` plays the press sound, as a click does. Calibration and live values in the debug folder "controller", remembered in the browser; `?fakeController` (dev) plays the protocol without hardware. Prototype controllers sending plain lines of numbers still work (channels picked in the bar). See [`controller/README.md`](../../controller/README.md).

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
    milking/MilkDrops.ts       the milk drops: CPU pool (one mesh each); MilkDropsGpu.ts: the same drops in GPU buffers, moved by a TSL compute shader, one instanced draw (default; GUI "milking > milk drops")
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
  audio/                  GameAudio (every sound), squirtSound.ts (the "wet, bubbles" squirt)
  ui/                     DOM overlays: Hud, PointsFlyers (badges, +N and score), TierBadge (speed tier badges), StreakBadge (the streak's multiplier), StressFrame, TitleCards, ZoneIcons; juicy.ts (their looks)
  utils/
    Camera.ts             studio and farm framings, shake and field-of-view punch
    Renderer.ts           WebGPURenderer, no tone mapping; draws through PostFx (@gob/post)
    Ressources.ts         asset loader (meshopt-ready), emits 'ready'
    Input.ts              mouse, Space and the ring controller (mapping, calibration, GUI folder "controller")
    SerialLink.ts         Web Serial link: port, ping/ready handshake, auto reconnect, fake controller
    Sizes.ts, Time.ts     window size ('resize') and the loop ('tick')
    Helpers.ts            lil-gui debug panel, emits 'toggle'
    EventEmitter.ts       tiny event emitter
  storybook/main.ts       entry point of storybook.html: an Experience with the StorybookWorld
  sim/                    bot games without rendering (pnpm sim:game)
  tests/                  Vitest, pure logic only
```

- **Sounds** (`src/audio/GameAudio.ts`): exactly Émilien's set (2026-12-17, from his debug panel), nothing else. His `public/sounds/press.wav` on each press (leading silence skipped; "press pitch" 0 and "press pitch random ±" 2 semitones, plus the rewards' rising notes), his `public/sounds/hold.wav` while a hold point fills (faded out in 0.08 s when the hold stops), his `public/sounds/slide.wav` whenever the hand is pressed and moving, in any zone (its 0.4 to 5 s part looped, the end crossfaded into the start; louder and slightly faster with the hand's speed, full at 1.5 teat lengths per second), the "wet, bubbles" synth squirt (`src/audio/squirtSound.ts`, 4 noise variations) each time milk starts coming out (random pitch ±2 semitones), and his `public/sounds/moo.wav` on every missed or failed zone (random pitch ±1 semitone). A new squirt or moo cuts the last one short (40 ms fade). Volumes 0.8. Removed (in the git history): the metal pipes and latex synth sets and the set switch, his `squirt.wav` and the other synth squirts, the 8-bit blips. Debug folder "audio": the values above, volumes and mutes.
- **Speed tiers** (Émilien, 2026-12-17; `speedTier`, `tierBonus`, `streakMultiplier` in `src/game/logic.ts`, values in `GAME_CONFIG.tiers`, Claude's unless said): the faster a zone is validated, the more it pays. The speed is the share of the zone's time limit still left when it is validated (for a hold, when the hold starts; for a slide or a double, when the first point is done, since the timer stops there). From 50% left: **INFATIGABLE** (+0.6 milk, a lone click 11 points; was 65%, then 55%, lowered twice at Émilien's request); from 25%: **ÇA CHAUFFE** (+0.3, 8 points); below: **TIMIDE** (+0, 5 points). This replaces the earlier continuous speed bonus (`zone.perfectBonus`, `perfectFrac`); "perfect" now means INFATIGABLE. The mode's big hold gets a tier too (it used to always get the full bonus). **INFATIGABLE streak** (Émilien: x1.3, +0.1 every 2 more, up to x10): from the 2nd INFATIGABLE in a row (Claude's reading), the zone's points are multiplied, and his "x 1.3" badge stays where it popped while the streak lasts; any other tier, a miss or a failure (even of the big hold, Claude's choice) ends the streak. It stacks with the combo multiplier. **Badges** (`src/ui/TierBadge.ts`, looks in `BADGES` in `src/ui/juicy.ts`, folder "tier badges (looks)"): his background SVGs, unchanged, one per tier (`public/rewards/TimideBG.svg`, `CachauffeBG.svg`, `InfatigableBG.svg`), with the word on top in a gradient (TIMIDE brown to gold, ÇA CHAUFFE red to orange, INFATIGABLE purple to pink), sized to fit the cloud, in his font with his weights 250 / 300 / 350. The streak's multiplier is his purple badge (`public/rewards/MultiplicateurBG.svg`, unchanged) with "x 1.3" in cream on top, at weight 250 (Claude's, to confirm: heavier, "1.3" crowds the blob) (`src/ui/StreakBadge.ts`); it pops like the tier badges (same spring and swing) up and to the left of the tier badge of the hit that starts the streak, and stays at that spot as long as the streak lasts (Émilien): it bounces and grows x1.05 each time the multiplier gains 0.1 (Émilien; capped at twice its size, Claude's cap: reached at x2.8), always drawn above the tier badges (Émilien), with its text a bit left of and below the blob's centre (Émilien; `streakTextX`, `streakTextY`); it shrinks away when the streak ends. Badges are at 0.782 of their first size (Émilien: x0.85, then x0.92) and pop 220 px to the left of the zone (Émilien). A badge pops in with a spring (about 30% overshoot and a swing), keeps a random tilt of ±5° (Émilien), the faster tiers bigger with more drops (2, 3, 5); after 0.35 s it shrinks away and its drops, which carry the points, dive into the score with an ease-in (cubic, 0.45 s each, 0.07 s apart). Not in the tutorial (it scores nothing).
- **Rewards** (Émilien, 2026-12-17: the further you go, the more rewarded it should feel; `src/objects/rewards/Rewards.ts`, values in `REWARDS_CONFIG` in `common/gameConfig.ts`, all Claude's, to confirm): one intensity, 0 to 1, made of the combo (60%, full at 20 hits) and the time survived (40%, full at 2:00); it rises fast and falls slowly when the combo breaks. Every effect grows with it: the press and the squirt rise one note per combo hit (major pentatonic, 8 notes, back down when the combo breaks); each validated zone throws a burst of milk drops from the teat (4 to 28 drops, faster and bigger as it grows); holds, slides, doubles and the big hold also freeze the picture for a blink (hit-stop, 30 to 80 ms, the rules keep running) and shake the camera; the camera's zoom kick (×1 to ×1.8) and the udder's bounce (×1 to ×1.7) grow; the +N grows (×1 to ×1.6), the score bounces harder and counts up instead of jumping (0.3 s). Every 10 combo hits, a milestone: a cream flash, 45 drops, a 0.12 s freeze and the squirt an octave up; no text. The mode's big hold: the camera slowly closes in (5°) while it waits, then releases with a flash, 70 drops, a 0.18 s freeze and a shake. Looks and sounds only: rules and score untouched. Debug: folder "rewards" (on/off, the live intensity, every value).
- **Render quality** (performance audit, 2026-12-17; `src/utils/Quality.ts`, values in `QUALITY_CONFIG` in `common/gameConfig.ts`, Claude's, to confirm): three levels. **High** is the look as tuned (pixel ratio capped at 1.5, plastic grain, clearcoat on the hand and the rigged udder); **medium** drops the grain, pixel ratio 1.25; **low** also drops the clearcoat, pixel ratio 1. The game starts on high and steps down a level when the frames average more than 18 ms over 2 s (after 3 s of warm-up, freezes over 250 ms skipped; `src/utils/FrameWatch.ts`, unit tested); it never steps back up during a session. `?quality=high|medium|low` forces a level (and turns the adaptive off). Debug folder "quality": adaptive on/off, threshold, level, and each switch by hand to compare. Two savings need no level, the render is the same: the difficulty backgrounds only read the images on screen (one, two during a slide, the title card only while it shows), and the GPU milk drops draw only the slots used since the drops last all fell (none with no milk).
- **No shadows** (Émilien, 2026-12-17: not needed): the renderer's shadow map is off, nothing casts or receives shadows, and the studio lighting's sun and shadow catcher are switched off in `MilkingWorld`.
- **Debug GUI** (rule C7, `experience.helpers.GUI`): shown in dev, `#debug` in a build, `H` toggles it (and the controller bar). Folders: camera, renderer, quality, controller, post-processing, gameplay · (one per `GAME_CONFIG` group), audio, rewards, juicy and title card looks, game logs, pause, tutorial, scene test, background (pink gradient, difficulty backgrounds, moods), milking, udder, first-person hand, plastic grain, cow, scenery, lights & environment, plastic looks.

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
