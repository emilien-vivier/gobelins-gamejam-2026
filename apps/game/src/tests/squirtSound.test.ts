import { describe, expect, it } from 'vitest'
import { SR } from '../audio/metalSound'
import { renderSquirt, SQUIRT_KINDS } from '../audio/squirtSound'

describe('synth squirts', () => {
    it('each variant has its length and peaks at 0.8, with no NaN', () => {
        const lengths = { dry: 0.06, wet: 0.45, fat: 0.3, twoStep: 0.5 }
        for (const k of SQUIRT_KINDS) {
            const x = renderSquirt(k, 1)
            expect(x.length).toBe(Math.round(lengths[k] * SR))
            expect(x.every(Number.isFinite)).toBe(true)
            expect(Math.max(...x.map(Math.abs))).toBeCloseTo(0.8, 3)
            expect(Math.abs(x[x.length - 1])).toBe(0) // faded out: no click at the end
        }
    })
    it('another seed is another variation', () => {
        expect(renderSquirt('wet', 2)).not.toEqual(renderSquirt('wet', 1))
    })
})
