/** The post-processing preset: one JSON file, `src/game.post.json`, read by the game. */
export interface PostPreset {
    version: 1
    /** Off: the renderer draws the scene straight to the canvas, as before post-processing existed. */
    enabled: boolean
    grade: {
        /** Brightness in stops (0 = unchanged, +1 = twice as bright). */
        exposure: number
        /** Contrast around mid grey (1 = unchanged). */
        contrast: number
        /** 0 = grey, 1 = unchanged, above 1 = more colourful. */
        saturation: number
        /** White balance, -1 cold (blue) to +1 warm (orange). */
        warmth: number
        /** White balance, -1 green to +1 magenta. */
        tint: number
        /** How much the shadows are lifted towards `liftColor` (0 = unchanged): soft, milky darks. */
        lift: number
        liftColor: string
    }
    bloom: {
        enabled: boolean
        strength: number
        /** 0 = tight glow, 1 = wide glow. */
        radius: number
        /** Brightness (0 to 1) a pixel needs before it glows. */
        threshold: number
    }
    vignette: {
        /** 0 = none, 1 = corners fully `color`. */
        amount: number
        /** Width of the fade towards the corners. */
        softness: number
        color: string
    }
}
