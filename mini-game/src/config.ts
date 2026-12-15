// Every gameplay tuning value lives here (rule C6). The debug GUI edits these objects live (C7).
// Positions are 0..1 along the teat (0 = top, 1 = tip); times are seconds.
export const CFG = {
    // Endless mode (Émilien, 2026-12-15): no rounds and no round timer, play as long as you can.
    endless: {
        lives: 3, // a missed or failed zone costs one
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
    agitation: {
        decay: 0.2,
        missAdd: 0.12,
        kickAdd: 0.3,
        cap: 0.9,
        tantrumAt: 1,
        tantrumReset: 0.3,
        tantrumMilkKept: 0.7,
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
    // Difficulty tiers (Émilien's sheet, 2026-12-15): the level each one starts at. Easy: click,
    // slide click, hold; Medium adds slide hold; Hard adds double click-hold; Milkmaid adds hold to hold.
    tiers: {
        mediumLevel: 2,
        hardLevel: 4,
        milkmaidLevel: 6,
    },
    // How often each variant comes once its tier is reached (0 = never). A newer variant's weight
    // grows with every level since it came in, so harder zones get more frequent.
    variants: {
        click: 3,
        slideClick: 1,
        hold: 1,
        slideHold: 1,
        clickHold: 1,
        holdHold: 1,
        growPerLevel: 0.25,
        growMax: 3,
    },
    // The rules of the linked zones (slide and double).
    zoneTypes: {
        linkMin: 0.3, // distance between the two ends of a slide or a double
        linkMax: 0.5,
        slideReward: 1.5, // milk, times the reward of a click zone
        doubleReward: 2,
        pressOn: 0.55, // pressure that counts as pressing ...
        pressOff: 0.3, // ... and as letting go
        slideEndTolerance: 1.5, // the release area, times the half height of a zone
        holdPointTime: 0.6, // seconds to stay pressed in a hold point; the zone's timer stops meanwhile
        holdPointDrain: 1.5, // how fast a hold point's progress goes back down when let go or out
    },
    kick: {
        gapBase: 2.7,
        gapRand: 1.2,
        gapLevelFactor: 0.04,
        firstGapMin: 1.2,
        firstGapExtra: 0.9,
        afterGapMin: 1.0,
        afterGapBase: 2.25,
        afterGapRand: 1.5,
        warnTime: 0.5,
        hitTime: 0.35, // the hoof lands: be released
        pressHit: 0.3,
        milkKept: 0.75,
        agitAdd: 0.3,
        agitCap: 0.9,
        pauseZoneTimer: 1, // the zone's timer stops while a hoof is announced or landing (Émilien, from tuning.md); 0 = it keeps running
    },
}

export type Cfg = typeof CFG
