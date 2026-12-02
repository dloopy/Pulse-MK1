import { KEYS, TEMPO, fieldRange, getKey, pocketSource, stepField } from '../state/params'
import { sanitize } from '../state/settings'
import { accumulate } from '../hooks/useRotary'
import { fitScale } from '../hooks/useStageScale'
import { GLYPHS, canStroke, strokeWidthOf } from '../components/StrokeNumber'

const base = sanitize()

describe('stepField', () => {
  it('moves the tempo and stops at its limits', () => {
    expect(stepField(base, TEMPO, 5).bpm).toBe(125)
    expect(stepField(base, TEMPO, 500).bpm).toBe(240)
    expect(stepField(base, TEMPO, -500).bpm).toBe(30)
  })
  it('returns the same object when nothing changes', () => {
    const top = { ...base, bpm: 240 }
    expect(stepField(top, TEMPO, 1)).toBe(top)
  })
  it('steps through meters and voices by name', () => {
    expect(stepField(base, getKey('meter').fields[0], 1).meter).toBe('5/4')
    expect(stepField(base, getKey('voice').fields[0], 1).voice).toBe('tone')
  })
  it('the climb step can be set from 1 to 20', () => {
    const step = getKey('climb').fields.find((f) => f.id === 'step')
    expect(stepField(base, step, -4).climb.step).toBe(1)
    expect(stepField(base, step, 100).climb.step).toBe(20)
  })
  it('the random drop moves ten at a time', () => {
    const drop = getKey('gap').fields.find((f) => f.id === 'drop')
    expect(stepField(base, drop, 2).gap.drop).toBe(20)
    expect(stepField(base, drop, 99).gap.drop).toBe(80)
  })
  it('a longer gap cycle keeps the bars already chosen', () => {
    const bars = getKey('gap').fields.find((f) => f.id === 'bars')
    expect(stepField(base, bars, 2).gap.bars).toEqual([false, false, true, true, false, false])
  })
})

describe('keys', () => {
  const runtime = { inputs: [{ deviceId: 'aaa', label: 'Scarlett 2i2 USB' }, { deviceId: 'bbb', label: 'MacBook Pro Microphone' }] }

  it('every field can read, show and write valid settings', () => {
    for (const key of KEYS) {
      for (const field of key.fields) {
        const { min, max } = fieldRange(field, base, runtime)
        const value = field.read(base, runtime)
        expect(value, `${key.id}.${field.id}`).toBeGreaterThanOrEqual(min)
        expect(value, `${key.id}.${field.id}`).toBeLessThanOrEqual(max)
        expect(typeof field.show(base, runtime).value).toBe('string')
        for (const v of [min, max]) {
          const next = field.write(base, v, runtime)
          expect(field.read(next, runtime), `${key.id}.${field.id}`).toBe(v)
          expect(sanitize(next)).toEqual(next)
        }
      }
    }
  })
  it('Groove offers only the grooves written for the meter, plus Follow and the plain click', () => {
    const beat = getKey('groove').fields[0]
    const names = (s) => Array.from({ length: fieldRange(beat, s).max + 1 }, (_, v) => beat.show(beat.write(s, v)).value)
    expect(names(base)).toContain('Funk')
    expect(names(base)[0]).toBe('Click')
    expect(names({ ...base, meter: '3/4' })).toEqual(['Click', 'Waltz', 'Jazz waltz', 'Follow'])
  })
  it('a groove from another meter steps aside when the meter changes', () => {
    const funk = { ...base, groove: { id: 'funk', click: false } }
    const beat = getKey('groove').fields[0]
    expect(beat.show(funk).value).toBe('Funk')
    expect(beat.show({ ...funk, meter: '7/8' }).value).toBe('Click')
    expect(beat.show({ ...funk, meter: '7/8' }).note).toMatch(/2 grooves in 7\/8/)
  })
  it('the tuner aims at Auto or a fixed note while listening, and picks the note to play in tone mode', () => {
    const note = getKey('tune').fields.find((f) => f.id === 'note')
    expect(fieldRange(note, base).min).toBe(-1)
    expect(note.show(base).value).toBe('Auto')
    const tone = { ...base, tune: { ...base.tune, mode: 'tone' } }
    expect(fieldRange(note, tone).min).toBe(0)
    expect(note.show(tone).value).toBe('A')
    expect(note.show(tone).note).toMatch(/Open A string · 110\.0 Hz/)
    expect(note.show({ ...tone, tune: { ...tone.tune, a4: 442 } }).note).toMatch(/110\.5 Hz/)
  })
  it('the input list is the system default plus whatever the browser offers', () => {
    const input = getKey('pocket').fields.find((f) => f.id === 'input')
    expect(fieldRange(input, base, runtime).max).toBe(2)
    const chosen = input.write(base, 1, runtime)
    expect(chosen.input.deviceId).toBe('aaa')
    expect(input.show(chosen, runtime).value).toBe('Scarlett 2i2 USB')
  })
  it('Pocket guesses a cable from an interface and a microphone from a built-in input', () => {
    expect(pocketSource(base, runtime)).toBe('mic') // the system default
    expect(pocketSource({ ...base, input: { deviceId: 'aaa' } }, runtime)).toBe('line')
    expect(pocketSource({ ...base, input: { deviceId: 'bbb' } }, runtime)).toBe('mic')
    expect(pocketSource({ ...base, input: { deviceId: 'bbb' }, pocket: { ...base.pocket, source: 'line' } }, runtime)).toBe('line')
  })
  it('a key with several settings names each one', () => {
    for (const key of KEYS) {
      if (key.fields.length > 1) for (const field of key.fields) expect(field.tab).toBeTruthy()
    }
  })
  it('dark keys switch their feature on and off without losing its settings', () => {
    for (const key of KEYS.filter((k) => k.isOn)) {
      expect(key.isOn(base)).toBe(false)
      const on = key.setOn(base, true)
      expect(key.isOn(on)).toBe(true)
      expect(key.setOn(on, false)).toEqual(base)
    }
  })
  it('each key has its own shortcut', () => {
    expect(new Set(KEYS.map((k) => k.shortcut)).size).toBe(KEYS.length)
  })
})

describe('wheel', () => {
  it('turns movement into whole steps and keeps the remainder', () => {
    expect(accumulate(0, 14, 6)).toEqual({ steps: 2, acc: 2 })
    expect(accumulate(2, -9, 6)).toEqual({ steps: -1, acc: -1 })
    expect(accumulate(0, 3, 6)).toEqual({ steps: 0, acc: 3 })
  })
})

describe('stage', () => {
  const size = { width: 400, height: 698, marginX: 12, marginY: 12, max: 1.3 }
  it('fits the device inside a phone', () => {
    const scale = fitScale(390, 664, size)
    expect(400 * scale).toBeLessThanOrEqual(390 - 24)
    expect(698 * scale).toBeLessThanOrEqual(664 - 24 + 0.001)
  })
  it('never grows past its maximum', () => expect(fitScale(3000, 2000, size)).toBe(1.3))
})

describe('numerals', () => {
  it('has a glyph for every digit', () => {
    for (const ch of '0123456789/') expect(GLYPHS[ch]).toBeDefined()
  })
  it('knows what it can draw', () => {
    expect(canStroke('12/8')).toBe(true)
    expect(canStroke('Off')).toBe(false)
  })
  it('measures a value', () => expect(strokeWidthOf('10', 100)).toBe(24 + 13 + 60))
})
