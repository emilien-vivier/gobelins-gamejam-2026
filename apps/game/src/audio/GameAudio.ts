import type { GameEvent } from '../game/logic'
import { renderSquirt, SQUIRT_KINDS, type SquirtKind } from './squirtSound'
import { nextVariation, renderSound, SOUND_SETS, SR, type SoundSet } from './metalSound'

/** 'wav': Émilien's own recordings (public/sounds/) for the press and the hold, with a synth slide. */
export type AudioSet = SoundSet | 'wav'
const SET_KEY = 'mini-game.soundSet'
const savedSet = (): AudioSet => {
    try {
        const v = localStorage.getItem(SET_KEY)
        return v && (v in SOUND_SETS || v === 'wav') ? (v as AudioSet) : 'pipes'
    } catch {
        return 'pipes'
    }
}
/** The milk jet sound: his squirt.wav, or one of Claude's synth variants. */
export type SquirtChoice = 'wav' | SquirtKind
const SQUIRT_KEY = 'mini-game.squirt'
const savedSquirt = (): SquirtChoice => {
    try {
        const v = localStorage.getItem(SQUIRT_KEY)
        return v && (v === 'wav' || (SQUIRT_KINDS as string[]).includes(v)) ? (v as SquirtChoice) : 'wet'
    } catch {
        return 'wet' // Émilien's pick (2026-12-16): wet, bubbles
    }
}
const WAV = { press: '/sounds/press.wav', hold: '/sounds/hold.wav', slide: '/sounds/slide.wav', squirt: '/sounds/squirt.wav', moo: '/sounds/moo.wav' }
// The part of his slide.wav that loops (s): after its swell, before it dies away; the end is
// crossfaded into the start so the loop has no click.
const SLIDE_LOOP = { start: 0.4, end: 5, crossfade: 0.3 }

// Small synth sounds, as in the 2D prototype. The audio context starts on the first click.
export default class GameAudio {
    private ac: AudioContext | null = null
    /** Every sound goes through this low-pass, wide open, so the slow-mo bonus can muffle them all. */
    private muffle: BiquadFilterNode | null = null
    private get dest(): AudioNode { return this.muffle ?? this.ac!.destination }
    /**
     * Press and slide sounds (debug panel "audio"): a click on each press, the slide while sliding.
     * `set` switches live between Émilien's metal pipes and the latex test set; kept in this browser.
     */
    metal = { set: savedSet(), volume: 0.8, mute: false, clickVariations: 6, slideSpeedFull: 1.5, wavSlide: 'wav' as AudioSet, holdFade: 0.08, pressPitch: 0, pressPitchRandom: 2 }
    private clicks: Partial<Record<AudioSet, { buf: AudioBuffer; offset: number }[]>> = {}
    private lastClick = -1
    private slides: Partial<Record<AudioSet, { src: AudioBufferSourceNode; gain: GainNode }>> = {}
    private holdBuf: AudioBuffer | null = null
    /** Émilien's moo.wav when a zone is missed or failed (every sound set). */
    mooFx = { volume: 0.8, mute: false, pitchRandom: 1 }
    private mooBuf: { buf: AudioBuffer; offset: number } | null = null
    private mooVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null
    /** Émilien's squirt.wav when milk comes out (every sound set). */
    squirtFx = { kind: savedSquirt(), volume: 0.8, mute: false, pitchRandom: 2 }
    private squirtBuf: { buf: AudioBuffer; offset: number } | null = null
    /** The synth variants (squirtSound.ts), a few noise variations each. */
    private squirtSynth: Partial<Record<SquirtKind, AudioBuffer[]>> = {}

    /** Picks the squirt (his WAV or a synth variant) and remembers it in this browser. */
    setSquirt(kind: SquirtChoice) {
        this.squirtFx.kind = kind
        try { localStorage.setItem(SQUIRT_KEY, kind) } catch { /* private mode: not remembered */ }
    }
    private squirtVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null
    private holdVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null

    /** Switches the sound set (pipes, latex or his WAVs) and remembers it in this browser. */
    setSet(set: AudioSet) {
        this.metal.set = set
        try { localStorage.setItem(SET_KEY, set) } catch { /* private mode: not remembered */ }
        for (const k in this.slides) this.slides[k as AudioSet]!.gain.gain.value = 0
        this.hold(false)
        this.loadSet(set)
    }

    /** Which slide plays: the set's own, or for his WAVs the one picked in the panel (his slide.wav by default). */
    private slideSet(): AudioSet {
        return this.metal.set === 'wav' ? this.metal.wavSlide : this.metal.set
    }

    /** His recordings, decoded once. The press starts at its first sound (its leading silence is skipped). */
    private async loadWav() {
        const ac = this.ac
        if (!ac || this.clicks.wav) return
        this.clicks.wav = []
        const get = async (url: string) => ac.decodeAudioData(await (await fetch(url)).arrayBuffer())
        try {
            const [press, hold, slide] = await Promise.all([get(WAV.press), get(WAV.hold), get(WAV.slide)])
            this.clicks.wav = [{ buf: press, offset: soundStart(press) }]
            this.holdBuf = hold
            // His slide, looped seamlessly, silent until a slide is played (as the synth slides).
            const channels = Array.from({ length: slide.numberOfChannels }, (_, c) => seamlessLoop(slide.getChannelData(c), slide.sampleRate, SLIDE_LOOP))
            const looped = ac.createBuffer(slide.numberOfChannels, channels[0].length, slide.sampleRate)
            channels.forEach((x, c) => looped.copyToChannel(x as Float32Array<ArrayBuffer>, c))
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = looped
            src.loop = true
            gain.gain.value = 0
            src.connect(gain).connect(this.dest)
            src.start()
            this.slides.wav = { src, gain }
        } catch (e) {
            console.warn('mini-game: could not load the WAV sounds', e)
        }
    }

    init() {
        if (this.ac) return
        try {
            this.ac = new AudioContext()
            this.muffle = this.ac.createBiquadFilter()
            this.muffle.type = 'lowpass'
            this.muffle.frequency.value = 20000
            this.muffle.connect(this.ac.destination)
            this.loadSet(this.metal.set)
            void this.loadSquirt()
            void this.loadMoo()
        } catch {
            this.ac = null
        }
    }

    /** Renders a set's sounds once, when first needed (first press, so the browser allows sound): click variations and the slide loop. */
    private loadSet(set: AudioSet) {
        if (set === 'wav') {
            void this.loadWav()
            if (this.metal.wavSlide === 'wav') return
            set = this.metal.wavSlide
        }
        const ac = this.ac
        if (!ac || this.clicks[set]) return
        const defs = SOUND_SETS[set]
        const buffer = (data: Float32Array) => {
            const b = ac.createBuffer(1, data.length, SR)
            b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
            return b
        }
        this.clicks[set] = Array.from({ length: Math.max(1, Math.round(this.metal.clickVariations)) }, (_, i) => ({ buf: buffer(renderSound(defs.click, 7 + i)), offset: 0 }))
        // The slide loop a moment later, so the first press is not held up by both renders.
        setTimeout(() => {
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = buffer(renderSound(defs.slide, 7))
            src.loop = true
            gain.gain.value = 0
            src.connect(gain).connect(this.dest)
            src.start()
            this.slides[set] = { src, gain }
        }, 50)
    }

    /** A press: one of the click variations, never the same twice in a row. */
    /** A press; `extra`: semitones added (the rewards' rising notes). */
    click(extra = 0) {
        const ac = this.ac
        const clicks = this.clicks[this.metal.set]
        if (!ac || this.metal.mute || !clicks?.length) return
        this.lastClick = nextVariation(clicks.length, this.lastClick, Math.random)
        const src = ac.createBufferSource(), g = ac.createGain()
        const c = clicks[this.lastClick]
        src.buffer = c.buf
        // Pitch (Émilien, 2026-12-16): a set shift plus a random one on each press, in semitones,
        // so the same press never sounds quite the same.
        src.playbackRate.value = pressRate(this.metal.pressPitch + extra, this.metal.pressPitchRandom, Math.random)
        g.gain.value = this.metal.volume
        src.connect(g).connect(this.dest)
        src.start(0, c.offset)
    }

    /**
     * The slide sound while a slide is being played: louder and a bit faster as the hand moves
     * faster (`speed` in teat lengths per second), as the artifact's "Test manette" slider does.
     */
    slide(on: boolean, speed: number) {
        const ac = this.ac
        const slide = this.slides[this.slideSet()]
        if (!ac || !slide) return
        const m = on && !this.metal.mute ? Math.min(1, Math.abs(speed) / this.metal.slideSpeedFull) : 0
        const t = ac.currentTime, tc = 0.03 // the artifact's controller inertia (30 ms)
        slide.gain.gain.setTargetAtTime(m * this.metal.volume, t, tc)
        slide.src.playbackRate.setTargetAtTime(0.8 + 0.2 * m, t, tc)
    }

    /**
     * His hold sound (WAV set only), while a hold point is being filled: it starts when the hold
     * starts counting and fades out when it stops (let go, out of the point, or the point is full).
     */
    hold(on: boolean) {
        const ac = this.ac
        if (!ac) return
        on = on && this.metal.set === 'wav' && !this.metal.mute && !!this.holdBuf
        if (on && !this.holdVoice) {
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = this.holdBuf
            gain.gain.value = this.metal.volume
            src.connect(gain).connect(this.dest)
            src.start()
            src.onended = () => { if (this.holdVoice?.src === src) this.holdVoice = null }
            this.holdVoice = { src, gain }
        } else if (!on && this.holdVoice) {
            const { src, gain } = this.holdVoice, t = ac.currentTime
            gain.gain.setTargetAtTime(0, t, this.metal.holdFade / 3)
            src.stop(t + this.metal.holdFade)
            this.holdVoice = null
        }
    }

    private async loadMoo() {
        const ac = this.ac
        if (!ac) return
        try {
            const buf = await ac.decodeAudioData(await (await fetch(WAV.moo)).arrayBuffer())
            this.mooBuf = { buf, offset: soundStart(buf) }
        } catch (e) {
            console.warn('mini-game: could not load moo.wav', e)
        }
    }

    /** A missed zone: his moo, leading silence skipped, a random pitch; a new one cuts the last short (no pile-up). */
    moo() {
        const ac = this.ac, m = this.mooBuf
        if (!ac || !m || this.mooFx.mute) return
        const t = ac.currentTime
        if (this.mooVoice) {
            this.mooVoice.gain.gain.setTargetAtTime(0, t, 0.013)
            this.mooVoice.src.stop(t + 0.04)
        }
        const src = ac.createBufferSource(), gain = ac.createGain()
        src.buffer = m.buf
        src.playbackRate.value = pressRate(0, this.mooFx.pitchRandom, Math.random)
        gain.gain.value = this.mooFx.volume
        src.connect(gain).connect(this.dest)
        src.start(0, m.offset)
        src.onended = () => { if (this.mooVoice?.src === src) this.mooVoice = null }
        this.mooVoice = { src, gain }
    }

    private async loadSquirt() {
        const ac = this.ac
        if (!ac) return
        for (const k of SQUIRT_KINDS) {
            this.squirtSynth[k] = [1, 2, 3, 4].map((seed) => {
                const data = renderSquirt(k, seed), b = ac.createBuffer(1, data.length, SR)
                b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
                return b
            })
        }
        try {
            const buf = await ac.decodeAudioData(await (await fetch(WAV.squirt)).arrayBuffer())
            this.squirtBuf = { buf, offset: soundStart(buf) }
        } catch (e) {
            console.warn('mini-game: could not load squirt.wav', e)
        }
    }

    /**
     * Milk starts coming out: his squirt, once per jet. A new jet cuts the previous squirt short
     * (40 ms fade) instead of piling copies up; a random pitch keeps jets from sounding the same.
     */
    squirt(extra = 0) {
        const ac = this.ac, kind = this.squirtFx.kind
        const synth = kind === 'wav' ? null : this.squirtSynth[kind]
        const s = synth ? { buf: synth[Math.floor(Math.random() * synth.length)], offset: 0 } : this.squirtBuf
        if (!ac || !s || this.squirtFx.mute) return
        const t = ac.currentTime
        if (this.squirtVoice) {
            this.squirtVoice.gain.gain.setTargetAtTime(0, t, 0.013)
            this.squirtVoice.src.stop(t + 0.04)
        }
        const src = ac.createBufferSource(), gain = ac.createGain()
        src.buffer = s.buf
        src.playbackRate.value = pressRate(extra, this.squirtFx.pitchRandom, Math.random)
        gain.gain.value = this.squirtFx.volume
        src.connect(gain).connect(this.dest)
        src.start(0, s.offset)
        src.onended = () => { if (this.squirtVoice?.src === src) this.squirtVoice = null }
        this.squirtVoice = { src, gain }
    }

    private blip(f: number, d: number, type: OscillatorType = 'square', vol = 0.08) {
        const ac = this.ac
        if (!ac) return
        const o = ac.createOscillator(), g = ac.createGain()
        o.type = type
        o.frequency.value = f
        g.gain.setValueAtTime(vol, ac.currentTime)
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d)
        o.connect(g).connect(this.dest)
        o.start()
        o.stop(ac.currentTime + d)
    }

    /**
     * The slow-mo bonus muffles every sound: `amount` 0 (open) to 1 (cut at `cutoff` Hz; 0 = never
     * muffled). Geometric, so the muffling sounds even all the way down. No new sound is added.
     */
    slowMo(amount: number, cutoff: number) {
        if (!this.ac || !this.muffle) return
        const to = cutoff > 0 ? 20000 * Math.pow(Math.min(20000, cutoff) / 20000, Math.min(1, Math.max(0, amount))) : 20000
        this.muffle.frequency.setTargetAtTime(to, this.ac.currentTime, 0.02)
    }

    // No milk jet hum any more (Émilien, 2026-12-16): its note rose as the bucket filled.

    play(e: GameEvent) {
        switch (e.type) {
            case 'start': this.blip(520, 0.12, 'square', 0.07); break
            // No 8-bit blip on a step or a validated zone (Émilien, 2026-12-16): the press and hold
            // sounds of the chosen set (pipes, latex, his WAVs) already play there.
            // His moo on every missed or failed zone (Émilien, 2026-12-16), in place of the old buzz.
            case 'zoneDirty':
            case 'zoneMiss': this.moo(); break
            case 'stressUp': this.blip(200, 0.25, 'sawtooth', 0.09); break
            case 'lose': this.blip(150, 0.4, 'sawtooth', 0.1); break
        }
    }
}

/** Where a recording's sound starts: the first sample above 1% of its peak (pure, for the leading silence). */
export function soundStart(b: { sampleRate: number; getChannelData(c: number): Float32Array }): number {
    const x = b.getChannelData(0)
    let peak = 0
    for (const v of x) peak = Math.max(peak, Math.abs(v))
    const i = x.findIndex((v) => Math.abs(v) > peak * 0.01)
    return Math.max(0, i) / b.sampleRate
}

/** A press's playback rate: `pitch` semitones, plus a random shift within ±`random` semitones. */
export function pressRate(pitch: number, random: number, rng: () => number): number {
    return 2 ** ((pitch + (rng() * 2 - 1) * random) / 12)
}

/**
 * A seamless loop from a recording: the part from `start` to `end` (s), its first `crossfade`
 * seconds mixed (equal power) with what follows `end`, so the loop's end runs into its start
 * with no click. Pure, for tests.
 */
export function seamlessLoop(x: Float32Array, rate: number, o: { start: number; end: number; crossfade: number }): Float32Array {
    const a = Math.round(o.start * rate), b = Math.min(Math.round(o.end * rate), x.length - Math.round(o.crossfade * rate))
    const xf = Math.round(o.crossfade * rate), y = x.slice(a, b)
    for (let i = 0; i < xf; i++) {
        const w = i / xf
        y[i] = x[a + i] * Math.sqrt(w) + x[b + i] * Math.sqrt(1 - w)
    }
    return y
}
