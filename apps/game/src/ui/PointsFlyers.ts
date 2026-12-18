import { BADGES, JUICY } from './juicy'
import { rollScore } from '../game/rewards'
import type { Tier } from '../game/logic'
import TierBadge from './TierBadge'
import StreakBadge, { type Anchor } from './StreakBadge'

/**
 * The score (Émilien's mock-up, 2026-12-17): his milk splash on the left, the digits on its right in
 * his font, cream, both in a soft red glow. Sizes in px at `JUICY.scoreSize` 1, measured on his
 * mock-up: splash 111 x 96, digits 83 px tall, 43 px right of the splash, centred on it.
 */
export function scoreSvg(text: string): string {
    const J = JUICY, k = J.scoreSize, splash = 111 / 56.1 // the splash path is 56.1 units wide
    const g = (id: string, x1: number, y1: number, x2: number, y2: number) =>
        `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" gradientUnits="userSpaceOnUse"><stop stop-color="#FFF1E2"/><stop offset="0.5" stop-color="#FFFCF8"/><stop offset="1" stop-color="#FFD3B2"/></linearGradient>`
    // The glow: the shape's alpha, blurred and tinted (orange round the splash, red round the digits, as on his mock-up).
    const glow = (id: string, color: string) =>
        `<filter id="${id}" filterUnits="userSpaceOnUse" x="-300" y="-300" width="1400" height="700" color-interpolation-filters="sRGB">
<feGaussianBlur in="SourceAlpha" stdDeviation="${J.scoreGlowBlur}" result="b"/><feFlood flood-color="${color}" flood-opacity="${J.scoreGlow}"/><feComposite in2="b" operator="in"/>
<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
</filter>`
    return `<svg width="${111 * k}" height="${96 * k}" viewBox="0 0 111 96" fill="none" overflow="visible" xmlns="http://www.w3.org/2000/svg">
<defs>
${g('jP0', 54.6363, 42.717, 83.4191, 77.9206)}${g('jP2', 41.1305, 79.5527, 44.7517, 84.0061)}${g('jP3', 49.894, 40.5824, 53.1644, 44.6043)}
${g('jP4', 86.1846, 48.2468, 89.2277, 51.5229)}${g('jP5', 75.9673, 82.3049, 78.0738, 85.6893)}${g('jP6', 90.2296, 54.5557, 91.767, 56.4037)}
${g('jP7', 44.8816, 42.4253, 46.353, 44.2349)}${g('jP8', 44.5816, 86.9701, 45.8647, 88.536)}${g('jP9', 37.1244, 62.0071, 39.7495, 65.2213)}
<linearGradient id="jPtxt" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#FFEAD0"/><stop offset="0.5" stop-color="#FFFDFB"/><stop offset="1" stop-color="#FCE4D2"/></linearGradient>
${glow('jPglowS', '#FF5A00')}${glow('jPglowT', '#FF1414')}
</defs>
<g filter="url(#jPglowS)"><g transform="scale(${splash}) translate(-36 -40.4)">
<path fill="url(#jP0)" fill-rule="evenodd" clip-rule="evenodd" d="${SPLASH}"/>
<path fill="url(#jP2)" d="M42.2304 79.3568C43.8277 79.2125 45.2427 80.3825 45.401 81.9783C45.5594 83.5742 44.4018 84.9994 42.8074 85.1718C41.193 85.3463 39.7461 84.1711 39.5858 82.5553C39.4255 80.9395 40.6133 79.5029 42.2304 79.3568Z"/>
<path fill="url(#jP3)" d="M50.9201 40.4026C52.3738 40.2895 53.6437 41.3766 53.756 42.8303C53.8682 44.284 52.7803 45.5533 51.3266 45.6647C49.874 45.7761 48.606 44.6893 48.4938 43.2368C48.3816 41.7843 49.4677 40.5157 50.9201 40.4026Z"/>
<path fill="url(#jP4)" d="M87.271 48.0753C87.6459 48.0721 88.1168 48.1771 88.4083 48.4173C89.3373 49.182 89.5849 50.9827 88.8473 51.9416C88.4406 52.4699 87.7119 52.8102 87.0703 52.8964C85.9653 52.814 85.2197 51.8864 85.0822 50.8346C84.9886 50.146 85.1762 49.4486 85.6031 48.9001C86.0757 48.298 86.569 48.1591 87.271 48.0753Z"/>
<path fill="url(#jP5)" d="M77.3035 82.1953C79.6086 81.8674 81.0374 85.2312 76.8215 85.797C76.0679 85.9612 75.75 85.885 75.0679 85.5967C74.692 85.1722 74.5794 84.6743 74.7558 84.1309C75.1374 82.9551 76.1386 82.3474 77.3035 82.1953Z"/>
<path fill="url(#jP6)" d="M90.5262 54.482C90.8169 54.4489 91.0551 54.4678 91.3219 54.6003C91.6172 54.7452 91.8409 55.0035 91.9429 55.3163C92.0403 55.6145 92.0122 55.9396 91.8652 56.2167C91.6378 56.6452 91.3738 56.7484 90.9563 56.8815C90.317 57.1078 89.7727 56.6209 89.6249 56.0168C89.5392 55.6717 89.5944 55.3066 89.7784 55.0023C89.9609 54.7072 90.1982 54.5634 90.5262 54.482Z"/>
<path fill="url(#jP7)" d="M45.2885 42.3501C45.941 42.2687 46.5354 42.7332 46.6141 43.3861C46.6929 44.0389 46.226 44.6314 45.5728 44.7076C45.2426 44.7461 44.9114 44.6443 44.6597 44.4271C44.408 44.2099 44.2589 43.8971 44.2486 43.5648C44.2297 42.9522 44.6803 42.4259 45.2885 42.3501Z"/>
<path fill="url(#jP8)" d="M44.7706 86.9107C45.3576 86.8504 45.592 86.9752 45.9792 87.4208C46.0314 87.6581 46.056 87.8645 46.0861 88.1036C45.9034 88.5159 45.6832 88.7457 45.3027 88.9615C44.1376 89.0345 43.4116 87.5865 44.7706 86.9107Z"/>
<path fill="url(#jP9)" d="M36 63.6915C36.2486 63.1531 36.4076 62.65 36.9214 62.2973C37.5557 61.8619 38.2377 61.6953 38.9583 62.0453C39.5042 62.3149 39.9201 62.791 40.1141 63.3681C40.2918 63.8985 40.2268 64.4871 39.9708 64.9806C39.7196 65.4622 39.286 65.8232 38.7669 65.983C37.6383 66.3387 36.7825 65.7682 36.2693 64.7765C36.1853 64.6143 36.0979 64.3808 36 64.2359V63.6915Z"/>
</g></g>
<text x="154" y="90" filter="url(#jPglowT)" font-family="Modulator, system-ui, sans-serif" font-weight="${J.scoreWeight}" font-size="95" fill="url(#jPtxt)">${text}</text>
</svg>`
}

/**
 * The digits overflow the splash-sized SVG: widen it to its digits, so the score's right edge is the
 * last digit's and it can sit 32 px from the screen's right (Émilien, 2026-12-17).
 */
function fitScoreWidth(score: HTMLElement) {
    const svg = score.querySelector('svg'), text = score.querySelector('text')
    if (!svg || !text) return
    const w = Math.max(111, text.getBBox().x + text.getBBox().width)
    svg.setAttribute('viewBox', `0 0 ${w} 96`)
    svg.setAttribute('width', String(w * JUICY.scoreSize))
}

/** The splash's main shape, from Émilien's SVG (stroke0). */
const SPLASH =
    'M81.145 41.0966C82.8879 40.8197 84.4824 42.4345 84.518 44.1296C84.5471 45.5352 83.8018 46.2097 82.9865 46.9476C82.6109 47.2875 82.2204 47.6409 81.884 48.0853C81.6371 48.4116 81.4881 48.9237 81.3915 49.3153C80.7963 52.066 82.7235 54.8517 85.6557 54.7323C85.7946 54.73 85.9354 54.7254 86.0772 54.7206C86.1851 54.7171 86.2935 54.7134 86.402 54.7108C86.5957 54.7062 86.7896 54.7048 86.9811 54.7128C87.1811 54.7211 87.3785 54.7394 87.5704 54.7746C88.1956 54.8895 88.6468 55.4377 88.4062 56.0683C88.0541 56.9902 87.1281 57.1477 86.2157 57.3029C85.6801 57.394 85.1492 57.4844 84.7417 57.7281C84.3457 57.9648 84.0294 58.2951 83.9161 58.7293C83.6093 59.8891 84.6896 61.4861 85.4974 62.6801C85.683 62.9544 85.8542 63.2076 85.9908 63.4291C88.1732 66.9669 87.5366 68.2899 85.0599 71.3871C84.4946 72.0939 83.8155 73.146 83.5984 74.0507C83.1721 75.6703 84.1265 76.5719 85.1606 77.549C85.2405 77.6245 85.3209 77.7004 85.4011 77.7771C86.354 78.688 87.3149 80.2102 86.9573 81.6003C86.6769 82.6898 85.8032 83.1624 84.7398 83.213C83.2779 83.2827 82.1675 82.4545 81.0612 81.6293C79.9294 80.7851 78.8019 79.944 77.3067 80.0715C75.2018 80.2238 73.8414 81.7386 72.478 83.2567C71.6342 84.1962 70.7892 85.137 69.766 85.757C67.5696 87.0877 65.9456 86.2299 64.1854 85.3002C63.4171 84.8944 62.6227 84.4748 61.7435 84.2176C59.8134 83.6841 58.2169 84.6816 56.6918 85.6346C56.4603 85.7793 56.2304 85.9229 56.0013 86.06C54.0468 87.3134 50.9226 88.5391 49.4614 85.9036C48.7741 84.6638 49.1613 83.2607 49.5423 81.8804C49.7634 81.0792 49.9824 80.2856 49.9879 79.5362C49.9888 79.4136 49.9946 79.2905 50.0004 79.1671C50.0172 78.8045 50.0341 78.4394 49.9287 78.0831C49.4607 76.5027 47.9788 76.2649 46.4989 76.0275C45.0845 75.8006 43.6719 75.5739 43.1484 74.1757C42.8527 73.3633 43.2322 72.5727 43.6093 71.787C43.8788 71.2257 44.1471 70.6669 44.167 70.1044C44.2075 68.9626 43.7253 67.9732 43.2423 66.982C42.9395 66.3605 42.6363 65.7384 42.4615 65.0777C41.9023 62.7709 43.1355 61.9104 44.6391 60.8611L44.6514 60.8524C44.7549 60.7803 44.8594 60.7073 44.9648 60.6328C45.1226 60.5212 45.282 60.4065 45.4416 60.2868C46.3854 59.5783 47.1515 58.7321 47.7934 57.7584C48.6911 56.3966 48.4995 54.8968 48.3133 53.4397C48.1449 52.1224 47.9811 50.8401 48.631 49.7265C49.2052 48.7425 50.3623 48.3638 51.5488 47.9755C52.658 47.6126 53.7928 47.2413 54.5012 46.3592C55.1685 45.5282 55.1525 44.6284 55.1389 43.8639C55.1297 43.3456 55.1215 42.8895 55.3283 42.5592C55.4724 42.3306 55.7013 42.1687 55.9649 42.1091C57.0382 41.8748 57.6118 42.6715 58.1665 43.442C58.4778 43.8744 58.7831 44.2986 59.1676 44.5275C59.9189 44.9752 61.837 45.0239 62.6735 44.7593C63.2818 44.5669 63.9058 44.291 64.5367 44.0119C66.6146 43.0929 68.7672 42.1408 70.6813 44.0347C70.7657 44.1184 70.8501 44.2043 70.9353 44.2909C71.5624 44.9289 72.2249 45.6029 73.1543 45.7157C74.6291 45.8946 76.8256 45.0465 77.8323 43.9753C78.2256 43.5569 78.4965 43.1727 78.7405 42.8267C79.3001 42.0329 79.7184 41.4396 81.145 41.0966ZM64.0992 83.8653C62.9689 83.2756 61.6075 82.7287 60.3131 82.841C58.9093 83.1193 57.0501 83.6495 55.9786 84.692C55.9337 84.7357 55.9171 84.8507 55.9141 84.9137C55.9941 85.0457 56.159 85.1012 56.3062 85.1718C56.6702 84.9954 56.972 84.8066 57.2706 84.62C57.5894 84.4205 57.9045 84.2234 58.2876 84.0463C58.6436 83.8817 59.6514 83.7267 59.8566 83.601C59.9463 83.5987 60.0721 83.5815 60.2123 83.5623C60.5198 83.5202 60.8967 83.4687 61.1142 83.5432C61.358 83.6266 61.594 83.6762 61.8286 83.7253C61.9796 83.757 62.1299 83.7885 62.2814 83.8289C62.3622 83.8505 62.4615 83.891 62.5725 83.9419C62.6702 83.9867 62.777 84.0396 62.8885 84.0949L62.8921 84.0968L62.9014 84.1015C63.4683 84.3835 64.1671 84.7312 64.4993 84.4499C64.6277 84.1682 64.3291 83.9853 64.0992 83.8653ZM53.5849 81.0679C54.1719 81.0077 54.4063 81.1325 54.7935 81.5781C54.8059 81.6343 54.8167 81.6888 54.8265 81.7424C54.832 81.7733 54.8373 81.8039 54.8422 81.8345C54.8627 81.9612 54.8783 82.0857 54.8951 82.2197L54.9003 82.2609C54.7177 82.6732 54.4975 82.9029 54.117 83.1188C52.9519 83.1918 52.2259 81.7437 53.5849 81.0679ZM55.9317 69.7014C60.1476 69.1357 58.7187 65.7719 56.4137 66.0997C55.2488 66.2518 54.2476 66.8595 53.866 68.0353C53.6896 68.5787 53.8021 69.0766 54.1781 69.5011C54.8602 69.7895 55.1781 69.8657 55.9317 69.7014ZM59.6922 63.6529C60.3448 63.5715 60.9392 64.0361 61.0179 64.6889C61.0967 65.3418 60.6297 65.9343 59.9766 66.0104C59.6464 66.0489 59.3152 65.9472 59.0634 65.73C58.8118 65.5128 58.6626 65.2 58.6524 64.8677C58.6335 64.255 59.084 63.7288 59.6922 63.6529ZM80.7221 65.2962C80.4305 65.056 79.9597 64.951 79.5848 64.9542C78.8828 65.038 78.3895 65.1769 77.9168 65.7791C77.49 66.3275 77.3023 67.0249 77.3959 67.7135C77.5335 68.7653 78.279 69.6929 79.384 69.7753C80.0257 69.6891 80.7544 69.3489 81.1611 68.8205C81.8986 67.8616 81.6511 66.061 80.7221 65.2962ZM69.0525 52.9822C69.7051 52.9009 70.2994 53.3654 70.3781 54.0182C70.4569 54.6711 69.99 55.2636 69.3369 55.3397C69.0066 55.3782 68.6754 55.2765 68.4237 55.0593C68.1721 54.8421 68.0229 54.5293 68.0126 54.197C67.9937 53.5843 68.4443 53.0581 69.0525 52.9822ZM71.7845 48.4822C71.6723 47.0285 70.4023 45.9414 68.9488 46.0544C67.4963 46.1675 66.4102 47.4362 66.5224 48.8886C66.6347 50.3411 67.9027 51.428 69.3552 51.3166C70.8089 51.2051 71.8969 49.9359 71.7845 48.4822ZM73.2586 48.6815C73.5493 48.6483 73.7875 48.6673 74.0542 48.7998C74.3496 48.9447 74.5732 49.203 74.6752 49.5158C74.7726 49.814 74.7445 50.1391 74.5975 50.4162C74.3701 50.8447 74.1061 50.9478 73.6887 51.081C73.0494 51.3073 72.5051 50.8204 72.3572 50.2163C72.2716 49.8712 72.3268 49.5061 72.5107 49.2018C72.6932 48.9067 72.9305 48.7629 73.2586 48.6815Z'

const easeOutBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2
const easeIn = (t: number) => t * t * t

interface Flyer { el: HTMLElement; points: number; x: number; y: number; t: number; scale: number }

/**
 * What flies from a validated zone to the score, which counts the points on arrival: his speed tier
 * badge, whose milk drops carry the points (Émilien, 2026-12-17), or the +N (BADGES.on off, or a hit with no tier).
 */
export default class PointsFlyers {
    private flyers: Flyer[] = []
    private badges: TierBadge[] = []
    private layer: HTMLElement
    private score: HTMLElement
    private shown = '' // the score drawn, with its looks: redrawn when either changes (debug panel)
    private bump = 0
    private bumpVel = 0
    private rolled = 0 // the score shown while it counts up
    /** Set by the rewards each frame: +N size and score bounce (times), and the score's count-up time (s). */
    public boost = { scale: 1, bounce: 1, rollTime: 0 }

    private streak: StreakBadge
    private anchor: Anchor | null = null // the last tier badge: a new streak's badge pops beside it

    constructor(layer: HTMLElement, score: HTMLElement) {
        this.layer = layer
        this.score = score
        this.streak = new StreakBadge(layer)
        // Its width is measured on the digits: measure again once his font has loaded.
        document.fonts?.ready.then(() => { this.shown = '' })
    }

    /** Points scored at (x, y) on screen, at this speed tier (none: the +N alone). */
    add(points: number, x: number, y: number, tier?: Tier) {
        const badge = !!tier && BADGES.on
        if (badge) {
            const b = new TierBadge(this.layer, TierBadge.forTier(tier, points, this.boost.scale), x + BADGES.sideOffset, y)
            this.badges.push(b)
            this.anchor = { x: b.x, y: b.y, w: b.size.w, h: b.size.h }
        }
        if (badge && !BADGES.showPoints) return
        const el = document.createElement('div')
        el.className = 'flyer'
        el.textContent = '+' + points
        this.layer.append(el)
        // Next to a badge, the +N is looks only: the badge's drops carry the points.
        this.flyers.push({ el, points: badge ? 0 : points, x: x + JUICY.sideOffset, y, t: 0, scale: this.boost.scale })
    }

    reset() {
        for (const f of this.flyers) f.el.remove()
        for (const b of this.badges) b.remove()
        this.flyers = []
        this.badges = []
        this.streak.reset()
        this.bump = this.bumpVel = this.rolled = 0
        this.shown = ''
    }

    /** `total`: the game's score; the score shown leaves out what is still flying. `streak`: the INFATIGABLE streak's multiplier now (1 = none). */
    update(dt: number, total: number, streak = 1) {
        this.streak.update(dt, BADGES.on ? streak : 1, this.anchor)
        const r = (this.score.querySelector('text') ?? this.score).getBoundingClientRect()
        const tx = r.left + r.width * 0.5, ty = r.top + r.height * 0.5 // the score's digits
        let flying = 0
        for (let i = this.flyers.length - 1; i >= 0; i--) {
            const f = this.flyers[i]
            f.t += dt
            const J = JUICY, fly = (f.t - J.popTime - J.holdTime) / J.flyTime
            if (fly >= 1) {
                f.el.remove()
                this.flyers.splice(i, 1)
                if (f.points > 0) this.kick() // every +N that lands kicks the bounce again
                continue
            }
            flying += f.points
            let x = f.x, y = f.y, s = J.scale * f.scale * easeOutBack(Math.min(1, f.t / J.popTime)), o = 1
            if (fly > 0) {
                const k = easeIn(fly)
                x += (tx - x) * k
                y += (ty - y) * k
                s = J.scale * f.scale * (1 + (J.endScale - 1) * k)
                o = 1 - Math.max(0, (fly - 0.7) / 0.3) // fades out as it enters the score
            }
            f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`
            f.el.style.opacity = String(o)
        }
        // The badges: each drop that lands kicks the score's bounce too.
        for (let i = this.badges.length - 1; i >= 0; i--) {
            const b = this.badges[i]
            if (b.update(dt, tx, ty) > 0) this.kick()
            if (b.done) this.badges.splice(i, 1)
            else flying += b.flying
        }
        // The score counts up to what has landed (the rewards' roll-up) instead of jumping.
        const landed = Math.max(0, total - flying)
        this.rolled = rollScore(this.rolled, landed, this.boost.rollTime, dt)
        const J0 = JUICY, value = String(Math.floor(this.rolled))
        const shown = [value, J0.scoreSize, J0.scoreWeight, J0.scoreGlow, J0.scoreGlowBlur].join('|')
        if (shown !== this.shown) {
            this.shown = shown
            this.score.innerHTML = scoreSvg(value)
            fitScoreWidth(this.score)
        }
        // The bounce: a spring, so several +N in a row keep it going, capped so rapid drops stay in bounds.
        const J = JUICY, h = Math.min(dt, 1 / 30)
        this.bumpVel += (-J.bounceStiffness * this.bump - J.bounceDamping * this.bumpVel) * h
        this.bump += this.bumpVel * h
        if (this.bump > 0.55 && this.bumpVel > 0) this.bumpVel = 0
        this.score.style.right = JUICY.scoreRight + 'px'
        this.score.style.top = JUICY.scoreTop + 'px'
        this.score.style.transform = `scale(${Math.max(0.6, 1 + this.bump)})`
    }

    private kick() {
        const impulse = (JUICY.scoreBounce * this.boost.bounce * JUICY.bounceStiffness) / 10
        this.bumpVel = Math.min(impulse, this.bumpVel + impulse)
    }
}
