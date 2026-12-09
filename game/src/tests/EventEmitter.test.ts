import { describe, expect, it, vi } from 'vitest'
import EventEmitter from '../utils/EventEmitter'

describe('EventEmitter', () => {
    it('calls the callback on trigger, passing args through', () => {
        const emitter = new EventEmitter()
        const callback = vi.fn()

        emitter.on('foo', callback)
        emitter.trigger('foo', [1, 2])

        expect(callback).toHaveBeenCalledWith(1, 2)
    })

    it('does not throw when triggering an unregistered event', () => {
        const emitter = new EventEmitter()

        expect(emitter.trigger('missing')).toBeNull()
    })

    it('calls every callback registered on the same event, in order', () => {
        const emitter = new EventEmitter()
        const calls: number[] = []

        emitter.on('foo', () => calls.push(1))
        emitter.on('foo', () => calls.push(2))
        emitter.trigger('foo')

        expect(calls).toEqual([1, 2])
    })

    it('registers one callback under every space-separated name', () => {
        const emitter = new EventEmitter()
        const callback = vi.fn()

        emitter.on('foo bar', callback)
        emitter.trigger('foo')
        emitter.trigger('bar')

        expect(callback).toHaveBeenCalledTimes(2)
    })

    it('fires a namespaced listener both for its own namespace and the base trigger', () => {
        const emitter = new EventEmitter()
        const callback = vi.fn()

        emitter.on('foo.ns', callback)
        emitter.trigger('foo.ns')
        emitter.trigger('foo')

        expect(callback).toHaveBeenCalledTimes(2)
    })

    it('off with a namespaced name removes only that namespace, leaving the base listener', () => {
        const emitter = new EventEmitter()
        const nsCallback = vi.fn()
        const baseCallback = vi.fn()

        emitter.on('foo.ns', nsCallback)
        emitter.on('foo', baseCallback)
        emitter.off('foo.ns')
        emitter.trigger('foo')

        expect(nsCallback).not.toHaveBeenCalled()
        expect(baseCallback).toHaveBeenCalledTimes(1)
    })

    it('off with just a namespace removes every listener under it', () => {
        const emitter = new EventEmitter()
        const callback = vi.fn()

        emitter.on('foo.ns', callback)
        emitter.on('bar.ns', callback)
        emitter.off('.ns')
        emitter.trigger('foo')
        emitter.trigger('bar')

        expect(callback).not.toHaveBeenCalled()
    })

    it('returns this from on/off so calls can be chained', () => {
        const emitter = new EventEmitter()

        expect(emitter.on('foo', vi.fn())).toBe(emitter)
        expect(emitter.off('foo')).toBe(emitter)
    })

    it('warns and returns this instead of throwing on bad input', () => {
        const emitter = new EventEmitter()
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

        // @ts-expect-error exercising the runtime guard against a missing callback
        expect(emitter.on('foo', undefined)).toBe(emitter)
        expect(emitter.on('', vi.fn())).toBe(emitter)
        expect(warn).toHaveBeenCalled()

        warn.mockRestore()
    })
})
