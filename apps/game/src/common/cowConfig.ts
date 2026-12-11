// Tuning values for the cows in the paddock (dev rule C6: one home for tuning values).
// Émilien (2026-12-11): 3 cows in the paddock, alternating between idle and walking to a random point.
export const COW_CONFIG = {
    count: 3,
    // Walking speed (m/s), and the speed the walk clip's legs match at its normal rate.
    walkSpeed: 0.7,
    walkClipSpeed: 0.7,
    // Fastest turn while walking (rad/s).
    turnSpeed: 1.8,
    // Random idle time between two walks (s).
    idleMin: 2,
    idleMax: 7,
    // Distance at which a cow has reached its target (m).
    arriveDistance: 0.15,
    // Distance a new target keeps from the other cows and their targets, when it can (m).
    spacing: 2.2,
    // Distance a cow's centre keeps from the fences (m): about half its 2.4 m length.
    fenceMargin: 1.3,
    // Crossfade between idle and walk (s).
    fade: 0.35,
}
