import { JUICY } from './juicy'

/**
 * The stress frame (his SVG): a red stroke, strongly blurred. It runs along the window's own edges
 * (Émilien: the whole screen, not a frame in the middle), sized in screen pixels on every resize.
 * The stroke is centred on the edge, so twice his 60 px width leaves his 60 px inside the screen.
 */
export const STRESS_SVG = `<svg width="100%" height="100%" fill="none" xmlns="http://www.w3.org/2000/svg">
<defs><filter id="jStressBlur" filterUnits="userSpaceOnUse" x="-200" y="-200" width="100%" height="100%" color-interpolation-filters="sRGB">
<feGaussianBlur id="jStressDev" stdDeviation="60"/></filter></defs>
<rect id="jStressRect" x="0" y="0" width="100%" height="100%" stroke-width="120" stroke="#FF0000" filter="url(#jStressBlur)"/>
</svg>`

/** The stress frame: as strong as the cow is stressed, its blur radius moving a little. */
export default class StressFrame {
    private el: HTMLElement
    private dev: SVGElement | null
    private t = 0

    private filter: SVGElement | null

    constructor(el: HTMLElement) {
        this.el = el
        el.innerHTML = STRESS_SVG
        this.dev = el.querySelector('#jStressDev')
        this.filter = el.querySelector('#jStressBlur')
        // The blur's area covers the window and a margin around it, so the blur is not cut at the edges.
        const fit = () => {
            this.filter?.setAttribute('width', String(innerWidth + 400))
            this.filter?.setAttribute('height', String(innerHeight + 400))
        }
        fit()
        addEventListener('resize', fit)
    }

    /** `level`: stress over its limit, 0 calm to 1 at the limit. */
    update(dt: number, level: number) {
        const k = Math.max(0, Math.min(1, level))
        this.t += dt * JUICY.stressPulseHz * (1 + k)
        this.el.style.opacity = String(k)
        this.dev?.setAttribute('stdDeviation', String(60 + JUICY.stressPulse * Math.sin(this.t * Math.PI * 2)))
    }
}
