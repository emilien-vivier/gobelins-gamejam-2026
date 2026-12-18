// Émilien's juicy visuals (2026-12-16): the score beside his milk splash (top right), the "+N" that pops
// where points are scored and flies into the score, and the red blurred frame that shows the cow's
// stress. The splash and the frame are his SVGs (Figma exports); numbers are live text in his font
// (Modulator Var, public/fonts/ModulatorVar.woff2, 2026-12-17).

/** Tuning of the juicy effects (looks only), in the debug panel. */
export const JUICY = {
    popTime: 0.12, // s: the +N scales up fast where it was scored
    holdTime: 0.3, // s: it stays a moment
    flyTime: 0.45, // s: then flies into the score, scaling down, and disappears there
    sideOffset: 40, // px: to the side of the zone
    scale: 1, // size of the +N
    endScale: 0.25, // its size on arrival
    scoreBounce: 0.35, // the score grows by this much for each +N it takes in ...
    bounceStiffness: 260, // ... and springs back
    bounceDamping: 14,
    scoreRight: 32, // px: the score's top right corner from the screen's (Émilien, 2026-12-17: top right, 32, 32) ...
    scoreTop: 32,
    scoreSize: 0.7, // ... its size (1: his mock-up's, splash 111 px wide, digits 83 px tall; reduced, Émilien 2026-12-18) ...
    scoreWeight: 320, // ... the digits' weight (his font's axis, 25 to 500: 320 matches his mock-up's width)
    scoreGlow: 0.45, // the red glow round the score: its strength ...
    scoreGlowBlur: 22, // ... and its blur (px)
    stressPulse: 14, // the frame's blur radius moves by this much ...
    stressPulseHz: 1.1, // ... this often (faster as stress grows)
}

/**
 * His speed tier badges (Émilien, 2026-12-17): "TIMIDE", "ÇA CHAUFFE", "INFATIGABLE" on a cream milk
 * blob with milk drops around it. The badge pops in with a spring (overshoot, bouncy), stays a moment,
 * then shrinks away while its drops dive into the score, accelerating (ease-in); each drop carries a
 * share of the points, the score counts them as they land. The badge replaces the +N (Claude's
 * choice, to confirm; `showPoints` brings the +N back next to it). All Claude's values, to confirm.
 */
export const BADGES = {
    on: true, // off: the +N alone, as before the tiers
    showPoints: false, // also show the +N (looks only: the drops still carry the points)
    sideOffset: -220, // px: the badge's centre from the zone; negative = on the left (Émilien, 2026-12-17: left, then a bit more; was -150)
    size: 0.782, // size of every badge (Émilien: x0.85, then x0.92 of that: 0.85 x 0.92 of the first version) ...
    sizeTimide: 0.85, // ... times this for each tier: the faster, the bigger
    sizeChauffe: 1,
    sizeInfatigable: 1.15,
    popFreq: 17, // the pop-in spring: how fast it swings (rad/s) ...
    popDamp: 6.5, // ... and how fast it settles (higher = less bounce; 6.5 overshoots about 30%)
    // The lettering on his SVGs: weights from Émilien (Modulator Var's weight axis, 25 to 500) and the
    // word's width, as a share of the badge's.
    weightTimide: 250,
    weightChauffe: 300,
    weightInfatigable: 350,
    wordFit: 0.62,
    tilt: 5, // degrees: each badge keeps a random tilt between -this and +this (Émilien: ±5°, life in the spawns)
    wobble: 7, // degrees the badge swings on its pop, around its tilt
    holdTime: 0.35, // s the badge stays once popped, before its drops leave
    outTime: 0.2, // s the badge takes to shrink away
    dropsTimide: 2, // milk drops around each badge
    dropsChauffe: 3,
    dropsInfatigable: 5,
    dropFlyTime: 0.45, // s a drop takes to dive into the score (ease-in: slow, then faster and faster)
    dropStagger: 0.07, // s between two drops leaving
    dropEndScale: 0.35, // a drop's size when it reaches the score
    // The INFATIGABLE streak's multiplier: his purple badge. It pops beside the tier badge of the hit
    // that starts the streak and stays there while the streak lasts (Émilien).
    streakSize: 1, // times the badge size
    streakDelay: 0.08, // s after the tier badge: a one-two pop
    streakOffsetX: -0.55, // its centre from that tier badge's: times its width (negative: further left) ...
    streakOffsetY: -0.6, // ... and its height (up)
    streakX: 150, // px: where it appears if no tier badge was seen (badges off) ...
    streakY: 235,
    streakBump: 9, // how hard it bounces when the multiplier grows ...
    streakGrow: 1.05, // ... and it grows by this for each +0.1 (Émilien) ...
    streakGrowMax: 2, // ... up to this many times its size (Claude's cap, to confirm: reached at x2.8; x10 would be 70 times)
    streakTextX: 0.43, // the text's centre in his violet blob, share of its width (Émilien: a bit left) ...
    streakTextY: 0.52, // ... and of its height (Émilien: a bit lower than the centre, then a tiny bit back up)
}
