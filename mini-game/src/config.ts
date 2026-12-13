// Every gameplay tuning value lives here (rule C6). The debug GUI edits these objects live (C7).
// Positions are 0..1 along the teat (0 = top, 1 = tip); times are seconds.
export const CFG = {
    round: {
        targetBase: 7, // milk needed in round 1
        targetPerLevel: 0.9,
        targetMax: 16,
        timeBase: 7, // seconds to fill the bucket in round 1
        timePerLevel: 0.25,
        timeMin: 5.5,
        introTime: 0.6,
        resultTime: 0.9,
        restMin: 1.6, // the ring must go back up and be released before the next round
        lives: 3,
        winPoints: 100,
        pointsPerSecondLeft: 20,
    },
    input: {
        posRate: 45, // smoothing speeds (per second) of ring position and pressure
        pressRateSerial: 30,
        pressRateDown: 34,
        pressRateUp: 24,
        velRate: 20,
    },
    milk: {
        pressMin: 0.55, // pressure needed to push milk
        velMin: 0.2, // downward speed needed to push milk
        speedDiv: 1.8,
        speedMin: 0.3,
        speedMax: 1.2,
        comboStep: 0.25, // multiplier gained per combo step
        comboMax: 6,
        flowVisible: 0.15, // flow above which the jet and the drops show
    },
    agitation: {
        upSqueezeVel: -0.35, // squeezing while going up makes the cow nervous
        upSqueezeRate: 0.9,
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
        durBase: 0.7, // time before the box is gone
        durPerDistance: 0.8,
        durPerLevel: 0.03,
        durMin: 0.65,
        firstExtra: 0.6,
        holdTime: 0.06, // time inside the box to validate it
        centerMin: 0.1,
        centerMax: 0.9,
        minGap: 0.25, // next box is at least this far from the previous one
        downProgMin: 0.2, // trajectory checks: where "dirty" is judged
        downProgMax: 0.9,
        downVelMin: 0.3,
        downPressMax: 0.4,
        upProgMin: 0.1,
        upVelMax: -0.2,
        upPressMin: 0.45,
        dirtyMilk: 0.3,
        okMilk: 0.5,
        perfectBonus: 0.4,
        perfectFrac: 0.5, // box still more than this full = perfect
    },
    kick: {
        gapBase: 1.8,
        gapRand: 1.2,
        gapLevelFactor: 0.04,
        firstGapMin: 1.2,
        firstGapExtra: 0.9,
        afterGapMin: 1.0,
        afterGapBase: 1.5,
        afterGapRand: 1.5,
        warnTime: 0.5,
        hitTime: 0.35, // the hoof lands: be released
        pressHit: 0.3,
        milkKept: 0.75,
        agitAdd: 0.3,
        agitCap: 0.9,
    },
}

export type Cfg = typeof CFG
