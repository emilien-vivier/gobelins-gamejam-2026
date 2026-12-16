import type { GameEvent } from './logic'
import { nextVariation, renderSound, SOUND_SETS, SR, type SoundSet } from './metalSound'

const SET_KEY = 'mini-game.soundSet'
const savedSet = (): SoundSet => {
    try {
        const v = localStorage.getItem(SET_KEY)
        return v && v in SOUND_SETS ? (v as SoundSet) : 'pipes'
    } catch {
        return 'pipes'
    }
}

// Small synth sounds, as in the 2D prototype. The audio context starts on the first click.
export class Audio {
    private ac: AudioContext | null = null
    private osc: OscillatorNode | null = null
    private gain: GainNode | null = null
    streamVolume = 0.05
    /**
     * Press and slide sounds (debug panel "audio"): a click on each press, the slide while sliding.
     * `set` switches live between Émilien's metal pipes and the latex test set; kept in this browser.
     */
    metal = { set: savedSet(), volume: 0.8, mute: false, clickVariations: 6, slideSpeedFull: 1.5 }
    private clicks: Partial<Record<SoundSet, AudioBuffer[]>> = {}
    private lastClick = -1
    private slides: Partial<Record<SoundSet, { src: AudioBufferSourceNode; gain: GainNode }>> = {}

    /** Switches the sound set (pipes or latex) and remembers it in this browser. */
    setSet(set: SoundSet) {
        this.metal.set = set
        try { localStorage.setItem(SET_KEY, set) } catch { /* private mode: not remembered */ }
        for (const k in this.slides) this.slides[k as SoundSet]!.gain.gain.value = 0
        this.loadSet(set)
    }

    init() {
        if (this.ac) return
        try {
            this.ac = new AudioContext()
            this.osc = this.ac.createOscillator()
            this.gain = this.ac.createGain()
            this.osc.type = 'triangle'
            this.gain.gain.value = 0
            this.osc.connect(this.gain).connect(this.ac.destination)
            this.osc.start()
            this.loadSet(this.metal.set)
        } catch {
            this.ac = null
        }
    }

    /** Renders a set's sounds once, when first needed (first press, so the browser allows sound): click variations and the slide loop. */
    private loadSet(set: SoundSet) {
        const ac = this.ac
        if (!ac || this.clicks[set]) return
        const defs = SOUND_SETS[set]
        const buffer = (data: Float32Array) => {
            const b = ac.createBuffer(1, data.length, SR)
            b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
            return b
        }
        this.clicks[set] = Array.from({ length: Math.max(1, Math.round(this.metal.clickVariations)) }, (_, i) => buffer(renderSound(defs.click, 7 + i)))
        // The slide loop a moment later, so the first press is not held up by both renders.
        setTimeout(() => {
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = buffer(renderSound(defs.slide, 7))
            src.loop = true
            gain.gain.value = 0
            src.connect(gain).connect(ac.destination)
            src.start()
            this.slides[set] = { src, gain }
        }, 50)
    }

    /** A press: one of the click variations, never the same twice in a row. */
    click() {
        const ac = this.ac
        const clicks = this.clicks[this.metal.set]
        if (!ac || this.metal.mute || !clicks?.length) return
        this.lastClick = nextVariation(clicks.length, this.lastClick, Math.random)
        const src = ac.createBufferSource(), g = ac.createGain()
        src.buffer = clicks[this.lastClick]
        g.gain.value = this.metal.volume
        src.connect(g).connect(ac.destination)
        src.start()
    }

    /**
     * The slide sound while a slide is being played: louder and a bit faster as the hand moves
     * faster (`speed` in teat lengths per second), as the artifact's "Test manette" slider does.
     */
    slide(on: boolean, speed: number) {
        const ac = this.ac
        const slide = this.slides[this.metal.set]
        if (!ac || !slide) return
        const m = on && !this.metal.mute ? Math.min(1, Math.abs(speed) / this.metal.slideSpeedFull) : 0
        const t = ac.currentTime, tc = 0.03 // the artifact's controller inertia (30 ms)
        slide.gain.gain.setTargetAtTime(m * this.metal.volume, t, tc)
        slide.src.playbackRate.setTargetAtTime(0.8 + 0.2 * m, t, tc)
    }

    private blip(f: number, d: number, type: OscillatorType = 'square', vol = 0.08) {
        const ac = this.ac
        if (!ac) return
        const o = ac.createOscillator(), g = ac.createGain()
        o.type = type
        o.frequency.value = f
        g.gain.setValueAtTime(vol, ac.currentTime)
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d)
        o.connect(g).connect(ac.destination)
        o.start()
        o.stop(ac.currentTime + d)
    }

    /** The milk jet hums higher as the bucket fills. */
    stream(on: boolean, fill: number) {
        if (!this.gain || !this.osc) return
        this.gain.gain.value = on ? this.streamVolume : 0
        this.osc.frequency.value = 180 + fill * 520
    }

    play(e: GameEvent) {
        switch (e.type) {
            case 'start': this.blip(520, 0.12, 'square', 0.07); break
            case 'zoneStep': this.blip(320, 0.06, 'square', 0.05); break
            case 'zoneHit': this.blip(380 + e.combo * 70, 0.09, 'square', 0.07); break
            case 'zoneDirty':
            case 'zoneMiss': if (e.lostCombo) this.blip(140, 0.15, 'sawtooth'); break
            case 'stressUp': this.blip(200, 0.25, 'sawtooth', 0.09); break
            case 'lose': this.blip(150, 0.4, 'sawtooth', 0.1); break
        }
    }
}
