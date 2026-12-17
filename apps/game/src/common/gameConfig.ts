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
        okMilk: 0.5,
        perfectBonus: 0.4,
        perfectFrac: 0.5, // box still more than this full = perfect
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
    releaseStop: 0.18,
    releaseShake: 1,
}

export type RewardsCfg = typeof REWARDS_CONFIG

// Bonuses (Émilien, 2026-12-17): two bonuses of 10 s each. "x10": every validated zone scores ten
// times its points and squirts a maximum of milk; the zone icons turn gold with light sparkles.
// "slow-mo": time slows down (port of the storybook prototype); the icons turn blue with the same
// sparkles. Behind the game, a slowly turning spiral with few arms, tinted by the bonus.
// How a bonus is earned, the order, the stacking and the slow-mo speeds are Claude's choices, to
// confirm. Debug panel folder "bonuses", with a button to start each one.
export const BONUS_CONFIG = {
    on: true,
    duration: 10, // s of real time (Émilien); the bonus waits during a title card and the dev pause
    // Earned: every `earnEvery` hits of a combo (a missed zone resets the combo), the next bonus in
    // turn (x10, then slow-mo, then x10...). Never two at once: a bonus earned while one runs is lost.
    earnEvery: 15, // 0 = never earned, only from the debug buttons
    order: 'alternate' as 'alternate' | 'random',
    fadeIn: 0.25, // s: icons, sparkles and spiral come in ...
    fadeOut: 0.8, // ... and go out at the end of the bonus
    // x10: the points of each validated zone, times this. It multiplies the combo's multiplier.
    multiplier: 10,
    milkBurst: 70, // drops thrown from the teat on each validated zone ("un max de lait")
    milkSpeed: 2.2, // times the jet's speed
    milkSize: 1.8, // times a jet drop's size
    milkJet: 0.9, // s of milk jet after each validated zone (a normal one: milk.jetTime)
    // Slow-mo, from the storybook prototype (Émilien 2026-12-15: zone timers and holds slow down,
    // the hand stays at full speed). Speeds: 1 = normal.
    slowRules: 0.25, // zone timers, holds, difficulty clock and stress calming
    slowWorld: 0.25, // milk, drops, cow
    slowUdder: 0.7, // the udder's bounce
    slowEnter: 0.15, // s (real time) to reach full slow-mo: lands like a hit ...
    slowExit: 0.9, // ... and to come back to normal speed, at the end of the 10 s
    slowZoom: 6, // degrees of field of view taken off at full slow-mo
    slowPunch: 1.2, // field-of-view punch on entry
    slowStreak: 0.12, // milk drops stretch along their speed (motion blur on the milk only)
    slowMuffle: 500, // Hz: every sound goes through a low-pass this low at full slow-mo (0 = off)
}

export type BonusCfg = typeof BONUS_CONFIG
