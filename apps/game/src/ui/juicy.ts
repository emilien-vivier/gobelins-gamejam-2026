// Émilien's juicy visuals (2026-12-16): the score on his milk splash (top left), the "+N" that pops
// where points are scored and flies into the score, and the red blurred frame that shows the cow's
// stress. The splash and the frame are his SVGs (Figma exports); numbers are live text in his font
// (Modulator, public/fonts/).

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
    stressPulse: 14, // the frame's blur radius moves by this much ...
    stressPulseHz: 1.1, // ... this often (faster as stress grows)
}
