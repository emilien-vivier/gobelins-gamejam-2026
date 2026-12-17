import type { GameEvent } from '../game/logic'
import { renderSquirt, SR } from './squirtSound'

/**
 * The game's sounds, exactly Émilien's set (2026-12-17, from his debug panel): his press.wav on each
 * press, his hold.wav while a hold point fills, his slide.wav while sliding, the "wet, bubbles"
 * squirt when milk comes out, his moo.wav on a missed zone. Nothing else: the metal pipes and latex
 * synth sets, the other squirts (his squirt.wav, Claude's dry, fat, two steps) and the 8-bit blips
 * were removed; they are in the git history.
 */
const WAV = { press: '/sounds/press.wav', hold: '/sounds/hold.wav', slide: '/sounds/slide.wav', moo: '/sounds/moo.wav' }
// The part of his slide.wav that loops (s): after its swell, before it dies away; the end is
// crossfaded into the start so the loop has no click.
const SLIDE_LOOP = { start: 0.4, end: 5, crossfade: 0.3 }

export default class GameAudio {
    private ac: AudioContext | null = null
    /** Press, hold and slide (debug panel "audio"). */
    press = { volume: 0.8, mute: false, slideSpeedFull: 1.5, holdFade: 0.08, pressPitch: 0, pressPitchRandom: 2 }
    private pressBuf: { buf: AudioBuffer; offset: number } | null = null
    private holdBuf: AudioBuffer | null = null
    private slideVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null
    private holdVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null
    /** His moo.wav when a zone is missed or failed. */
    mooFx = { volume: 0.8, mute: false, pitchRandom: 1 }
    private mooBuf: { buf: AudioBuffer; offset: number } | null = null
    private mooVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null
    /** The "wet, bubbles" squirt when milk comes out. */
    squirtFx = { volume: 0.8, mute: false, pitchRandom: 2 }
    private squirtBufs: AudioBuffer[] = []
    private squirtVoice: { src: AudioBufferSourceNode; gain: GainNode } | null = null

    init() {
        if (this.ac) return
        try {
            this.ac = new AudioContext()
            void this.loadWav()
            this.loadSquirt()
        } catch {
            this.ac = null
        }
    }

    /** His recordings, decoded once. The press and the moo start at their first sound (leading silence skipped). */
    private async loadWav() {
        const ac = this.ac
        if (!ac) return
        const get = async (url: string) => ac.decodeAudioData(await (await fetch(url)).arrayBuffer())
        try {
            const [press, hold, slide, moo] = await Promise.all([get(WAV.press), get(WAV.hold), get(WAV.slide), get(WAV.moo)])
            this.pressBuf = { buf: press, offset: soundStart(press) }
            this.holdBuf = hold
            this.mooBuf = { buf: moo, offset: soundStart(moo) }
            // His slide, looped seamlessly, silent until a slide is played.
            const channels = Array.from({ length: slide.numberOfChannels }, (_, c) => seamlessLoop(slide.getChannelData(c), slide.sampleRate, SLIDE_LOOP))
            const looped = ac.createBuffer(slide.numberOfChannels, channels[0].length, slide.sampleRate)
            channels.forEach((x, c) => looped.copyToChannel(x as Float32Array<ArrayBuffer>, c))
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = looped
            src.loop = true
            gain.gain.value = 0
            src.connect(gain).connect(ac.destination)
            src.start()
            this.slideVoice = { src, gain }
        } catch (e) {
            console.warn('game: could not load the WAV sounds', e)
        }
    }

    /** The squirt, four noise variations. */
    private loadSquirt() {
        const ac = this.ac
        if (!ac) return
        this.squirtBufs = [1, 2, 3, 4].map((seed) => {
            const data = renderSquirt(seed), b = ac.createBuffer(1, data.length, SR)
            b.copyToChannel(data as Float32Array<ArrayBuffer>, 0)
            return b
        })
    }

    /** A press: his press.wav; `extra`: semitones added (the rewards' rising notes). */
    click(extra = 0) {
        const ac = this.ac, p = this.pressBuf
        if (!ac || this.press.mute || !p) return
        const src = ac.createBufferSource(), g = ac.createGain()
        src.buffer = p.buf
        // Pitch (Émilien, 2026-12-16): a set shift plus a random one on each press, in semitones,
        // so the same press never sounds quite the same.
        src.playbackRate.value = pressRate(this.press.pressPitch + extra, this.press.pressPitchRandom, Math.random)
        g.gain.value = this.press.volume
        src.connect(g).connect(ac.destination)
        src.start(0, p.offset)
    }

    /**
     * His slide.wav while a slide is being played: louder and a bit faster as the hand moves
     * faster (`speed` in teat lengths per second).
     */
    slide(on: boolean, speed: number) {
        const ac = this.ac, slide = this.slideVoice
        if (!ac || !slide) return
        const m = on && !this.press.mute ? Math.min(1, Math.abs(speed) / this.press.slideSpeedFull) : 0
        const t = ac.currentTime, tc = 0.03 // 30 ms inertia
        slide.gain.gain.setTargetAtTime(m * this.press.volume, t, tc)
        slide.src.playbackRate.setTargetAtTime(0.8 + 0.2 * m, t, tc)
    }

    /**
     * His hold sound while a hold point is being filled: it starts when the hold starts counting
     * and fades out when it stops (let go, out of the point, or the point is full).
     */
    hold(on: boolean) {
        const ac = this.ac
        if (!ac) return
        on = on && !this.press.mute && !!this.holdBuf
        if (on && !this.holdVoice) {
            const src = ac.createBufferSource(), gain = ac.createGain()
            src.buffer = this.holdBuf
            gain.gain.value = this.press.volume
            src.connect(gain).connect(ac.destination)
            src.start()
            src.onended = () => { if (this.holdVoice?.src === src) this.holdVoice = null }
            this.holdVoice = { src, gain }
        } else if (!on && this.holdVoice) {
            const { src, gain } = this.holdVoice, t = ac.currentTime
            gain.gain.setTargetAtTime(0, t, this.press.holdFade / 3)
            src.stop(t + this.press.holdFade)
            this.holdVoice = null
        }
    }

    /** Plays a one-shot; a new one cuts the last short (40 ms fade) instead of piling copies up. */
    private oneShot(voice: 'mooVoice' | 'squirtVoice', buf: AudioBuffer, offset: number, rate: number, volume: number) {
        const ac = this.ac!
        const t = ac.currentTime, last = this[voice]
        if (last) {
            last.gain.gain.setTargetAtTime(0, t, 0.013)
            last.src.stop(t + 0.04)
        }
        const src = ac.createBufferSource(), gain = ac.createGain()
        src.buffer = buf
        src.playbackRate.value = rate
        gain.gain.value = volume
        src.connect(gain).connect(ac.destination)
        src.start(0, offset)
        src.onended = () => { if (this[voice]?.src === src) this[voice] = null }
        this[voice] = { src, gain }
    }

    /** A missed zone: his moo, with a random pitch. */
    moo() {
        const m = this.mooBuf
        if (!this.ac || !m || this.mooFx.mute) return
        this.oneShot('mooVoice', m.buf, m.offset, pressRate(0, this.mooFx.pitchRandom, Math.random), this.mooFx.volume)
    }

    /** Milk starts coming out: the squirt, once per jet, a random variation and pitch; `extra`: semitones added. */
    squirt(extra = 0) {
        const bufs = this.squirtBufs
        if (!this.ac || !bufs.length || this.squirtFx.mute) return
        const buf = bufs[Math.floor(Math.random() * bufs.length)]
        this.oneShot('squirtVoice', buf, 0, pressRate(extra, this.squirtFx.pitchRandom, Math.random), this.squirtFx.volume)
    }

    play(e: GameEvent) {
        // His moo on every missed or failed zone (Émilien, 2026-12-16); no other event sound.
        if (e.type === 'zoneDirty' || e.type === 'zoneMiss') this.moo()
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
