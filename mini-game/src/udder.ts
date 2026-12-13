// Jelly motion of the udder: two damped springs (squash and sway) that the game kicks on
// events and drives while milk flows. Plain numbers, so it can be tuned in the debug GUI.
export class UdderBounce {
    stiffness = 150 // spring stiffness: higher = faster wobble
    damping = 6 // lower = bounces longer
    squash = 0.2 // how much the udder squashes per unit of spring
    sway = 0.12 // sideways tilt, radians per unit
    hitKick = 2.2 // impulse when a box is validated
    perfectKick = 3.2
    hoofKick = 5 // impulse when the cow is hurt or throws a tantrum
    flowDrive = 14 // continuous shaking while milk flows
    flowFreq = 24 // rad/s of that shaking
    private s = 0
    private v = 0
    private w = 0
    private wv = 0
    private t = 0

    kick(amount: number) {
        this.v += amount
        this.wv += (Math.random() < 0.5 ? -1 : 1) * amount * 0.6
    }

    update(dt: number, flow: number) {
        const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n
        for (let i = 0; i < n; i++) {
            this.t += h
            const drive = Math.min(1, flow) * this.flowDrive * Math.sin(this.t * this.flowFreq)
            this.v += (-this.stiffness * this.s - this.damping * this.v + drive) * h
            this.s += this.v * h
            this.wv += (-this.stiffness * 0.6 * this.w - this.damping * this.wv + drive * 0.3) * h
            this.w += this.wv * h
        }
    }

    /** scale of the udder: squashed in height, wider when squashed (volume kept roughly). */
    get scaleY() { return 1 - this.squash * this.s }
    get scaleXZ() { return 1 + this.squash * 0.6 * this.s }
    get tilt() { return this.sway * this.w }
}
