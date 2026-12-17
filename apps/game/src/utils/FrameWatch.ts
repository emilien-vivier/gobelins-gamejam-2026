/**
 * Decides when the adaptive quality steps down (pure, for tests): frame times are averaged over
 * `windowS` seconds, after `warmupS` seconds ignored at start; an average above `targetMs` asks for
 * a step down, and a new window starts after each decision. Hiccups longer than `maxFrameMs` (a
 * hidden tab, a breakpoint) are skipped, so one freeze does not lower the quality.
 */
export default class FrameWatch {
    private time = 0
    private sum = 0
    private frames = 0

    public settings: { targetMs: number; windowS: number; warmupS: number }
    public maxFrameMs: number

    constructor(settings: { targetMs: number; windowS: number; warmupS: number }, maxFrameMs = 250) {
        this.settings = settings
        this.maxFrameMs = maxFrameMs
    }

    /** Adds one frame of `ms` milliseconds; true when the last window was too slow. */
    add(ms: number): boolean {
        if (ms <= 0 || ms > this.maxFrameMs) return false
        this.time += ms / 1000
        if (this.time <= this.settings.warmupS) return false
        this.sum += ms
        this.frames++
        if (this.sum / 1000 < this.settings.windowS) return false
        const slow = this.sum / this.frames > this.settings.targetMs
        this.sum = 0
        this.frames = 0
        return slow
    }
}
