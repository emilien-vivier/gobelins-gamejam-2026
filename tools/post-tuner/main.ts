import GUI from 'lil-gui'
import Experience from '@gob/game/Experience'
import { addPostGui } from '@gob/post/postGui'
import { formatPreset, NEUTRAL_PRESET, withDefaults } from '@gob/post/preset'
import { savePreset } from '@gob/post/presetStore'
import presetFile from '@gob/post/game.post.json'
import type { PostPreset } from '@gob/post/types'

/*
 * Post tuner (dev only: `pnpm start:tools-post-tuner` from the repo root, port 5175).
 * It runs the game itself, so every slider acts on the real scene through the game's own PostFx
 * (@gob/post). "save to repo" writes packages/post/src/game.post.json, which the game imports.
 * The game's debug panel is hidden here (H shows it) so only the post sliders are in the way.
 */

const canvas = document.getElementById('view') as HTMLCanvasElement
const statusEl = document.getElementById('status') as HTMLDivElement
const splitEl = document.getElementById('split') as HTMLDivElement

const experience = new Experience(canvas)
experience.helpers.GUI.hide()
const post = experience.renderer.post
post.preview = true // show the post chain here even while the preset is off in game

let baseline = formatPreset(withDefaults(presetFile as never))
const view = { compare: 1 }

function setStatus(text: string, dirty = false) {
    statusEl.textContent = text
    statusEl.classList.toggle('dirty', dirty)
}
function refreshStatus() {
    const dirty = formatPreset(post.preset) !== baseline
    setStatus(dirty ? 'Unsaved changes' : `Saved · ${post.preset.enabled ? 'on' : 'off'} in game`, dirty)
}

/** Copies values into the live preset object, which the sliders are bound to. */
function load(values: PostPreset) {
    const { preset } = post
    preset.enabled = values.enabled
    Object.assign(preset.grade, values.grade)
    Object.assign(preset.bloom, values.bloom)
    Object.assign(preset.vignette, values.vignette)
    post.apply()
    gui.controllersRecursive().forEach((controller) => controller.updateDisplay())
    refreshStatus()
}

const gui = new GUI({ title: 'Post tuner' })
gui.add(view, 'compare', 0, 1, 0.01)
    .name('compare (raw ← → post)')
    .onChange((x: number) => {
        // Left of the line: post, right of it: raw (1 = post everywhere).
        post.split.value = x
        splitEl.style.display = x < 1 ? 'block' : 'none'
        splitEl.style.left = `${x * 100}%`
    })
addPostGui(gui, post, refreshStatus).open()
gui.add(
    {
        'save to repo': () =>
            savePreset(post.preset).then(
                (path) => {
                    baseline = formatPreset(post.preset)
                    setStatus(`Saved to ${path}`)
                },
                (error) => setStatus(`Save failed: ${error.message}`, true),
            ),
    },
    'save to repo',
)
gui.add({ 'revert to file': () => load(JSON.parse(baseline)) }, 'revert to file')
gui.add({ 'reset to neutral': () => load({ ...structuredClone(NEUTRAL_PRESET), enabled: post.preset.enabled }) }, 'reset to neutral')
gui.add({ 'copy JSON': () => navigator.clipboard.writeText(formatPreset(post.preset)).then(() => setStatus('JSON copied')) }, 'copy JSON')

refreshStatus()
