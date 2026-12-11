// Tuning values for the terrain plane (dev rule C6: one home for tuning values).
// width/depth keep roughly the 128x83 aspect ratio of ressources/utils/terrain.jpg; 6x the first size (16x10) so the scene feels zoomed out.
export const TERRAIN_CONFIG = {
    width: 96,
    depth: 60,
    // Terrain map legend: pixels of this colour are the grassy plain.
    plainColor: '#00ff00',
    // Max per-channel difference (0-255) still read as plain; absorbs JPEG noise.
    plainTolerance: 40,
    // Pixels of this colour get the same grass with shorter blades (Émilien, 2026-12-11).
    shortGrassColor: '#ff0000',
    shortGrassTolerance: 40,
}
