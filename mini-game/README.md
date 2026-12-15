# Milking mini-game (3D)

The 2D canvas prototype "Traite – proto mini-jeu anneau" remade in three.js. Standalone: it has its own Vite app and does not touch `apps/game`.

```bash
pnpm start:mini-game   # http://localhost:5177
pnpm start:storybook   # the same server, opened on /storybook (if it already runs, just open that page)
pnpm --filter @gob/mini-game test
pnpm --filter @gob/mini-game build
```

## How it plays

- **Ring position** = mouse height (the screen height of the teat is mapped onto 0..1). **Pressure** = held click or Space.
- A round target zone appears on the teat. Move the ring into it, then **press**, before it fills up. Pressing is only needed inside a zone, whatever the direction; arriving already pressed does not count. Each validated zone builds the combo (x0.25 per step, up to 6).
- Milk comes from validated zones (and from going down during a slide). A missed zone loses the combo and makes the cow nervous.
- A flashing "!" means a hoof is coming: be released when it lands, or lose 25% of the milk and the combo.
- Fill the bucket before the timer ends. Three lives; each won round is shorter and needs more milk.
- The udder squashes and wobbles (damped springs) on every validated box, while milk flows, and when the cow is hurt. The player's hand follows the position and its fingers close when you squeeze.
- A real controller connects through Web Serial (115200 baud, lines of numbers); the panel at the bottom left picks the channels and range. Same behaviour as the prototype.

## Art direction

It draws like the game (`apps/game`): the plastic look and look files (`@gob/plastic`), the studio lighting of the tractor's look, the post preset (`@gob/post`, off by default as in the game), the WebGPU renderer, the real `CH_Cow_A` (idle clip, its rear left leg kicks), `PR_Fence_A` and `EN_House_A` behind, a 35 degree raised camera, the meadow green as ground. "Nervous": short transitions, fast input smoothing, camera shake and field-of-view punch on hits.

## Code

- `src/config.ts`: every gameplay tuning value (rule C6).
- `src/logic.ts`: pure rules, no DOM or three.js; `src/logic.test.ts` covers them (Vitest).
- `src/input.ts`: mouse, keyboard and Web Serial. `src/audio.ts`: synth sounds. `src/hud.ts`: DOM overlay.
- `src/scene.ts`: loads the models, deforms the teat under the ring, moves the hand and the cow's leg, milk, jet and drops. `src/riggedHand.ts`: the player's arm. `src/udder.ts`: the bounce springs.
- Debug GUI (rule C7): shown in dev, `#debug` in a build, `H` toggles; one folder per group of values (gameplay, scene, camera, cow kick, udder bounce, lights, plastic looks, post-processing).

## Udder models

The GUI folder "udder bounce" switches between `PR_Udder_B` (rigged, the default) and `PR_Udder_A` (the first one). With the rigged one, the cow's own modelled udder is hidden (its triangles are left out of the cow's index) and the separate big teat too: the player milks the udder's own front right teat (`teat_F_R`). `src/milkedTeat.ts` reshapes that teat in its bind pose (longer, thinner, pinched under the ring), so its bone stays free for the bounce. The udder is placed so this teat hangs where the ring runs. Scale, turn (45° by default, so the milked teat faces the player), lift, teat width and ring size are in the same folder.

## Studio background

"pink studio background" (GUI folder "udder bounce", on by default) shows the milking pieces alone on the pink gradient of the Blender file: the cow, ground, shadow catcher, fence, house and bucket are hidden ("bucket on pink background" brings the bucket back). It has its own camera ("studio camera" sub-folder), close to the milked teat; "aim: udder / teat" slides it back towards the udder's centre. Without the bucket, nothing on screen shows how much milk is left to collect. The gradient (`src/studio.ts`) is drawn in screen space through `scene.backgroundNode`; its colours, centre and shape are in the "studio gradient" sub-folder. Off, the render is the farm scene as before.

## First-person hand

The player sees their own right arm: Émilien's rigged `CH_Hand_A`, placed by `src/riggedHand.ts` as in `exploration/hand/main_autour_du_pis_fps.blend` (the arm comes from the bottom right, the hand holds the front teat). The hand slides along the teat with the controller's position, the elbow bends with two-bone IK, and the fingers hold the teat in the `CH_Hand_A@Milk` pose, then tighten with the pressure. The hand is resized to the teat's thickness where it is, so it touches it at every height as in Blender; "milked teat evenness" makes the teat less conical, so that size changes little. The arm fades a little towards the elbow and shoulder. Settings are in the GUI folder "first-person hand" (grip, size, turn, fade). The milking ring is hidden, since the hand now holds the teat itself; "show the milking ring" brings it back.

The pink background's camera is close and wide like that file's, so the arm leaves the picture before its cut end. The udder is raised (`riggedUdder.lift`) so the whole hand fits under it.

## Zone storybook

http://localhost:5177/storybook (`storybook.html`, `src/storybook.ts`) shows one zone kind at a time, again and again, with the game's own rules, scene and controller, but no round timer, hoof or nervous cow. Keys 1 to 8 pick the zone variant, R resets. It says why a try passed or failed, shows live position and pressure, and its sliders change that zone's values; "Copy changed values" lists them, ready to put in `src/config.ts` (nothing is saved). The zone's time limit is on, as in the game: the dot grows until the time runs out, then the try fails and the zone comes back. Untick "time limit" to take your time. Dev only: it is not in the build.

## Slow motion (prototype, storybook only)

Press **S** in the storybook (or "Slow down" in the GUI folder "slow-mo (S)") for a "heightened senses" slow motion. The world (milk jet and drops, cow) and the zone timers (disappearing and holds) run at 25%, the udder's bounce at 70%, the hand at full speed: slow motion is a reward, more time to reach a zone (Émilien). The hand's smoothing keeps real time (`update`'s `inputDt`). It eases in fast (0.15 s) with a field-of-view punch and a 6° zoom, holds 2 s, and eases out over 0.9 s; "stays until S again" makes it a toggle, "on every validated zone" triggers it as a reward. While slow, the frame goes through its own effects (`src/slowmoFx.ts`): depth of field focused on the teat where the hand holds it, the rest greyed and darkened by its distance from that depth, a vignette centred on the teat; the milk drops stretch along their speed (motion blur on the milk only). Sound: everything through a low-pass, blips lower, a heartbeat, a low drop on entry. Every value and switch is in the GUI; "Copy slow-mo values" copies them. The curve itself is pure logic in `src/slowmo.ts` (tested). Off, the scene draws exactly as before; the game page does not use it.

## Target zones

Four kinds (Émilien's sketch, 2026-12-14); rules in `src/logic.ts`, values in the GUI folders "gameplay · zoneTypes" and "gameplay · hold":

| Zone | What to do | Looks like |
|---|---|---|
| Click | Bring the hand in, then press | a disc in a ring |
| Hold | Press inside it, then stay pressed there for 0.6 s (`holdPointTime`) | a rounded hexagon |
| Slide click | Press at the top point, stay pressed going down, let go at the end of the tail | a disc with a tail |
| Slide hold | Hold the top point until done, stay pressed going down, let go at the end of the tail | a hexagon with a tail |
| Double click-click | Press at the top point, stay pressed going down, then click again in the bottom point (let go inside it, press again) | two discs joined by a neck |
| Double click-hold | Press at the top point, stay pressed going down, hold the bottom point until done | a disc joined to a small hexagon |
| Double hold-click | Hold the top point until done, stay pressed going down, then click again in the bottom point (let go inside it, press again) | a hexagon joined to a small disc |
| Hold to hold | Hold the top point until done, stay pressed going down, hold the bottom point until done | two hexagons joined by a neck |
| Between rounds | Stay pressed for 1.2 s to go from a won round to the next one; no time limit | a rounded hexagon, like a hold |

Variants (Émilien, 2026-12-15): each point is a click or a hold (`holdPointChance`, 0.3, per point). A linked zone is played without letting go between its two points: letting go on the way, or before a hold is done, fails it (except for a hoof, which restarts it). Once a hold point is pressed, the zone's timer stops and only the hold counts. The storybook has all eight on keys 1 to 8. The hold between rounds looks and plays like a hold, without a time limit (its own values: "gameplay · hold").

Click, slide and double are drawn at random by weight (2, 1, 1); a weight of 0 removes a kind, handy to test one. No hoof is announced during a slide, and letting go for a hoof restarts the slide instead of failing it. After a lost round, the ring goes back up and released, as before.

`src/zoneIcons.ts` draws each zone as a flat 2D icon (SVG over the canvas), from Émilien's icon sheet: pink `#FFB2C2` for the zone to do, lighter `#FFCCDD` for the next one, a see-through body (40%), a ring round it and a dot (80%) on the point to reach now. That dot (a hexagon for a hold) grows as its time runs out, until it fills its point (the time left to reach the spot); a hold's ring disappears evenly as it is held; a missed or failed zone shakes sideways as it fades out ("error shake" values in the GUI); a first point already done stays full; the ring gets thicker while the hand is in. Only the current zone shows ("show the next zone" brings the preview back). The ring's radius is the zone's height on screen, so it marks the limits that count. The rules still only use that height (`src/logic.ts`). Colours, opacities, ring widths and size are in "mini-game scene · zone icons".

## Assets

`CH_Hand_A` comes from `models/source/characters/CH_Hand_A.blend`, which Émilien retouches by hand: never rebuild it with `build_ch_hand_a.py`. Export it with `models/scripts/build_ch_hand_a_game.py`, which only reads it (and takes the milking pose from the FPS framing file) and also writes `CH_Hand_A_Game.blend`, the exported version, for looking only.

`CH_FarmerHand_A` and `CH_FarmerFingers_A` are no longer used by the mini-game.

`PR_Udder_B` comes from `models/source/props/PR_Udder_B.blend`, exported by `models/scripts/build_pr_udder_b_game.py`. The script also writes `PR_Udder_B_Game.blend`, the exported version (round milked teat) to look at in Blender: edit `PR_Udder_B.blend`, never that one.


The milking pieces come from `models/source/props/PR_Milking_A.blend`, rebuilt headless by `models/scripts/build_pr_milking_game.py` (see `models/README.md`): `PR_Udder_A`, `PR_Teat_A`, `PR_MilkRing_A`, `PR_MilkBucket_A`, `CH_FarmerHand_A`, `CH_FarmerFingers_A` in `models/production/`, with their look files in `packages/plastic/src/looks/`. They are not compressed or simplified (Émilien: simplest path). The teat has 30 height rings so it can be pinched under the ring every frame.

```bash
"/Applications/Blender 2.app/Contents/MacOS/Blender" -b --python models/scripts/build_pr_milking_game.py
```
