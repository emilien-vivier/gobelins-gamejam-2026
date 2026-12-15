import GUI from 'lil-gui'
import { Audio } from './audio'
import { CFG } from './config'
import { Hud } from './hud'
import { Input } from './input'
import { bucketFill, createState, resetGame, update, type GameEvent } from './logic'
import Scene from './scene'

const canvas = document.getElementById('c') as HTMLCanvasElement
const scene = new Scene(canvas)
const audio = new Audio()
const hud = new Hud()
const S = createState()

const input = new Input(canvas, () => scene.tubeScreenRange(), () => {
    audio.init()
    if (S.phase === 'idle' || S.phase === 'over') for (const e of resetGame(S)) audio.play(e)
})

// Debug panel (rule C7): dev, or `#debug` in a production build. `H` toggles it.
const gui = new GUI({ title: 'mini-game debug' })
gui.domElement.style.display = import.meta.env.DEV || location.hash.includes('debug') ? '' : 'none'
addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'h') gui.domElement.style.display = gui.domElement.style.display === 'none' ? '' : 'none'
})
function bind(folder: GUI, obj: Record<string, number>) {
    for (const k of Object.keys(obj)) folder.add(obj, k, 0, Math.max(1, Math.abs(obj[k]) * 4), 0.001)
}
for (const [name, group] of Object.entries(CFG)) bind(gui.addFolder('gameplay · ' + name).close(), group as Record<string, number>)
audio.streamVolume = 0.05
gui.addFolder('audio').add(audio, 'streamVolume', 0, 0.2, 0.001)

addEventListener('resize', () => scene.resize())

let last = performance.now()
function frame(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000))
    last = now
    const events: GameEvent[] = update(S, input.sample(), dt)
    for (const e of events) audio.play(e)
    audio.stream(S.flow > CFG.milk.flowVisible, bucketFill(S.milk))
    scene.update(S, dt, events)
    hud.update(S, scene)
    requestAnimationFrame(frame)
}

if (import.meta.env.DEV) Object.assign(window, { __mg: { scene, S } })

void scene.init().then(() => {
    scene.addGui(gui)
    requestAnimationFrame(frame)
})
