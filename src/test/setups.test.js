import { sanitize } from '../state/settings'
import { FACTORY, SETUP_COUNT, STORAGE_KEY, applySetup, describeSetup, loadSetups, matchesSetup, saveSetups, toSetup } from '../state/setups'

const base = sanitize()

describe('setups', () => {
  beforeEach(() => localStorage.clear())

  it('there are always five, filled from the factory until the player stores their own', () => {
    expect(loadSetups()).toHaveLength(SETUP_COUNT)
    expect(loadSetups()).toEqual(FACTORY)
  })

  it('every factory setup is valid and says what it is', () => {
    expect(FACTORY.map(describeSetup)).toEqual([
      'Rock · 104', 'Funk · 96', 'Jazz · 132', 'Hi-hat · 120', 'Wood · 90',
    ])
    for (const setup of FACTORY) expect(toSetup(sanitize(setup))).toEqual(setup)
  })

  it('a setup holds the music and leaves the room alone', () => {
    const playing = { ...base, level: 35, finish: 'black', input: { deviceId: 'abc' }, tune: { ...base.tune, on: true, mode: 'tone', a4: 442 } }
    const recalled = applySetup(playing, FACTORY[1])
    expect(recalled).toMatchObject({ bpm: 96, groove: { id: 'funk', click: false }, swing: 54 })
    expect(recalled).toMatchObject({ level: 35, finish: 'black', input: { deviceId: 'abc' } })
    expect(recalled.tune).toEqual(playing.tune) // a tone that was playing carries on
    expect(toSetup(playing)).not.toHaveProperty('level')
    expect(toSetup(playing)).not.toHaveProperty('tune')
  })

  it('storing copies the settings, so later changes do not leak into the setup', () => {
    const live = sanitize({ accents: { '4/4': [3, 1, 2, 0] } })
    const setup = toSetup(live)
    live.accents['4/4'][0] = 0
    expect(setup.accents['4/4']).toEqual([3, 1, 2, 0])
  })

  it('knows when the settings are exactly a setup, whatever order they were written in', () => {
    const recalled = applySetup(base, FACTORY[0])
    expect(matchesSetup(recalled, FACTORY[0])).toBe(true)
    expect(matchesSetup({ ...recalled, bpm: 105 }, FACTORY[0])).toBe(false)
    expect(matchesSetup({ ...recalled, level: 10 }, FACTORY[0])).toBe(true) // volume is not part of it
    const reordered = { ...recalled, gap: { drop: recalled.gap.drop, bars: recalled.gap.bars, on: recalled.gap.on } }
    expect(matchesSetup(reordered, FACTORY[0])).toBe(true)
    expect(matchesSetup(recalled, null)).toBe(false)
  })

  it("saves and loads the player's own, keeping the factory in slots never stored", () => {
    const mine = toSetup(sanitize({ bpm: 77, meter: '7/8', shift: 3 }))
    const setups = [...FACTORY]
    setups[2] = mine
    saveSetups(setups)
    expect(loadSetups()[2]).toEqual(mine)
    expect(loadSetups()[0]).toEqual(FACTORY[0])
    expect(describeSetup(mine)).toBe('Click · 7/8 · 77')
  })

  it('survives corrupt or outdated saved data', () => {
    localStorage.setItem(STORAGE_KEY, 'not-json{{{')
    expect(loadSetups()).toEqual(FACTORY)
    localStorage.setItem(STORAGE_KEY, JSON.stringify([{ bpm: 9999, voice: 'gong' }, null, 'junk']))
    const loaded = loadSetups()
    expect(loaded[0]).toMatchObject({ bpm: 120, voice: 'click' })
    expect(loaded.slice(1)).toEqual(FACTORY.slice(1))
  })
})
