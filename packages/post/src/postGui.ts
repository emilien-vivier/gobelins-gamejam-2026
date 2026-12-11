import type GUI from 'lil-gui'
import type PostFx from './PostFx'

/**
 * Sliders for every value of the preset (dev rule C7), shared by the game's debug panel and the
 * post tuner. `onChange` runs after each change, e.g. to mark the preset as unsaved.
 */
export function addPostGui(parent: GUI, post: PostFx, onChange: () => void = () => {}): GUI {
    const { preset } = post
    const changed = () => {
        post.apply()
        onChange()
    }
    const folder = parent.addFolder('post-processing')
    folder.add(preset, 'enabled').name('enabled (in game)').onChange(changed)

    const grade = folder.addFolder('colour grading')
    grade.add(preset.grade, 'exposure', -2, 2, 0.01).name('exposure (stops)').onChange(changed)
    grade.add(preset.grade, 'contrast', 0.5, 1.5, 0.01).onChange(changed)
    grade.add(preset.grade, 'saturation', 0, 2, 0.01).onChange(changed)
    grade.add(preset.grade, 'warmth', -1, 1, 0.01).name('warmth (cold / warm)').onChange(changed)
    grade.add(preset.grade, 'tint', -1, 1, 0.01).name('tint (green / magenta)').onChange(changed)
    grade.add(preset.grade, 'lift', 0, 0.5, 0.01).name('shadow lift').onChange(changed)
    grade.addColor(preset.grade, 'liftColor').name('shadow lift colour').onChange(changed)

    const glow = folder.addFolder('bloom')
    glow.add(preset.bloom, 'enabled').onChange(changed)
    glow.add(preset.bloom, 'strength', 0, 2, 0.01).onChange(changed)
    glow.add(preset.bloom, 'radius', 0, 1, 0.01).onChange(changed)
    glow.add(preset.bloom, 'threshold', 0, 1, 0.01).onChange(changed)

    const vignette = folder.addFolder('vignette')
    vignette.add(preset.vignette, 'amount', 0, 1, 0.01).onChange(changed)
    vignette.add(preset.vignette, 'softness', 0.05, 1, 0.01).onChange(changed)
    vignette.addColor(preset.vignette, 'color').onChange(changed)
    return folder
}
