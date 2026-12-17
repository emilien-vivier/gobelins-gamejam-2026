import { describe, expect, it } from 'vitest'
import { renderSquirt, SR } from '../audio/squirtSound'

describe('the squirt ("wet, bubbles")', () => {
    it('lasts 0.45 s and peaks at 0.8, with no NaN, faded out at the end', () => {
        const x = renderSquirt(1)
        expect(x.length).toBe(Math.round(0.45 * SR))
        expect(x.every(Number.isFinite)).toBe(true)
        expect(Math.max(...x.map(Math.abs))).toBeCloseTo(0.8, 3)
        expect(Math.abs(x[x.length - 1])).toBe(0) // no click at the end
    })
    it('another seed is another variation', () => {
        expect(renderSquirt(2)).not.toEqual(renderSquirt(1))
    })
})
