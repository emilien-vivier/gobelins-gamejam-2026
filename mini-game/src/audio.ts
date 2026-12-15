import type { GameEvent } from './logic'

// Small synth sounds, as in the 2D prototype. The audio context starts on the first click.
export class Audio {
    private ac: AudioContext | null = null
    private osc: OscillatorNode | null = null
    private gain: GainNode | null = null
    /** Every sound goes through this low-pass, so slow motion can muffle the world. */
    private filter: BiquadFilterNode | null = null
    streamVolume = 0.05
    /** Pitch of every blip (1 = normal); slow motion lowers it. */
    pitch = 1
    private beatIn = 0

    init() {
        if (this.ac) return
        try {
            this.ac = new AudioContext()
            this.osc = this.ac.createOscillator()
            this.gain = this.ac.createGain()
            this.osc.type = 'triangle'
            this.gain.gain.value = 0
            this.filter = this.ac.createBiquadFilter()
            this.filter.type = 'lowpass'
            this.filter.frequency.value = 20000
            this.filter.connect(this.ac.destination)
            this.osc.connect(this.gain).connect(this.filter)
            this.osc.start()
        } catch {
            this.ac = null
        }
    }

    private blip(f: number, d: number, type: OscillatorType = 'square', vol = 0.08) {
        const ac = this.ac
        if (!ac) return
        const o = ac.createOscillator(), g = ac.createGain()
        o.type = type
        o.frequency.value = f * this.pitch
        g.gain.setValueAtTime(vol, ac.currentTime)
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + d)
        o.connect(g).connect(this.filter ?? ac.destination)
        o.start()
        o.stop(ac.currentTime + d)
    }

    /** The milk jet hums higher as the bucket fills. */
    stream(on: boolean, fill: number) {
        if (!this.gain || !this.osc) return
        this.gain.gain.value = on ? this.streamVolume : 0
        this.osc.frequency.value = 180 + fill * 520
    }

    /** A low thump whose pitch falls: one heartbeat sound, or the slow-motion entry with a longer `d`. Not muffled. */
    thump(from: number, to: number, d: number, vol: number, delay = 0) {
        const ac = this.ac
        if (!ac || vol <= 0) return
        const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + delay
        o.type = 'sine'
        o.frequency.setValueAtTime(from, at)
        o.frequency.exponentialRampToValueAtTime(to, at + d)
        g.gain.setValueAtTime(0.0001, at)
        g.gain.exponentialRampToValueAtTime(vol, at + 0.012)
        g.gain.exponentialRampToValueAtTime(0.0001, at + d)
        o.connect(g).connect(ac.destination)
        o.start(at)
        o.stop(at + d + 0.02)
    }

    /**
     * Slow-motion sound, each frame: `amount` 0 (off) to 1 (full). Muffles everything through the low-pass
     * (`cutoff` Hz at full), lowers the blips to `pitch`, and beats a heart (`bpm`, `beatVolume`).
     */
    slowMo(amount: number, dt: number, s: { cutoff: number; pitch: number; bpm: number; beatVolume: number }) {
        if (!this.ac || !this.filter) return
        // Geometric, so the muffling sounds even all the way down.
        this.filter.frequency.setTargetAtTime(20000 * Math.pow(s.cutoff / 20000, amount), this.ac.currentTime, 0.02)
        this.pitch = 1 + (s.pitch - 1) * amount
        if (this.osc) this.osc.detune.value = 1200 * Math.log2(this.pitch)
        this.beatIn -= dt
        if (amount < 0.3 || s.bpm <= 0) { this.beatIn = 0; return }
        if (this.beatIn > 0) return
        this.beatIn = 60 / s.bpm
        const vol = s.beatVolume * amount
        this.thump(95, 45, 0.16, vol) // lub
        this.thump(80, 40, 0.14, vol * 0.7, 0.2) // dub
    }

    play(e: GameEvent) {
        switch (e.type) {
            case 'roundStart': this.blip(520, 0.12, 'square', 0.07); break
            case 'zoneStep': this.blip(320, 0.06, 'square', 0.05); break
            case 'holdDone': this.blip(780, 0.15, 'square', 0.07); break
            case 'zoneHit': this.blip(380 + e.combo * 70, 0.09, 'square', 0.07); break
            case 'zoneDirty':
            case 'zoneMiss': if (e.lostCombo) this.blip(140, 0.15, 'sawtooth'); break
            case 'kickWarn': this.blip(300, 0.12); break
            case 'kickLand': this.blip(90, 0.25, 'sawtooth', 0.12); break
            case 'tantrum': this.blip(110, 0.35, 'sawtooth', 0.12); break
            case 'win': this.blip(660, 0.1); setTimeout(() => this.blip(880, 0.18), 90); break
            case 'lose': this.blip(150, 0.4, 'sawtooth', 0.1); break
        }
    }
}
