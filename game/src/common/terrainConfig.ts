// Tuning values for the terrain plane (dev rule C6: one home for tuning values).
// width/depth keep roughly the 128x83 aspect ratio of ressources/utils/terrain.jpg.
export const TERRAIN_CONFIG = {
    width: 16,
    depth: 10,
    // Terrain map legend: pixels of this colour are the grassy plain.
    plainColor: '#00ff00',
    // Max per-channel difference (0-255) still read as plain; absorbs JPEG noise.
    plainTolerance: 40,
    // Blur radius in map pixels, so the plain's edge curves instead of following the map's pixels.
    plainSoftness: 2,
}
