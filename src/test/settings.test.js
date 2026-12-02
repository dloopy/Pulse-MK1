import {
  DEFAULTS, STORAGE_KEY, accentsFor, loadSettings, sanitize, saveSettings, setAccent, toggleGapBar,
} from '../state/settings'

const defaults = () => JSON.parse(JSON.stringify(DEFAULTS))

describe('sanitize', () => {
  it('returns the defaults for nothing at all', () => {
    expect(sanitize()).toEqual(defaults())
    expect(sanitize('junk')).toEqual(defaults())
  })
  it('keeps valid values', () => {
    const s = sanitize({ bpm: 96, meter: '7/8', per: 3, voice: 'kick', climb: { on: true, step: 2, every: 8, target: 140 } })
    expect(s).toMatchObject({ bpm: 96, meter: '7/8', per: 3, voice: 'kick', climb: { on: true, step: 2, every: 8, target: 140 } })
  })
  it('replaces anything out of range', () => {
    const s = sanitize({ bpm: 999, meter: '13/16', per: 0, swing: 10, voice: 'gong', level: -5, count: { on: true, bars: 9 } })
    expect(s).toMatchObject({ bpm: 120, meter: '4/4', per: 1, swing: 50, voice: 'click', level: 80, count: { on: true, bars: 1 } })
  })
  it('drops accent patterns that do not fit their meter', () => {
    const s = sanitize({ accents: { '4/4': [3, 0, 1, 2], '3/4': [3, 2], '5/4': [3, 2, 2, 9, 2] } })
    expect(s.accents).toEqual({ '4/4': [3, 0, 1, 2] })
  })
  it('keeps a valid gap cycle and replaces a broken one', () => {
    expect(sanitize({ gap: { on: true, bars: [true, false, false], drop: 30 } }).gap).toEqual({ on: true, bars: [true, false, false], drop: 30 })
    expect(sanitize({ gap: { bars: [true], drop: 500 } }).gap).toEqual(defaults().gap)
  })
  it('never comes back with sound or an input already on', () => {
    const s = sanitize({ tune: { on: true, mode: 'tone', tone: 3, a4: 442 }, pocket: { on: true, latency: 60, source: 'line' } })
    expect(s.tune).toEqual({ on: false, mode: 'tone', target: -1, tone: 3, a4: 442 })
    expect(s.pocket).toEqual({ on: false, latency: 60, source: 'line' })
  })
  it('keeps a known groove and input, and drops unknown ones', () => {
    expect(sanitize({ groove: { id: 'funk', click: true } }).groove).toEqual({ id: 'funk', click: true })
    expect(sanitize({ groove: { id: 'polka-metal' } }).groove).toEqual({ id: 'off', click: false })
    expect(sanitize({ input: { deviceId: 'abc123' } }).input).toEqual({ deviceId: 'abc123' })
    expect(sanitize({ input: { deviceId: 42 } }).input).toEqual({ deviceId: null })
  })
  it('a setup saved with the old Kit voice falls back to the click', () => {
    expect(sanitize({ voice: 'kit' }).voice).toBe('click')
  })
})

describe('storage', () => {
  beforeEach(() => localStorage.clear())

  it('loads defaults from an empty browser', () => expect(loadSettings()).toEqual(defaults()))
  it('saves and loads back', () => {
    const s = sanitize({ bpm: 88, meter: '6/8', gap: { on: true, bars: [false, true], drop: 20 } })
    saveSettings(s)
    expect(loadSettings()).toEqual(s)
  })
  it('survives corrupt saved data', () => {
    localStorage.setItem(STORAGE_KEY, 'not-json{{{')
    expect(loadSettings()).toEqual(defaults())
  })
  it('carries settings over from the first Pulse', () => {
    localStorage.setItem('pulse-mk1-state', JSON.stringify({
      bpm: 92, tsIdx: 2, subIdx: 4, vol: 60, soundIdx: 1, tr: { target: 150, step: 3, bars: 8 },
    }))
    expect(loadSettings()).toMatchObject({
      bpm: 92, meter: '6/8', per: 2, level: 60, voice: 'wood', climb: { on: false, step: 3, every: 8, target: 150 },
    })
  })
})

describe('accents', () => {
  it('uses the meter default until the player changes a beat', () => {
    const s = sanitize({ meter: '6/8' })
    expect(accentsFor(s)).toEqual([3, 2, 2, 3, 2, 2])
    const changed = setAccent(s, 3, 0)
    expect(accentsFor(changed)).toEqual([3, 2, 2, 0, 2, 2])
    expect(accentsFor(s)).toEqual([3, 2, 2, 3, 2, 2])
  })
  it('remembers a pattern per meter', () => {
    const edited = setAccent(sanitize({ meter: '4/4' }), 1, 1)
    expect(accentsFor({ ...edited, meter: '3/4' })).toEqual([3, 2, 2])
    expect(accentsFor(edited)).toEqual([3, 1, 2, 2])
  })
})

describe('gap bars', () => {
  it('a tapped bar switches between click and silence', () => {
    const s = sanitize()
    expect(toggleGapBar(s, 0).gap.bars).toEqual([true, false, true, true])
    expect(toggleGapBar(s, 3).gap.bars).toEqual([false, false, true, false])
    expect(s.gap.bars).toEqual([false, false, true, true])
  })
})
