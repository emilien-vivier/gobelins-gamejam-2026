import * as THREE from 'three/webgpu'
import { float, luminance, mix, nodeObject, pass, screenUV, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js'
import type GUI from 'lil-gui'
import type { Audio } from './audio'
import type Scene from './scene'
import { layerSpeed, releaseTime, retriggerTime, slowMoAmount, type SlowMoTiming } from './slowmo'

/** Distance from the screen centre to a corner, in screen UV. */
const CORNER = Math.SQRT1_2

/**
 * Slow motion that reads as "heightened senses", not "everything is slow" (prototype, storybook only):
 * - layers at different speeds: the world (milk, cow) very slow, the udder a bit, the hand and the
 *   game rules at full speed (the rules can be slowed too, to make slow motion a reward);
 * - a fast ease in with a zoom and a field-of-view punch, a hold, a slow ease out;
 * - focus: the teat stays sharp and coloured, the rest blurs (depth of field), loses its colour and
 *   darkens at the edges (vignette centred on the teat);
 * - motion blur only on the milk drops (streaks along their speed);
 * - sound: the world muffled through a low-pass, blips lower, a heartbeat, a low drop on entry.
 *
 * Every value and on/off switch is in the GUI folder "slow-mo". Values are fields here, as in Scene.
 */
export default class SlowMo {
    timing: SlowMoTiming = { enter: 0.15, hold: 2, exit: 0.9 }
    /** Off: a key press slows for `timing.hold` seconds. On: it stays slow until the key is pressed again. */
    toggle = false
    /** Slow down on every validated zone, as a reward. */
    onValidate = false
    speeds = { world: 0.25, udder: 0.7, rules: 1 }
    zoom = { on: true, degrees: 6, punch: 1.2 }
    focus = { dof: true, bokeh: 2.5, focalLength: 0.35, desaturate: true, desaturation: 0.75, darken: 0.15 }
    vignette = { on: true, amount: 0.55, softness: 0.75, onTeat: true }
    blur = { on: true, streak: 0.12 }
    sound = { on: true, cutoff: 500, pitch: 0.7, bpm: 70, beatVolume: 0.5, dropVolume: 0.35 }

    /** 0 = off, 1 = full slow motion, eased. */
    amount = 0
    private t = Infinity // seconds since the trigger
    private hold = this.timing.hold // the running slow motion's hold (endless while toggled on)
    private held = false

    private pipeline: THREE.RenderPipeline
    private u = {
        amount: uniform(0),
        focus: uniform(1),
        focalLength: uniform(0.35),
        bokeh: uniform(0),
        desaturation: uniform(0),
        darken: uniform(0),
        vignette: uniform(0),
        softness: uniform(0.75),
        center: uniform(new THREE.Vector2(0.5, 0.5)),
    }

    private scene: Scene
    private audio: Audio

    constructor(scene: Scene, audio: Audio) {
        this.scene = scene
        this.audio = audio
        const u = this.u
        // Its own pipeline, used only while slow; the rest of the time the scene draws as before.
        this.pipeline = new THREE.RenderPipeline(scene.renderer)
        const scenePass = pass(scene.scene, scene.camera)
        const color = scenePass.getTextureNode('output')
        const viewZ = scenePass.getViewZNode()
        // 0 at the teat's depth, 1 at `focalLength` metres or more from it (the background is far: 1).
        const away = smoothstep(float(0), u.focalLength, viewZ.negate().sub(u.focus).abs())
        // The typings give dof() a bare Node; it is a vec4 colour.
        let c = (nodeObject(dof(color, viewZ, u.focus, u.focalLength, u.bokeh)) as unknown as THREE.Node<'vec4'>).rgb
        c = mix(c, vec3(luminance(c)), away.mul(u.desaturation))
        c = c.mul(float(1).sub(away.mul(u.darken)))
        // Vignette: an ellipse that follows the screen's shape, round the teat or the screen's centre.
        const distance = screenUV.sub(vec2(u.center)).length().div(CORNER)
        c = c.mul(float(1).sub(smoothstep(float(1).sub(u.softness), float(1), distance).mul(u.vignette)))
        this.pipeline.outputNode = vec4(c, 1)
        scene.renderHook = () => this.render()
    }

    get active() { return this.amount > 0 }

    /** The slow-motion key: starts it, keeps it going, or (toggle mode) ends it. */
    press() {
        this.audio.init()
        if (this.toggle && this.held) return this.release()
        this.start()
    }

    /** Starts (or restarts) a slow motion without popping. */
    start() {
        const fresh = this.amount < 0.5
        this.held = this.toggle
        this.hold = this.toggle ? Infinity : this.timing.hold
        this.t = retriggerTime(this.amount, this.timing)
        if (!fresh) return
        if (this.zoom.on) this.scene.kickPunch(this.zoom.punch)
        if (this.sound.on) this.audio.thump(220, 38, 0.55, this.sound.dropVolume)
    }

    release() {
        this.held = false
        this.hold = 0
        this.t = releaseTime(this.amount, this.timing)
    }

    /** Advances by real time and sets the scene's speeds and effects; returns the game rules' time step. */
    update(dt: number): number {
        this.t += dt
        const a = (this.amount = slowMoAmount(this.t, { ...this.timing, hold: this.hold }))
        if (a === 0 && !this.held) this.t = Infinity
        const s = this.scene, u = this.u
        s.speeds.world = layerSpeed(a, this.speeds.world)
        s.speeds.udder = layerSpeed(a, this.speeds.udder)
        s.slowFov = this.zoom.on ? this.zoom.degrees * a : 0
        s.dropStreak = this.blur.on ? this.blur.streak * a : 0
        this.audio.slowMo(this.sound.on ? a : 0, dt, this.sound)

        u.focus.value = s.camera.position.distanceTo(s.focusPoint())
        u.focalLength.value = this.focus.focalLength
        u.bokeh.value = this.focus.dof ? this.focus.bokeh * a : 0
        const f = this.focus.desaturate ? a : 0
        u.desaturation.value = this.focus.desaturation * f
        u.darken.value = this.focus.darken * f
        u.vignette.value = this.vignette.on ? this.vignette.amount * a : 0
        u.softness.value = this.vignette.softness
        const p = this.vignette.onTeat ? s.focusScreen() : { x: innerWidth / 2, y: innerHeight / 2 }
        u.center.value.set(p.x / innerWidth, p.y / innerHeight)
        return dt * layerSpeed(a, this.speeds.rules)
    }

    /** Draws the frame through the slow-motion effects while slow; false lets the scene draw it as usual. */
    private render(): boolean {
        if (!this.active) return false
        this.pipeline.render()
        return true
    }

    /** The values, ready to paste in a message. */
    values() {
        const { timing, toggle, onValidate, speeds, zoom, focus, vignette, blur, sound } = this
        return JSON.stringify({ timing, toggle, onValidate, speeds, zoom, focus, vignette, blur, sound }, null, 1)
    }

    addGui(gui: GUI, copy: () => void) {
        const f = gui.addFolder('slow-mo (S)')
        f.add(this, 'press').name('Slow down (S)')
        f.add(this, 'toggle').name('stays until S again')
        f.add(this, 'onValidate').name('on every validated zone')
        const t = f.addFolder('timing (s, real time)')
        t.add(this.timing, 'enter', 0.02, 1, 0.01).name('ease in')
        t.add(this.timing, 'hold', 0, 6, 0.05).name('hold')
        t.add(this.timing, 'exit', 0.05, 3, 0.05).name('ease out')
        const sp = f.addFolder('speeds (1 = normal)')
        sp.add(this.speeds, 'world', 0.02, 1, 0.01).name('world: milk, cow')
        sp.add(this.speeds, 'udder', 0.02, 1, 0.01).name('udder bounce')
        sp.add(this.speeds, 'rules', 0.1, 1, 0.01).name('game rules (and hand smoothing)')
        const z = f.addFolder('zoom')
        z.add(this.zoom, 'on')
        z.add(this.zoom, 'degrees', 0, 20, 0.1).name('field of view -°')
        z.add(this.zoom, 'punch', 0, 3, 0.05).name('punch on entry')
        const fo = f.addFolder('focus on the teat')
        fo.add(this.focus, 'dof').name('depth of field')
        fo.add(this.focus, 'bokeh', 0, 8, 0.05).name('blur size')
        fo.add(this.focus, 'focalLength', 0.02, 3, 0.01).name('sharp depth (m)')
        fo.add(this.focus, 'desaturate').name('grey out the rest')
        fo.add(this.focus, 'desaturation', 0, 1, 0.01).name('grey amount')
        fo.add(this.focus, 'darken', 0, 1, 0.01).name('darken the rest')
        const v = f.addFolder('vignette')
        v.add(this.vignette, 'on')
        v.add(this.vignette, 'amount', 0, 1, 0.01)
        v.add(this.vignette, 'softness', 0.05, 1, 0.01)
        v.add(this.vignette, 'onTeat').name('centred on the teat')
        const b = f.addFolder('motion blur (milk)')
        b.add(this.blur, 'on')
        b.add(this.blur, 'streak', 0, 0.5, 0.005).name('drop streak')
        const so = f.addFolder('sound')
        so.add(this.sound, 'on')
        so.add(this.sound, 'cutoff', 100, 5000, 10).name('muffle: low-pass (Hz)')
        so.add(this.sound, 'pitch', 0.3, 1, 0.01).name('blip pitch')
        so.add(this.sound, 'bpm', 0, 160, 1).name('heartbeat (bpm, 0 = off)')
        so.add(this.sound, 'beatVolume', 0, 1, 0.01).name('heartbeat volume')
        so.add(this.sound, 'dropVolume', 0, 1, 0.01).name('entry drop volume')
        f.add({ copy }, 'copy').name('Copy slow-mo values')
        for (const sub of [t, sp, z, fo, v, b, so]) sub.close()
    }
}
