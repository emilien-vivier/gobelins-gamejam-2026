import type { GameEvent } from './logic'
import { nextVariation, renderMetal, SR } from './metalSound'

// Small synth sounds, as in the 2D prototype. The audio context starts on the first click.
export class Audio {
    private ac: AudioContext | null = null
    private osc: OscillatorNode | null = null
    private gain: GainNode | null = null
    streamVolume = 0.05
    /** Émilien's metal pipe sounds (debug panel "audio"): a click on each press, the slide while sliding. */
    metal = { volume: 0.8, mute: false, clickVariations: 6, slideSpeedFull: 1.5 }
    private clicks: AudioBuffer[] = []
    private lastClick = -1
    private slideSrc: AudioBufferSourceNode | null = null
    private slideGain: GainNode | null = null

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
            this.loadMetal()
        } catch {
            this.ac = null
        }
    }

    /** Renders the metal sounds once (first press, so the browser allows sound): click variations and the slide loop. */
    private loadMetal() {
        const ac = this.ac
        if (!ac) return
        const buffer = (data: Float32Array) => {
            const b = ac.createBuffer(1, data.length, SR)
            b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
            return b
        }
        this.clicks = Array.from({ length: Math.max(1, Math.round(this.metal.clickVariations)) }, (_, i) => buffer(renderMetal('click', 7 + i)))
        // The slide loop a moment later, so the first press is not held up by both renders.
        setTimeout(() => {
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = buffer(renderMetal('slide', 7))
            src.loop = true
            gain.gain.value = 0
            src.connect(gain).connect(ac.destination)
            src.start()
            this.slideSrc = src
            this.slideGain = gain
        }, 50)
    }

    /** A press: one of the click variations, never the same twice in a row. */
    click() {
        const ac = this.ac
        if (!ac || this.metal.mute || !this.clicks.length) return
        this.lastClick = nextVariation(this.clicks.length, this.lastClick, Math.random)
        const src = ac.createBufferSource(), g = ac.createGain()
        src.buffer = this.clicks[this.lastClick]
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
        if (!ac || !this.slideGain || !this.slideSrc) return
        const m = on && !this.metal.mute ? Math.min(1, Math.abs(speed) / this.metal.slideSpeedFull) : 0
        const t = ac.currentTime, tc = 0.03 // the artifact's controller inertia (30 ms)
        this.slideGain.gain.setTargetAtTime(m * this.metal.volume, t, tc)
        this.slideSrc.playbackRate.setTargetAtTime(0.8 + 0.2 * m, t, tc)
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
