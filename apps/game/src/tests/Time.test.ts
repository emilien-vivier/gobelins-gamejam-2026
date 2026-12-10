import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Time from '../utils/Time'

describe('Time', () => {
    beforeEach(() => {
        vi.useFakeTimers()
    })

    afterEach(() => {
        vi.useRealTimers()
    })

    it('computes delta and elapsed since start on the first tick', () => {
        vi.setSystemTime(1000)
        const time = new Time()

        vi.setSystemTime(1120)
        time.tick()

        expect(time.delta).toBe(120)
        expect(time.elapsed).toBe(120)
        expect(time.current).toBe(1120)
    })

    it('computes delta since the previous tick, not since start', () => {
        vi.setSystemTime(1000)
        const time = new Time()

        vi.setSystemTime(1100)
        time.tick()
        vi.setSystemTime(1150)
        time.tick()

        expect(time.delta).toBe(50)
        expect(time.elapsed).toBe(150)
    })

    it('emits a tick event on tick', () => {
        const time = new Time()
        const callback = vi.fn()

        time.on('tick', callback)
        time.tick()

        expect(callback).toHaveBeenCalledTimes(1)
    })
})
