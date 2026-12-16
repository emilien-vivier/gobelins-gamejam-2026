// "Traite de nuit": an original dark synthwave loop, written for this game (Claude, 2026-12-16).
// No sample, no recording and no existing song: every note is in this file and every sound is
// synthesised in Web Audio (synth.ts). The style is asked by Émilien ("like The Weeknd": 80s,
// dark, groovy synth pop), only the style: the chords are the common i-VI-III-VII minor loop.
// Pure data and helpers, for tests (rule T1). Steps are sixteenth notes, 16 per bar.

/** D natural minor, plus C# (the A major chord's leading tone) only in the last bar. */
export const KEY_ROOT = 62 // D4 (MIDI)
export const MINOR = [0, 2, 3, 5, 7, 8, 10] as const
/** The minor pentatonic, for random pitches of the game's sounds kept in key. */
export const PENTATONIC = [0, 3, 5, 7, 10] as const

/** One chord per bar, 8 bars: Dm Bb F C | Dm Bb Gm A. MIDI notes of the pad (root position, around D4). */
export const CHORDS: { name: string; root: number; notes: number[] }[] = [
    { name: 'Dm', root: 50, notes: [62, 65, 69] },
    { name: 'Bb', root: 46, notes: [58, 62, 65] },
    { name: 'F', root: 53, notes: [60, 65, 69] },
    { name: 'C', root: 48, notes: [60, 64, 67] },
    { name: 'Dm', root: 50, notes: [62, 65, 69] },
    { name: 'Bb', root: 46, notes: [58, 62, 65] },
    { name: 'Gm', root: 55, notes: [58, 62, 67] },
    { name: 'A', root: 45, notes: [61, 64, 69] },
]
export const BARS = CHORDS.length

/**
 * The lead melody (mode 4 only), 8 bars of 16 steps: [step, MIDI note, length in steps]. Original.
 */
export const LEAD: [number, number, number][][] = [
    [[0, 69, 3], [4, 65, 2], [6, 69, 2], [8, 72, 2], [10, 74, 6]],
    [[0, 74, 2], [2, 72, 2], [4, 70, 2], [6, 69, 4], [12, 65, 4]],
    [[0, 69, 3], [4, 72, 2], [6, 77, 4], [12, 76, 2], [14, 74, 2]],
    [[0, 76, 6], [8, 72, 2], [10, 67, 6]],
    [[0, 69, 3], [4, 65, 2], [6, 69, 2], [8, 72, 2], [10, 74, 6]],
    [[0, 77, 2], [2, 76, 2], [4, 74, 2], [6, 70, 4], [12, 74, 4]],
    [[0, 74, 3], [4, 70, 2], [6, 67, 4], [12, 70, 2], [14, 74, 2]],
    [[0, 73, 6], [8, 76, 2], [10, 69, 6]],
]

/** What plays in each section. A section follows the game's mode (Émilien's four modes); `breakdown` is the title card. */
export interface Section {
    kick: number[] // steps with a kick
    snare: number[]
    clap: number[]
    hat: number[] // closed hi-hat
    openHat: number[]
    bass: 'pulse' | 'octave' // eighth notes on the root, or with octave jumps
    pad: boolean
    arp: boolean
    lead: boolean
    crashEvery: number // bars between two crashes (0 = none)
    brightness: number // 0..1, opens the synths' filters
}

const every = (n: number, from = 0) => Array.from({ length: 16 / n }, (_, i) => from + i * n)

/** Layers come in with the modes: easy is sparse, each new mode adds a layer (Claude's arrangement, to judge by ear). */
export const SECTIONS: Section[] = [
    // Easy: half-time kick, soft hats, pulsing bass, pads.
    { kick: [0, 8], snare: [], clap: [], hat: every(4, 2), openHat: [], bass: 'pulse', pad: true, arp: false, lead: false, crashEvery: 0, brightness: 0.35 },
    // Medium ("Le traiteur"): four on the floor, the gated snare on 2 and 4, eighth hats.
    { kick: every(4), snare: [4, 12], clap: [], hat: every(2), openHat: [], bass: 'pulse', pad: true, arp: false, lead: false, crashEvery: 8, brightness: 0.55 },
    // Hard ("La trayeuse"): the arpeggio, off-beat open hats, octave bass.
    { kick: every(4), snare: [4, 12], clap: [], hat: every(2), openHat: every(4, 2), bass: 'octave', pad: true, arp: true, lead: false, crashEvery: 4, brightness: 0.75 },
    // "La laitière ultime": the lead melody, claps, sixteenth hats.
    { kick: every(4), snare: [4, 12], clap: [4, 12], hat: every(1), openHat: every(4, 2), bass: 'octave', pad: true, arp: true, lead: true, crashEvery: 4, brightness: 1 },
]

/** The title card between two modes: no drums, the pad and a noise riser into the drop. */
export const BREAKDOWN: Section = { kick: [], snare: [], clap: [], hat: [], openHat: [], bass: 'pulse', pad: true, arp: false, lead: false, crashEvery: 0, brightness: 0.25 }

/** The bass note at a step (MIDI) or null for a rest: eighth notes on the chord's root. */
export function bassNote(section: Section, bar: number, step: number): number | null {
    if (step % 2) return null
    const root = CHORDS[bar % BARS].root - 12
    // Octave bass: the classic synthwave up-down on the off-beats.
    return section.bass === 'octave' && step % 4 === 2 ? root + 12 : root
}

/** The arpeggio note at a step: the chord's notes up and down, an octave above the pad. */
export function arpNote(bar: number, step: number): number {
    const n = CHORDS[bar % BARS].notes, pattern = [0, 1, 2, 3, 2, 1, 0, 1]
    const i = pattern[step % pattern.length]
    return i === 3 ? n[0] + 24 : n[i] + 12
}

/** The MIDI note's frequency (Hz). */
export const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12)
