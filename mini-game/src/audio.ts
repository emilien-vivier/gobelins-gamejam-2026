import type { GameEvent } from './logic'
import { renderSquirt, SQUIRT_KINDS, type SquirtKind } from './squirtSound'
import { nextVariation, renderSound, SOUND_SETS, SR, type SoundSet } from './metalSound'
import { comboSemitones, FX_NAMES, FX_VARIANTS, heartInterval, isMilestone, LOOP_NAMES, LOOP_VARIANTS, renderFx, renderLoop, type FxName, type LoopName } from './gameSounds'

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
/** A variant picked in the debug panel, kept in this browser (the first one by default). */
const savedVariant = (key: string, variants: readonly string[]): string => {
    try {
        const v = localStorage.getItem('mini-game.' + key)
        return v && variants.includes(v) ? v : variants[0]
    } catch {
        return variants[0]
    }
}
const saveVariant = (key: string, v: string) => {
    try { localStorage.setItem('mini-game.' + key, v) } catch { /* private mode: not remembered */ }
}
/** Each one-shot's settings (debug panel "audio · <sound>"): variant, volume, mute, random pitch (± semitones). */
export interface FxSettings { variant: string; volume: number; mute: boolean; pitchRandom: number }
// Claude's starting volumes and random pitches, to tune by ear: the pop and the bell stay light, the
// heartbeat keeps its pitch (a heart does not change note), the ambience is barely there.
const FX_DEFAULTS: Record<FxName, { volume: number; pitchRandom: number }> = {
    pop: { volume: 0.5, pitchRandom: 0.3 },
    miss: { volume: 0.6, pitchRandom: 1.5 },
    heart: { volume: 0.7, pitchRandom: 0 },
    lose: { volume: 0.8, pitchRandom: 0.5 },
    start: { volume: 0.5, pitchRandom: 0 },
    milestone: { volume: 0.35, pitchRandom: 0 },
    clap: { volume: 0.4, pitchRandom: 2 },
}
const LOOP_DEFAULTS: Record<LoopName, number> = { stress: 0.5, ambience: 0.12 }

const WAV = { press: '/sounds/press.wav', hold: '/sounds/hold.wav', slide: '/sounds/slide.wav', squirt: '/sounds/squirt.wav' }
// The part of his slide.wav that loops (s): after its swell, before it dies away; the end is
// crossfaded into the start so the loop has no click.
const SLIDE_LOOP = { start: 0.4, end: 5, crossfade: 0.3 }

// Small synth sounds, as in the 2D prototype. The audio context starts on the first click.
export class Audio {
    private ac: AudioContext | null = null
    /**
     * Press and slide sounds (debug panel "audio"): a click on each press, the slide while sliding.
     * `set` switches live between Émilien's metal pipes and the latex test set; kept in this browser.
     */
    metal = { set: savedSet(), volume: 0.8, mute: false, clickVariations: 6, slideSpeedFull: 1.5, wavSlide: 'wav' as AudioSet, holdFade: 0.08, pressPitch: 0, pressPitchRandom: 2 }
    private clicks: Partial<Record<AudioSet, { buf: AudioBuffer; offset: number }[]>> = {}
    private lastClick = -1
    private slides: Partial<Record<AudioSet, { src: AudioBufferSourceNode; gain: GainNode }>> = {}
    private holdBuf: AudioBuffer | null = null
    /** The game's other one-shots (gameSounds.ts): score pop, miss, heartbeat, defeat, start, combo bell, slide clap. */
    fx = Object.fromEntries(FX_NAMES.map((n) => [n, { variant: savedVariant('fx.' + n, FX_VARIANTS[n]), mute: false, ...FX_DEFAULTS[n] }])) as Record<FxName, FxSettings>
    /** The stress loop (volume follows the stress) and the ambience (always on, very quiet). */
    loops = Object.fromEntries(LOOP_NAMES.map((n) => [n, { variant: savedVariant('loop.' + n, LOOP_VARIANTS[n]), volume: LOOP_DEFAULTS[n], mute: false }])) as Record<LoopName, { variant: string; volume: number; mute: boolean }>
    /** When they play (Émilien's asks, 2026-12-16; numbers are Claude's, to tune). */
    rules = {
        comboPitchSteps: 4, // the pop goes up one scale step per combo, at most this many (4 = a fifth)
        milestoneEvery: 5, // the combo bell rings every this many combos
        heartFrom: 40, // stress above which the heart beats (Émilien)
        heartSlow: 0.9, // s between beats just above that ...
        heartFast: 0.45, // ... and at the stress limit
        silenceAfterLose: 1.2, // s of silence after the defeat sound, before the start sound and the ambience come back
        stressPreview: false, // plays the stress loop and heart as at the limit, to hear them
    }
    private fxBufs = new Map<string, AudioBuffer[]>()
    private loopVoices: Partial<Record<LoopName, { src: AudioBufferSourceNode; gain: GainNode; variant: string }>> = {}
    private nextBeat = 0
    /** Until then (audio clock), only the press sounds play: the silence after a defeat. */
    private quietUntil = 0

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
            src.connect(gain).connect(ac.destination)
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
            this.loadSet(this.metal.set)
            void this.loadSquirt()
            // The loops a moment later, so the first press is not held up by their render.
            setTimeout(() => LOOP_NAMES.forEach((n) => this.ensureLoop(n)), 100)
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
        const c = clicks[this.lastClick]
        src.buffer = c.buf
        // Pitch (Émilien, 2026-12-16): a set shift plus a random one on each press, in semitones,
        // so the same press never sounds quite the same.
        src.playbackRate.value = pressRate(this.metal.pressPitch, this.metal.pressPitchRandom, Math.random)
        g.gain.value = this.metal.volume
        src.connect(g).connect(ac.destination)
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
            src.connect(gain).connect(ac.destination)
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
    squirt() {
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
        src.playbackRate.value = pressRate(0, this.squirtFx.pitchRandom, Math.random)
        gain.gain.value = this.squirtFx.volume
        src.connect(gain).connect(ac.destination)
        src.start(0, s.offset)
        src.onended = () => { if (this.squirtVoice?.src === src) this.squirtVoice = null }
        this.squirtVoice = { src, gain }
    }

    /** Picks a one-shot's variant, remembers it in this browser and plays it once to hear it. */
    setFx(name: FxName, variant: string) {
        this.fx[name].variant = variant
        saveVariant('fx.' + name, variant)
        this.playFx(name)
    }

    /** Picks a loop's variant and remembers it; the loop switches at once. */
    setLoop(name: LoopName, variant: string) {
        this.loops[name].variant = variant
        saveVariant('loop.' + name, variant)
        this.ensureLoop(name)
    }

    /** A one-shot's buffers: three noise variations, rendered the first time they are needed. */
    private fxBuffers(name: FxName, variant: string): AudioBuffer[] {
        const key = name + '/' + variant
        let bufs = this.fxBufs.get(key)
        if (!bufs && this.ac) {
            const ac = this.ac
            bufs = [1, 2, 3].map((seed) => {
                const data = renderFx(name, variant, seed), b = ac.createBuffer(1, data.length, SR)
                b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
                return b
            })
            this.fxBufs.set(key, bufs)
        }
        return bufs ?? []
    }

    /** Plays a one-shot `semitones` up (plus its random pitch), at `when` on the audio clock (0 = now). Returns its length (s). */
    playFx(name: FxName, semitones = 0, when = 0): number {
        const ac = this.ac, s = this.fx[name]
        if (!ac || s.mute) return 0
        const bufs = this.fxBuffers(name, s.variant)
        if (!bufs.length) return 0
        const src = ac.createBufferSource(), gain = ac.createGain()
        src.buffer = bufs[Math.floor(Math.random() * bufs.length)]
        src.playbackRate.value = pressRate(semitones, s.pitchRandom, Math.random)
        gain.gain.value = s.volume
        src.connect(gain).connect(ac.destination)
        src.start(when)
        return src.buffer.duration / src.playbackRate.value
    }

    /** Starts a loop silent (its volume is set every frame by `tick`), or switches it to the picked variant. */
    private ensureLoop(name: LoopName) {
        const ac = this.ac, variant = this.loops[name].variant, old = this.loopVoices[name]
        if (!ac || old?.variant === variant) return
        const data = renderLoop(name, variant, 1), b = ac.createBuffer(1, data.length, SR)
        b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
        const src = ac.createBufferSource(), gain = ac.createGain()
        src.buffer = b
        src.loop = true
        gain.gain.value = 0
        src.connect(gain).connect(ac.destination)
        src.start()
        if (old) {
            old.gain.gain.setTargetAtTime(0, ac.currentTime, 0.05)
            old.src.stop(ac.currentTime + 0.3)
        }
        this.loopVoices[name] = { src, gain, variant }
    }

    /** A +N lands in the score: a pop, a scale step higher for each combo, capped. */
    pop(combo: number) {
        this.playFx('pop', comboSemitones(combo, this.rules.comboPitchSteps))
    }

    /**
     * Every frame: the stress loop's volume follows the stress (0 to `limit`), the heart beats past
     * `rules.heartFrom`, faster as stress grows, and the ambience plays, except in the silence after
     * a defeat. `playing`: a game is on (not the tutorial or the pause).
     */
    tick(stress: number, limit: number, playing: boolean) {
        const ac = this.ac
        if (!ac) return
        const now = ac.currentTime, quiet = now < this.quietUntil, R = this.rules
        if (R.stressPreview) { stress = limit; playing = true }
        const level = playing && !quiet ? Math.max(0, Math.min(1, stress / limit)) : 0
        const set = (name: LoopName, v: number, tc: number) => {
            const voice = this.loopVoices[name], L = this.loops[name]
            voice?.gain.gain.setTargetAtTime(L.mute ? 0 : v * L.volume, now, tc)
        }
        set('stress', level, 0.15)
        set('ambience', quiet ? 0 : 1, quiet ? 0.03 : 0.4)
        const every = playing && !quiet ? heartInterval(stress, R.heartFrom, limit, R.heartSlow, R.heartFast) : Infinity
        if (!Number.isFinite(every)) this.nextBeat = 0
        else if (now >= this.nextBeat) {
            this.playFx('heart')
            this.nextBeat = now + every
        }
    }

    // No milk jet hum any more (Émilien, 2026-12-16): its note rose as the bucket filled. No 8-bit
    // blips any more either (start, miss, stress, defeat): replaced by the sounds of gameSounds.ts.
    play(e: GameEvent) {
        const now = this.ac?.currentTime ?? 0
        switch (e.type) {
            // After a defeat, the start sound waits for the end of the silence.
            case 'start': this.playFx('start', 0, Math.max(now, this.quietUntil)); break
            // The press and hold sounds of the chosen set already play on a step or a validated zone.
            case 'zoneHit':
                if (e.zoneType === 'slide') this.playFx('clap')
                if (isMilestone(e.combo, this.rules.milestoneEvery)) this.playFx('milestone')
                break
            case 'zoneDirty':
            case 'zoneMiss': this.playFx('miss'); break
            // A stress rise is heard through the stress loop and the heart (tick), not a sound of its own.
            case 'lose': {
                const d = this.playFx('lose')
                this.quietUntil = now + d + this.rules.silenceAfterLose
                break
            }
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
