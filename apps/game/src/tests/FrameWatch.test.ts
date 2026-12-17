import { describe, expect, it } from 'vitest'
import FrameWatch from '../utils/FrameWatch'

const settings = { targetMs: 18, windowS: 2, warmupS: 3 }
const feed = (watch: FrameWatch, ms: number, seconds: number) => {
    let slow = 0
    for (let t = 0; t < seconds * 1000; t += ms) if (watch.add(ms)) slow++
    return slow
}

describe('FrameWatch', () => {
    it('ignores the warm-up', () => {
        expect(feed(new FrameWatch(settings), 40, 3)).toBe(0)
    })

    it('asks for a step down once per slow window', () => {
        const watch = new FrameWatch(settings)
        feed(watch, 40, 3)
        expect(feed(watch, 40, 4)).toBe(2)
    })

    it('keeps the quality at 60 fps', () => {
        const watch = new FrameWatch(settings)
        expect(feed(watch, 16.7, 20)).toBe(0)
    })

    it('skips long freezes', () => {
        const watch = new FrameWatch(settings)
        feed(watch, 16, 4)
        expect(watch.add(1000)).toBe(false)
        expect(feed(watch, 16, 3)).toBe(0)
    })
})
