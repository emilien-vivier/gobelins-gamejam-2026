import { LATEX_SOUNDS, nextVariation, renderSound, SR } from './metalSound'

/**
 * The game's sounds: latex only (Émilien, 2026-12-17: "only the latex sounds"). A latex snap on
 * each press and the latex squeak while the hand slides, both rendered by the synth in
 * metalSound.ts on the first press (no audio files). Every other sound (metal pipes, his WAVs,
 * moo, squirt, 8-bit blips) was removed: it stays in the git history.
 */
export default class GameAudio {
    private ac: AudioContext | null = null
    /** Debug panel "audio". */
    latex = { volume: 0.8, mute: false, clickVariations: 6, slideSpeedFull: 1.5, pressPitch: 0, pressPitchRandom: 2 }
    private clicks: AudioBuffer[] = []
    private lastClick = -1
    private slideVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null

    init() {
        if (this.ac) return
        try {
            this.ac = new AudioContext()
            this.load()
        } catch {
            this.ac = null
        }
    }

    /** Renders the click variations and the slide loop once (first press, so the browser allows sound). */
    private load() {
        const ac = this.ac
        if (!ac) return
        const buffer = (data: Float32Array) => {
            const b = ac.createBuffer(1, data.length, SR)
            b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
            return b
        }
        this.clicks = Array.from({ length: Math.max(1, Math.round(this.latex.clickVariations)) }, (_, i) => buffer(renderSound(LATEX_SOUNDS.click, 7 + i)))
        // The slide loop a moment later, so the first press is not held up by both renders.
        setTimeout(() => {
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = buffer(renderSound(LATEX_SOUNDS.slide, 7))
            src.loop = true
            gain.gain.value = 0
            src.connect(gain).connect(ac.destination)
            src.start()
            this.slideVoice = { src, gain }
        }, 50)
    }

    /** A press: one of the click variations, never the same twice in a row; `extra`: semitones added (the rewards' rising notes). */
    click(extra = 0) {
        const ac = this.ac
        if (!ac || this.latex.mute || !this.clicks.length) return
        this.lastClick = nextVariation(this.clicks.length, this.lastClick, Math.random)
        const src = ac.createBufferSource(), g = ac.createGain()
        src.buffer = this.clicks[this.lastClick]
        // Pitch (Émilien, 2026-12-16): a set shift plus a random one on each press, in semitones,
        // so the same press never sounds quite the same.
        src.playbackRate.value = pressRate(this.latex.pressPitch + extra, this.latex.pressPitchRandom, Math.random)
        g.gain.value = this.latex.volume
        src.connect(g).connect(ac.destination)
        src.start()
    }

    /**
     * The slide sound while a slide is being played: louder and a bit faster as the hand moves
     * faster (`speed` in teat lengths per second), as the artifact's "Test manette" slider does.
     */
    slide(on: boolean, speed: number) {
        const ac = this.ac, slide = this.slideVoice
        if (!ac || !slide) return
        const m = on && !this.latex.mute ? Math.min(1, Math.abs(speed) / this.latex.slideSpeedFull) : 0
        const t = ac.currentTime, tc = 0.03 // the artifact's controller inertia (30 ms)
        slide.gain.gain.setTargetAtTime(m * this.latex.volume, t, tc)
        slide.src.playbackRate.setTargetAtTime(0.8 + 0.2 * m, t, tc)
    }
}

/** A press's playback rate: `pitch` semitones, plus a random shift within ±`random` semitones. */
export function pressRate(pitch: number, random: number, rng: () => number): number {
    return 2 ** ((pitch + (rng() * 2 - 1) * random) / 12)
}
