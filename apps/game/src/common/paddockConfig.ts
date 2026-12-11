// Tuning values for the fenced paddock (dev rule C6: one home for tuning values).
// Émilien (2026-12-11): the terrain map's blue zones are slots; one random slot gets a fence
// paddock filling it, another the tractor. Panels run end to end, no broken fence.
export const PADDOCK_CONFIG = {
    // Terrain map legend: pixels of this colour are the slots (grass grows on them too).
    zoneColor: '#00ffff',
    // Wide on purpose: the JPEG blends cyan into the green or red around each zone, and those
    // border pixels must get grass too, or they show as bright seams.
    zoneTolerance: 200,
    // Space kept between a zone's edge and its fences (m); 0 fills the whole zone.
    zoneMargin: 0,
    // PR_Fence_A/B measurements (m): width post to post, depth, and end post centre from the panel's end.
    panelWidth: 1.76,
    panelDepth: 0.18,
    postInset: 0.0775,
    // The tractor faces the camera, turned 20 to 45 degrees to a random side so it stands at a slant.
    tractorAngleMin: 0.35,
    tractorAngleMax: 0.8,
    // Distance the tractor centre keeps from its slot's edges (m): about half its diagonal, so any heading clears them.
    tractorMargin: 2.2,
    // EN_House_A's footprint (m, models/production/README.md), and the largest random turn of its door away from the camera (radians).
    houseWidth: 5.9,
    houseDepth: 5.24,
    houseAngleMax: 0.25,
    seed: 7,
    // A new random seed at every start, so the slots change each game; false keeps `seed` (to tune a layout).
    randomSeedOnStart: true,
}
