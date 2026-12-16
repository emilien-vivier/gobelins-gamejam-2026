import { BEATS_PER_BAR, beatAt, retime, timeOfBeat, type Tempo } from './clock'
import { arpNote, bassNote, BREAKDOWN, CHORDS, LEAD, midiHz, SECTIONS, type Section } from './song'

// The game's music (Claude, 2026-12-16): an original synthwave loop (song.ts), every sound made
// here with Web Audio oscillators and noise, nothing loaded. A look-ahead scheduler (the usual
// Web Audio pattern) books each sixteenth note a little ahead on the audio clock, so the beat
// stays exact whatever the frame rate. The game reads the beat from here (`heardBeat`) to put
// its zones on the grid, picks the section (its mode), the breakdown (title cards) and the stress filter.

/** Music settings (debug folder "music"). Claude's values, to judge by ear (Émilien). */
export const MUSIC = {
    on: true, // music playing
    volume: 0.5,
    bpm: 108,
    rhythm: true, // the game follows the beat: zones appear on the grid, time limits end on it, title cards end on a downbeat
    grid: 0.5, // the zones' grid, in beats (1 = beat, 0.5 = eighth)
    snapTime: true, // round each zone's time limit to whole grid steps, so it runs out on the grid
    quantize: 0.6, // squirt and moo wait for the next sixteenth when it is this close (0 = at once, 1 = always)
    harmonize: true, // random pitches of the press, squirt and moo snapped to the minor pentatonic
    latencyMs: 0, // added to the measured output latency: + if the zones come before the beat you hear
    stressFilter: 0.8, // how much the stress closes the low-pass filter (0 = never)
    stressFilterMin: 500, // the filter's cutoff (Hz) at full stress and full strength
    stressDetune: 18, // cents of pitch wobble at full stress
}

const LOOKAHEAD = 0.12 // seconds booked ahead
const TICK = 25 // ms between two scheduler runs

export class Music {
    private ac: BaseAudioContext
    private out: GainNode // volume
    private filter: BiquadFilterNode // stress low-pass
    private bus: GainNode // every instrument goes in here
    private delay: DelayNode
    private reverb: ConvolverNode
    private gated: ConvolverNode // the 80s gated reverb of the snare
    private noise: AudioBuffer
    tempo: Tempo
    private next = 0 // the next sixteenth to book (index from beat 0)
    private timer: ReturnType<typeof setInterval> | null = null
    private section = 0
    private cues: { beat: number; section: number }[] = []
    private breakdown: { from: number; to: number } | null = null
    private stress = 0
    private playing = false

    constructor(ac: BaseAudioContext, destination: AudioNode = ac.destination) {
        this.ac = ac
        this.tempo = { origin: ac.currentTime + 0.1, bpm: MUSIC.bpm }
        this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate)
        const n = this.noise.getChannelData(0)
        for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1

        this.out = ac.createGain()
        this.out.gain.value = MUSIC.volume
        this.filter = ac.createBiquadFilter()
        this.filter.type = 'lowpass'
        this.filter.frequency.value = 20000
        this.filter.Q.value = 0.9
        const comp = ac.createDynamicsCompressor()
        comp.threshold.value = -14
        comp.ratio.value = 4
        this.bus = ac.createGain()
        this.bus.gain.value = 0.7
        this.bus.connect(this.filter).connect(comp).connect(this.out).connect(destination)

        // Dotted-eighth echo for the arp and the lead; a long hall; the snare's gated reverb.
        this.delay = ac.createDelay(2)
        const fb = ac.createGain(), wet = ac.createGain()
        fb.gain.value = 0.35
        wet.gain.value = 0.35
        this.delay.connect(fb).connect(this.delay)
        this.delay.connect(wet).connect(this.bus)
        this.reverb = ac.createConvolver()
        this.reverb.buffer = this.impulse(2.2, 2.5, false)
        const rv = ac.createGain()
        rv.gain.value = 0.3
        this.reverb.connect(rv).connect(this.bus)
        this.gated = ac.createConvolver()
        this.gated.buffer = this.impulse(0.32, 0.4, true)
        const gv = ac.createGain()
        gv.gain.value = 0.55
        this.gated.connect(gv).connect(this.bus)
        this.setBpm(MUSIC.bpm)
    }

    /** A reverb impulse: decaying stereo noise; `gate` keeps it flat, then cuts it short (the 80s snare). */
    private impulse(seconds: number, decay: number, gate: boolean): AudioBuffer {
        const ac = this.ac, len = Math.round(seconds * ac.sampleRate), b = ac.createBuffer(2, len, ac.sampleRate)
        for (let c = 0; c < 2; c++) {
            const x = b.getChannelData(c)
            for (let i = 0; i < len; i++) {
                const f = i / len
                x[i] = (Math.random() * 2 - 1) * (gate ? (f < 0.85 ? 1 - 0.3 * f : (1 - f) / 0.15 * 0.7) : (1 - f) ** decay)
            }
        }
        return b
    }

    /** Starts the loop on the next bar of the audio clock. */
    start() {
        if (this.playing) return
        this.playing = true
        const t = this.ac.currentTime + 0.1
        this.tempo = { origin: t, bpm: MUSIC.bpm }
        this.next = 0
        this.out.gain.setValueAtTime(MUSIC.volume, t)
        if (this.ac instanceof AudioContext) this.timer = setInterval(() => this.schedule(this.ac.currentTime + LOOKAHEAD), TICK)
    }

    stop() {
        if (!this.playing) return
        this.playing = false
        if (this.timer) clearInterval(this.timer)
        this.timer = null
        this.out.gain.setTargetAtTime(0, this.ac.currentTime, 0.05)
    }

    get isPlaying() { return this.playing }

    setVolume(v: number) { this.out.gain.setTargetAtTime(this.playing ? v : 0, this.ac.currentTime, 0.03) }

    /** A new BPM, without a jump: the beat goes on from where it is. */
    setBpm(bpm: number) {
        const t = this.ac.currentTime
        this.tempo = retime(this.tempo, t, bpm)
        this.delay.delayTime.setValueAtTime((60 / bpm) * 0.75, t)
        this.next = Math.max(this.next, Math.ceil(beatAt(this.tempo, t) * 4))
    }

    /** The beat position the player hears now: the audio clock minus the output latency, plus the panel's offset. */
    heardBeat(): number {
        const ac = this.ac as AudioContext
        const latency = (ac.outputLatency || 0) + (ac.baseLatency || 0) - MUSIC.latencyMs / 1000
        return beatAt(this.tempo, ac.currentTime - latency)
    }

    /** Beat position of the audio clock now (what is being booked, before the output latency). */
    clockBeat(): number { return beatAt(this.tempo, this.ac.currentTime) }

    /** Audio time (s) of the next sixteenth if it is within `strength` of a sixteenth, else now: for quantised sounds. */
    quantizedTime(strength: number): number {
        const t = this.ac.currentTime, pos = beatAt(this.tempo, t) * 4
        const k = Math.ceil(pos - 1e-9)
        return k - pos <= strength ? Math.max(t, timeOfBeat(this.tempo, k / 4)) : t
    }

    /** The section (the game's mode) from beat `beat` on; earlier cues still waiting are kept. */
    cue(section: number, beat: number) {
        this.cues = this.cues.filter((c) => c.beat < beat)
        this.cues.push({ section, beat })
    }

    /** No drums from `from` to `to` (beats): the title card, with a riser into the drop at `to`. */
    setBreakdown(from: number, to: number) {
        this.breakdown = { from, to }
    }

    /** Ends any breakdown and goes back to the first section on the next bar (a new game). */
    reset(beat: number) {
        this.breakdown = null
        this.cues = []
        this.cue(0, Math.ceil(beat / BEATS_PER_BAR) * BEATS_PER_BAR)
    }

    /** The cow's stress, 0..1: closes the low-pass filter and detunes the synths a little. */
    setStress(s: number) {
        this.stress = Math.max(0, Math.min(1, s))
        const min = MUSIC.stressFilterMin, k = this.stress * MUSIC.stressFilter
        const hz = 20000 * (min / 20000) ** k // exponential: even steps to the ear
        this.filter.frequency.setTargetAtTime(hz, this.ac.currentTime, 0.15)
    }

    /** Books every sixteenth until `until` (audio time). Also renders a whole range offline (previews). */
    schedule(until: number) {
        while (this.playing) {
            const beat = this.next / 4, t = timeOfBeat(this.tempo, beat)
            if (t >= until) break
            if (t >= this.ac.currentTime - 0.02) this.step(this.next, t)
            this.next++
        }
    }

    private sectionAt(beat: number): Section {
        while (this.cues.length && this.cues[0].beat <= beat + 1e-6) this.section = this.cues.shift()!.section
        const b = this.breakdown
        if (b && beat >= b.from - 1e-6 && beat < b.to - 1e-6) return BREAKDOWN
        return SECTIONS[Math.min(SECTIONS.length - 1, this.section)]
    }

    private step(index: number, t: number) {
        const beat = index / 4, s = index % 16, bar = Math.floor(index / 16)
        const sec = this.sectionAt(beat)
        const b = this.breakdown, dropping = b && Math.abs(beat - b.to) < 1e-6
        const det = MUSIC.stressDetune * this.stress * Math.sin(index * 0.7) // a slow wobble, in cents
        if (sec.kick.includes(s) || dropping) this.kick(t)
        if (sec.snare.includes(s)) this.snare(t)
        if (sec.clap.includes(s)) this.clap(t)
        if (sec.hat.includes(s)) this.hat(t, 0.05, s % 4 === 2 ? 0.12 : 0.07)
        if (sec.openHat.includes(s)) this.hat(t, 0.25, 0.08)
        if (dropping || (sec.crashEvery && s === 0 && bar % sec.crashEvery === 0)) this.crash(t)
        const spb = 60 / this.tempo.bpm / 4 // seconds per sixteenth
        const bass = bassNote(sec, bar, s)
        if (bass !== null) this.bass(t, midiHz(bass), spb * 1.7, sec.brightness, det)
        if (sec.pad && s === 0) this.pad(t, CHORDS[bar % CHORDS.length].notes, spb * 16, sec.brightness, det)
        if (sec.arp) this.arp(t, midiHz(arpNote(bar, s)), spb * 0.9, det)
        if (sec.lead) for (const [at, note, len] of LEAD[bar % LEAD.length]) if (at === s) this.lead(t, midiHz(note), spb * len, det)
        // The riser: the last bar before the drop.
        if (b && s === 0 && beat >= b.to - BEATS_PER_BAR - 1e-6 && beat < b.to - 1e-6) this.riser(t, b.to - beat, spb * 4)
    }

    // --- Instruments -------------------------------------------------------------------------

    private env(t: number, peak: number, attack: number, hold: number, release: number, to: AudioNode = this.bus): GainNode {
        const g = this.ac.createGain()
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(peak, t + attack)
        g.gain.setValueAtTime(peak, t + attack + hold)
        g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release)
        g.connect(to)
        return g
    }

    private osc(type: OscillatorType, hz: number, t: number, end: number, to: AudioNode, cents = 0) {
        const o = this.ac.createOscillator()
        o.type = type
        o.frequency.value = hz
        o.detune.value = cents
        o.connect(to)
        o.start(t)
        o.stop(end)
        return o
    }

    private noiseSrc(t: number, end: number, to: AudioNode) {
        const n = this.ac.createBufferSource()
        n.buffer = this.noise
        n.connect(to)
        n.start(t, Math.random() * 0.5)
        n.stop(end)
    }

    private kick(t: number) {
        const g = this.env(t, 1, 0.002, 0.02, 0.38)
        const o = this.osc('sine', 150, t, t + 0.45, g)
        o.frequency.setValueAtTime(150, t)
        o.frequency.exponentialRampToValueAtTime(45, t + 0.12)
    }

    private snare(t: number) {
        const bp = this.ac.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.value = 1800
        bp.Q.value = 0.7
        const g = this.env(t, 0.5, 0.002, 0.01, 0.18)
        g.connect(this.gated)
        bp.connect(g)
        this.noiseSrc(t, t + 0.25, bp)
        this.osc('triangle', 185, t, t + 0.12, this.env(t, 0.35, 0.002, 0.01, 0.08))
    }

    private clap(t: number) {
        const bp = this.ac.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.value = 1200
        bp.Q.value = 1.2
        for (const [i, dt] of [0, 0.011, 0.022].entries()) {
            const g = this.env(t + dt, i === 2 ? 0.35 : 0.25, 0.001, 0.004, i === 2 ? 0.14 : 0.01, bp)
            this.noiseSrc(t + dt, t + dt + 0.2, g)
        }
        bp.connect(this.bus)
        bp.connect(this.reverb)
    }

    private hat(t: number, length: number, vol: number) {
        const hp = this.ac.createBiquadFilter()
        hp.type = 'highpass'
        hp.frequency.value = 8000
        hp.connect(this.env(t, vol, 0.001, 0.005, length))
        this.noiseSrc(t, t + length + 0.05, hp)
    }

    private crash(t: number) {
        const hp = this.ac.createBiquadFilter()
        hp.type = 'highpass'
        hp.frequency.value = 5000
        const g = this.env(t, 0.18, 0.003, 0.02, 1.6)
        g.connect(this.reverb)
        hp.connect(g)
        this.noiseSrc(t, t + 1.7, hp)
    }

    /** White noise swept up through a band-pass, growing louder, into the drop. */
    private riser(t: number, beats: number, spBeat: number) {
        const len = beats * spBeat
        const bp = this.ac.createBiquadFilter()
        bp.type = 'bandpass'
        bp.Q.value = 2
        bp.frequency.setValueAtTime(400, t)
        bp.frequency.exponentialRampToValueAtTime(7000, t + len)
        const g = this.ac.createGain()
        g.gain.setValueAtTime(0.0001, t)
        g.gain.exponentialRampToValueAtTime(0.35, t + len)
        g.gain.setValueAtTime(0, t + len)
        bp.connect(g).connect(this.bus)
        this.noiseSrc(t, t + len, bp)
    }

    private bass(t: number, hz: number, length: number, bright: number, det: number) {
        const lp = this.ac.createBiquadFilter()
        lp.type = 'lowpass'
        lp.Q.value = 6
        const top = 400 + 1600 * bright
        lp.frequency.setValueAtTime(top, t)
        lp.frequency.exponentialRampToValueAtTime(180, t + length)
        lp.connect(this.env(t, 0.42, 0.004, length * 0.5, length * 0.5))
        this.osc('sawtooth', hz, t, t + length + 0.05, lp, det)
        this.osc('square', hz / 2, t, t + length + 0.05, lp, det)
    }

    private pad(t: number, notes: number[], length: number, bright: number, det: number) {
        const lp = this.ac.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = 700 + 1500 * bright
        const g = this.env(t, 0.09, 0.35, length - 0.35, 0.5)
        g.connect(this.reverb)
        lp.connect(g)
        for (const m of notes) for (const c of [-9, 9]) this.osc('sawtooth', midiHz(m), t, t + length + 0.6, lp, c + det)
    }

    private arp(t: number, hz: number, length: number, det: number) {
        const lp = this.ac.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = 3200
        const g = this.env(t, 0.07, 0.003, length * 0.3, length * 0.7)
        g.connect(this.delay)
        lp.connect(g)
        this.osc('square', hz, t, t + length + 0.05, lp, det)
    }

    private lead(t: number, hz: number, length: number, det: number) {
        const lp = this.ac.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = 2600
        const g = this.env(t, 0.1, 0.02, length * 0.8, 0.25)
        g.connect(this.delay)
        g.connect(this.reverb)
        lp.connect(g)
        const vib = this.ac.createOscillator(), depth = this.ac.createGain()
        vib.frequency.value = 5.5
        depth.gain.value = 12
        vib.connect(depth)
        for (const c of [-6, 6]) depth.connect(this.osc('sawtooth', hz, t, t + length + 0.3, lp, c + det).detune)
        vib.start(t)
        vib.stop(t + length + 0.3)
    }
}
