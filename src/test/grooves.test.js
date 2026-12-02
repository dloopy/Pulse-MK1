import { DRUMS, DRUM_NAMES, STROKES, renderDrum } from '../engine/drums'
import { exposure, peak } from '../engine/dsp'
import { FOLLOW, GROOVES, activeGroove, followBeat, getGroove, grooveBeat, groovesFor, hitKind, stepOffsets } from '../engine/grooves'
import { METERS, getMeter } from '../engine/music'

const SR = 48000

describe('grooves', () => {
  it('every groove is written for a meter Pulse has, with rows that fill whole bars', () => {
    for (const groove of GROOVES) {
      const meter = METERS.find((m) => m.id === groove.meter)
      expect(meter, groove.id).toBeDefined()
      const bar = meter.n * groove.grid
      const lengths = new Set(Object.values(groove.rows).map((row) => row.length))
      expect(lengths.size, `${groove.id}: rows of equal length`).toBe(1)
      expect([...lengths][0] % bar, `${groove.id}: whole bars`).toBe(0)
      for (const [drum, row] of Object.entries(groove.rows)) {
        expect(DRUMS[drum], `${groove.id}: ${drum}`).toBeDefined()
        expect(row).toMatch(/^[Xxo.]+$/)
      }
    }
  })

  it('every meter has a drummer: at least one written groove, and Follow', () => {
    for (const meter of METERS) {
      const list = groovesFor(meter.id)
      expect(list.length, meter.id).toBeGreaterThanOrEqual(2)
      expect(list[list.length - 1]).toBe(FOLLOW)
    }
  })

  it('ids and names are unique', () => {
    expect(new Set(GROOVES.map((g) => g.id)).size).toBe(GROOVES.length)
    expect(new Set(GROOVES.map((g) => g.label)).size).toBe(GROOVES.length)
  })

  it('a groove only plays in its own meter; Follow plays in any', () => {
    expect(activeGroove('rock', '4/4').id).toBe('rock')
    expect(activeGroove('rock', '3/4')).toBeNull()
    expect(activeGroove('follow', '7/8')).toBe(FOLLOW)
    expect(activeGroove('off', '4/4')).toBeNull()
  })

  it('reads a beat out of the rows', () => {
    const rock = getGroove('rock')
    const first = grooveBeat(rock, 0, 0, 4, 50)
    expect(first.map((s) => s.at)).toEqual([0, 0.25, 0.5, 0.75])
    expect(first[0].hits).toEqual([{ drum: 'hat', stroke: 'hard' }, { drum: 'kick', stroke: 'hard' }])
    expect(first[2].hits).toEqual([{ drum: 'hat', stroke: 'medium' }])
    expect(grooveBeat(rock, 0, 1, 4, 50)[0].hits.map((h) => h.drum)).toEqual(['hat', 'snare'])
  })

  it('a two-bar groove plays its second bar on the second bar', () => {
    const bossa = getGroove('bossa')
    const rimIn = (bar) => [0, 1, 2, 3].flatMap((beat) => grooveBeat(bossa, bar, beat, 4, 50).map((s, k) => (s.hits.some((h) => h.drum === 'rim') ? beat * 4 + k : null))).filter((v) => v !== null)
    expect(rimIn(0)).toEqual([0, 6, 12])
    expect(rimIn(1)).toEqual([4, 10])
    expect(rimIn(2)).toEqual(rimIn(0))
  })

  it('swing pushes the right steps late', () => {
    const rounded = (id, swing) => stepOffsets(getGroove(id), swing).map((v) => +v.toFixed(4))
    expect(rounded('rock', 66)).toEqual([0, 0.33, 0.66, 0.83])       // the offbeat eighth
    expect(rounded('funk', 60)).toEqual([0, 0.3, 0.5, 0.8])          // every second sixteenth
    expect(rounded('shuffle', 70)).toEqual([0, 0.3333, 0.6667])      // already swung
  })

  it('Follow turns the accents on the string into a beat', () => {
    const accents = getMeter('6/8').accents // 3 2 2 3 2 2
    const drums = accents.map((level, beat) => followBeat(level, beat, 1, 50)[0].hits.map((h) => h.drum))
    expect(drums).toEqual([['kick', 'hat'], ['hat'], ['hat'], ['snare', 'hat'], ['hat'], ['hat']])
    expect(followBeat(1, 2, 1, 50)[0].hits).toEqual([{ drum: 'snare', stroke: 'soft' }]) // a ghost note
    expect(followBeat(0, 2, 2, 50).map((s) => s.hits.length)).toEqual([0, 1])            // silent beat, hat after
  })

  it('draws a hit on the string by its heaviest drum', () => {
    expect(hitKind([{ drum: 'hat', stroke: 'hard' }, { drum: 'kick', stroke: 'hard' }])).toBe('down')
    expect(hitKind([{ drum: 'snare', stroke: 'hard' }])).toBe('accent')
    expect(hitKind([{ drum: 'snare', stroke: 'soft' }])).toBe('soft')
    expect(hitKind([{ drum: 'hat', stroke: 'medium' }])).toBe('sub')
  })
})

describe.each(DRUM_NAMES)('drum: %s', (name) => {
  const set = renderDrum(name, SR)

  it('never clips, and starts and ends in silence', () => {
    for (const stroke of STROKES) {
      const { data } = set[stroke]
      expect(data.every(Number.isFinite)).toBe(true)
      expect(peak(data)).toBeLessThanOrEqual(0.9)
      expect(Math.abs(data[0])).toBeLessThan(0.03)
      expect(Math.abs(data[data.length - 1])).toBeLessThan(0.001)
    }
  })

  it('a hard stroke is louder than a medium one, and a soft one much quieter', () => {
    const loud = (stroke) => exposure(set[stroke].data, SR)
    expect(loud('hard')).toBeGreaterThan(loud('medium') + 2)
    expect(loud('medium')).toBeGreaterThan(loud('soft') + 4)
  })

  it('lands on time', () => {
    for (const stroke of STROKES) expect(set[stroke].lead).toBeLessThan(0.02)
  })
})

describe('the kit as a whole', () => {
  it('the kick and snare sit above the cymbals', () => {
    const loud = (name) => exposure(renderDrum(name, SR).hard.data, SR)
    expect(loud('kick')).toBeGreaterThan(loud('hat') + 6)
    expect(loud('snare')).toBeGreaterThan(loud('hat') + 4)
    expect(loud('open')).toBeGreaterThan(loud('hat'))
  })
})
