import { describe, expect, it } from 'vitest'
import { fieldsToLine, LineBuffer, mapPosition, mapPressure, parseLine, validPosition, type Calibration } from '../game/serialProtocol'

const C: Calibration = { positionTop: 30, positionBottom: 110, positionMaxValid: 2000, pressureRest: 0, pressureFull: 500, reversed: false }

describe('line buffer', () => {
    it('keeps a line cut between two chunks until its end comes', () => {
        const b = new LineBuffer()
        expect(b.push('type:alternative__key:sen')).toEqual([])
        expect(b.push('sor__pressure:12__position:66\r\ntype:re')).toEqual(['type:alternative__key:sensor__pressure:12__position:66'])
        expect(b.push('ady__controller:paf_controller\r\n')).toEqual(['type:ready__controller:paf_controller'])
    })
    it('splits several lines in one chunk and drops empty ones', () => {
        const b = new LineBuffer()
        expect(b.push('a 1 2\r\n\r\nb 3 4\n')).toEqual(['a 1 2', 'b 3 4'])
    })
    it('drops a line that never ends instead of growing forever', () => {
        const b = new LineBuffer(10)
        expect(b.push('x'.repeat(30))).toEqual([])
        expect(b.push('ok\n')).toEqual(['ok'])
    })
})

describe('parse line', () => {
    it('reads the ready handshake', () => {
        expect(parseLine('type:ready__controller:paf_controller')).toEqual({ kind: 'ready', controller: 'paf_controller' })
    })
    it('reads a sensor line', () => {
        expect(parseLine('type:alternative__key:sensor__pressure:312__position:66__velocity:-40__acceleration:120')).toEqual({
            kind: 'sensor', key: 'sensor', pressure: 312, position: 66, velocity: -40, acceleration: 120,
        })
    })
    it('leaves out a field with no number', () => {
        expect(parseLine('type:alternative__key:sensor__pressure:abc__position:70')).toEqual({
            kind: 'sensor', key: 'sensor', pressure: undefined, position: 70, velocity: undefined, acceleration: undefined,
        })
    })
    it('ignores a sensor line with neither pressure nor position', () => {
        expect(parseLine('type:alternative__key:sensor__velocity:3')).toBeNull()
    })
    it('ignores other message types and empty lines', () => {
        expect(parseLine('type:ping')).toBeNull()
        expect(parseLine('   ')).toBeNull()
    })
    it('still reads a prototype line of numbers', () => {
        expect(parseLine('66 312')).toEqual({ kind: 'numbers', values: [66, 312] })
    })
    it('passes the board messages through as text', () => {
        expect(parseLine('Sensor init failed')).toEqual({ kind: 'text', text: 'Sensor init failed' })
    })
})

describe('calibration', () => {
    it('maps the top of the tube to 0 and its bottom to 1', () => {
        expect(mapPosition(30, C)).toBe(0)
        expect(mapPosition(70, C)).toBe(0.5)
        expect(mapPosition(110, C)).toBe(1)
    })
    it('clamps outside the calibrated range', () => {
        expect(mapPosition(10, C)).toBe(0)
        expect(mapPosition(150, C)).toBe(1)
    })
    it('reverses the direction', () => {
        expect(mapPosition(50, { ...C, reversed: true })).toBe(0.75)
    })
    it('maps the pressure between rest and full', () => {
        expect(mapPressure(0, C)).toBe(0)
        expect(mapPressure(250, C)).toBe(0.5)
        expect(mapPressure(900, C)).toBe(1)
        expect(mapPressure(20, { ...C, pressureRest: 40 })).toBe(0)
    })
    it('treats 8190 (no target) as no reading', () => {
        expect(validPosition(8190, C)).toBe(false)
        expect(validPosition(66, C)).toBe(true)
        expect(validPosition(Number.NaN, C)).toBe(false)
    })
})

describe('cabinet fields', () => {
    it('puts the fields axis-api hands over back into the line the board sent', () => {
        const line = fieldsToLine({ key: 'sensor', pressure: '120', position: '64', velocity: '-3', acceleration: '0' })
        expect(line).toBe('type:alternative__key:sensor__pressure:120__position:64__velocity:-3__acceleration:0')
        expect(parseLine(line)).toEqual({ kind: 'sensor', key: 'sensor', pressure: 120, position: 64, velocity: -3, acceleration: 0 })
    })
})
