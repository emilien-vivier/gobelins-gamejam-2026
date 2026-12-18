// Every gameplay tuning value lives here (rule C6). The debug GUI edits these objects live (C7).
// Positions are 0..1 along the teat (0 = top, 1 = tip); times are seconds.
export const GAME_CONFIG = {
    // Modes (Émilien, 2026-12-16): the game goes through four modes, each with its background
    // (easy, medium, hard, "La laitière"). A mode ends with a big hold zone, then a title card
    // ("Le traiteur", "La trayeuse", "La laitière ultime"), then play goes on. Claude's values, to confirm.
    modes: {
        mediumAt: 1.5, // difficulty level where the next mode starts (one level per 20 s: about 0:30) ...
        hardAt: 3, // ... about 1:00
        milkmaidAt: 4.5, // ... about 1:30
        bigHalf: 1.8, // the big hold's zone, times a normal zone's size
        bigHoldTime: 1.5, // seconds to hold it (a normal hold: zoneTypes.holdPointTime)
        bigDuration: 3, // seconds to reach and press it
        bigReward: 2, // its milk, times a click zone's
        titleTime: 2.8, // seconds of title card; the game waits meanwhile (no timer, no stress)
    },
    // Endless mode (Émilien, 2026-12-15): no rounds and no round timer, play as long as you can.
    endless: {
        introTime: 0.6,
        levelTime: 20, // seconds survived per difficulty level
        levelMax: 20,
        pointsPerMilk: 10, // score = milk collected x this
        bucketMilk: 30, // milk that fills the bucket (looks and sound only)
    },
    input: {
        posRate: 45, // smoothing speeds (per second) of ring position and pressure
        pressRateSerial: 30,
        pressRateDown: 34,
        pressRateUp: 24,
        velRate: 20,
    },
    milk: {
        pressMin: 0.55, // during a slide: pressure needed to push milk ...
        velMin: 0.2, // ... and downward speed
        speedDiv: 1.8,
        speedMin: 0.3,
        speedMax: 1.2,
        comboStep: 0.25, // multiplier gained per combo step
        comboMax: 6,
        jetTime: 0.3, // a validated zone squirts milk for this long (looks only)
        jetFlow: 1,
        flowVisible: 0.15, // flow above which the jet and the drops show
    },
    // The cow's stress replaces the lives (Émilien, 2026-12-16): you may miss as many zones as you
    // like, but each miss or failure stresses the cow, and past `limit` the game is lost. It calms
    // down slowly on its own (Claude's choice, to confirm). Shown by the red blurred frame.
    stress: {
        perMiss: 20, // stress added by a missed or failed zone
        decay: 1.5, // stress lost per second
        limit: 60, // past this the game is lost (Émilien)
    },
    zone: {
        halfBase: 0.1, // half height of the target box
        halfPerLevel: 0.004,
        halfMin: 0.06,
        durBase: 1.0, // time before the box is gone
        durPerDistance: 0.8,
        durPerLevel: 0.02,
        durMin: 0.65,
        firstExtra: 0.6,
        centerMin: 0.1,
        centerMax: 0.9,
        minGap: 0.25, // next box is at least this far from the previous one
        okMilk: 0.5, // milk of any validated zone; its speed tier adds to it (see tiers)
    },
    // Speed tiers (Émilien, 2026-12-17): the faster a zone is validated, the more it pays. The speed
    // is the share of the zone's time limit still left when it is validated (1 = at once, 0 = at the
    // last moment); for a hold it is taken when the hold starts, for a slide or a double when its
    // first point is done (the timer stops there). Each tier adds its bonus to zone.okMilk, before
    // the combo and the move's reward multiply it. Shown by his badges "TIMIDE", "ÇA CHAUFFE",
    // "INFATIGABLE". Thresholds and bonuses: Claude's values, to confirm.
    tiers: {
        // Lowered twice from 0.65 / 0.35 (Émilien, 2026-12-17: "a bit easier to get an INFATIGABLE",
        // then "a bit easier again"); the average bot's hits INFATIGABLE: 2% at 0.65, 16% at 0.55,
        // 42% at 0.5, 72% at 0.45.
        chauffeAt: 0.25, // time left at least this: ÇA CHAUFFE ...
        infatigableAt: 0.5, // ... at least this: INFATIGABLE; below chauffeAt: TIMIDE
        timideBonus: 0, // milk added: a TIMIDE click scores 5 points with no combo ...
        chauffeBonus: 0.3, // ... ÇA CHAUFFE 8 ...
        infatigableBonus: 0.6, // ... INFATIGABLE 11
        // INFATIGABLE streak (Émilien, 2026-12-17): from the streakFrom-th INFATIGABLE in a row, a
        // multiplier shows by the badge and multiplies the zone's points: x1.3, then +0.1 every 2
        // more, up to x10. Anything else (ÇA CHAUFFE, TIMIDE, a miss or a failure) ends the streak.
        streakFrom: 2, // Claude's reading: it shows on the 2nd INFATIGABLE in a row (to confirm)
        streakStart: 1.3, // Émilien
        streakStep: 0.1, // Émilien: added ...
        streakEvery: 2, // ... every this many more INFATIGABLE (Émilien)
        streakMax: 10, // Émilien
    },
    // How often each variant comes (0 = never). No tiers (Émilien, 2026-12-16): the moves come in
    // one after another as the game goes on, in the order of his difficulty sheet (click, slide
    // click and hold from the start, then slide hold, double click-hold, hold to hold). Each one
    // fades in over `fadeIn` seconds, then grows `growPerLevel` per `endless.levelTime`, up to `growMax` times.
    variants: {
        click: 3,
        slideClick: 1,
        hold: 1,
        slideHold: 1,
        clickHold: 1,
        holdHold: 1,
        unlockEvery: 30, // seconds survived between two new moves
        fadeIn: 15, // seconds a new move takes to reach its weight
        growPerLevel: 0.25,
        growMax: 3,
    },
    // The rules of the linked zones (slide and double).
    zoneTypes: {
        // Distance between the two ends of a slide or a double, random between these (teat lengths).
        // Longer since Émilien asked (2026-12-16), was 0.3-0.5; Claude's values, to confirm.
        linkMin: 0.45,
        linkMax: 0.75,
        slideReward: 1.5, // milk, times the reward of a click zone
        doubleReward: 2,
        pressOn: 0.55, // pressure that counts as pressing ...
        pressOff: 0.3, // ... and as letting go
        slideEndTolerance: 1.5, // the release area, times the half height of a zone
        holdPointTime: 0.6, // seconds to stay pressed in a hold point; the zone's timer stops meanwhile
        holdPointDrain: 1.5, // how fast a hold point's progress goes back down when let go or out
    },
}

export type Cfg = typeof GAME_CONFIG

// The arcade ring controller (controller/paf_controller, Émilien's Arduino UNO R4): a laser
// distance sensor reads the ring's height in the tube (mm), a pressure sensor how hard it is
// squeezed (0..1023). Calibration defaults from his tube (60..130 mm, Émilien 2026-12-17; about 500 squeezed); the
// debug panel ("controller") changes them live and this browser remembers them.
export const CONTROLLER_CONFIG = {
    baudRate: 115200, // must match the firmware's BAUD_RATE
    cabinetName: 'paf_controller', // on the Axis cabinet: the name the board announces (firmware CONTROLLER_NAME)
    positionTop: 60, // mm read with the hand at the top of the teat (game position 0)
    positionBottom: 130, // mm read at the tip (game position 1)
    positionMaxValid: 2000, // above: the laser sees nothing (8190), the last position is kept
    pressureRest: 0, // raw pressure that counts as 0 (raise it if a resting ring reads a few points)
    pressureFull: 500, // raw pressure of a full squeeze (game pressure 1)
    reversed: false, // swap top and bottom
    pingInterval: 0.5, // seconds between "type:ping" until the controller answers "ready"
    pingTries: 6,
    fakePeriod: 1.6, // seconds of one up-and-down gesture of the fake controller
}
export type ControllerCfg = typeof CONTROLLER_CONFIG

// Rewards (Émilien, 2026-12-17: "the further you go, the more rewarded it should feel"). One value,
// the intensity (0 calm to 1 on fire), rises with the combo and the time survived; every reward
// effect grows with it, between its `…Min` (intensity 0) and its `…Max` (intensity 1). Looks and
// sounds only: nothing here changes the rules or the score. All Claude's values, to confirm.
// Debug panel folder "rewards", with an on/off switch.
export const REWARDS_CONFIG = {
    on: true,
    // The intensity: comboWeight x (combo / comboFull) + timeWeight x (time survived / timeFull), at most 1.
    comboFull: 20, // combo where the combo part is full
    timeFull: 120, // seconds survived where the time part is full (about the last mode, "La laitière")
    comboWeight: 0.6,
    timeWeight: 0.4,
    riseRate: 6, // how fast the shown intensity follows when it goes up (per second) ...
    fallRate: 1.2, // ... and down, after a broken combo: the warmth fades, it does not drop at once
    // Rising notes: each hit of a combo plays the press and the squirt one note higher (a major
    // pentatonic scale), back to the bottom when the combo breaks.
    pitchOn: true,
    pitchNotes: 8, // notes before it stays on the top one
    // Milk burst: extra drops thrown from the teat on each validated zone.
    burstMin: 4,
    burstMax: 28,
    burstSpeedMin: 1,
    burstSpeedMax: 1.8,
    burstSizeMin: 1, // size of the burst's drops, times a jet drop's
    burstSizeMax: 2,
    // Bigger moves (hold, slide, double, the mode's big hold) and perfects give more of everything.
    bigMoveBoost: 0.6, // a hold, slide or double: effects x (1 + this)
    perfectBoost: 0.3,
    // Hit-stop: the picture freezes for a blink on the bigger moves (the rules keep running, so timing is untouched).
    hitStopMin: 0.03, // s
    hitStopMax: 0.08,
    // Camera: the existing zoom kick grows, and bigger moves shake it.
    kickMin: 1, // times the camera's zoom kick
    kickMax: 1.8,
    shakeMin: 0, // camera shake on a bigger move (game shake units, as a miss is 1)
    shakeMax: 0.5,
    // Udder bounce on a hit, times its usual kick.
    bounceMin: 1,
    bounceMax: 1.7,
    // The +N and the score.
    flyerScaleMin: 1, // size of the flying +N
    flyerScaleMax: 1.6,
    scoreBounceMin: 1, // the score's bounce when a +N lands, times its usual one
    scoreBounceMax: 1.8,
    rollTime: 0.3, // s: the score counts up to its new value instead of jumping (0 = jumps)
    // Milestones: every `milestoneEvery` hits of a combo, a flash, a big burst, a longer freeze and an octave-up squirt. No text.
    milestoneEvery: 10,
    milestoneFlash: 0.45, // opacity of the cream flash
    milestoneBurst: 45,
    milestoneStop: 0.12, // s of freeze
    flashTime: 0.6, // s for a full-strength flash to fade (a 0.45 one fades in 0.27 s)
    // The mode's big hold: calm before, release after. While it waits, the camera slowly closes in; done, it releases with a flash.
    calmZoom: 5, // degrees of field of view taken off while the big hold waits
    calmRate: 0.6, // how fast it closes in: fully in 1 / this seconds
    releaseFlash: 0.6,
    releaseBurst: 70,
    releaseStop: 0.06,
    releaseShake: 1,
}

export type RewardsCfg = typeof REWARDS_CONFIG

// Render quality (performance audit, 2026-12-17): what each level keeps, from the costliest
// (high, the look as tuned) to the cheapest. The adaptive quality steps down one level when the
// frames are too slow, never back up during a session (no flicker between levels). Claude's values,
// to confirm on the cabinet and a weak PC. `?quality=high|medium|low` in the URL forces a level.
export const QUALITY_CONFIG = {
    levels: {
        high: { maxPixelRatio: 1.5, grain: true, clearcoat: true },
        medium: { maxPixelRatio: 1.25, grain: false, clearcoat: true },
        low: { maxPixelRatio: 1, grain: false, clearcoat: false },
    },
    adaptive: true,
    targetMs: 18, // average frame time above which it steps down (60 fps is 16.7 ms)
    windowS: 2, // seconds of frames averaged before deciding
    warmupS: 3, // seconds ignored at start (shaders compiling, textures uploading)
}

export type QualityLevel = keyof typeof QUALITY_CONFIG.levels
