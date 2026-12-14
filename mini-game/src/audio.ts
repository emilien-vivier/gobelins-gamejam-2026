import type { GameEvent } from './logic'

// Small synth sounds, as in the 2D prototype. The audio context starts on the first click.
export class Audio {
    private ac: AudioContext | null = null
    private osc: OscillatorNode | null = null
    private gain: GainNode | null = null
    streamVolume = 0.05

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
        } catch {
            this.ac = null
        }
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
