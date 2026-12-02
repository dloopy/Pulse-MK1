import {
  ACCENT, METERS, NORMAL, SILENT, SOFT, articulation, centsFromNote, climbNext, climbSteps, divisionLabel,
  divisionName, getMeter, grouping, isGapBar, midiToHz, nearestNote, nextLevel, offsetFromGrid, pocketStats,
  resizeGap, shiftOffset, subGain, tapTempo, tempoMarking, tickOffsets, toneFrequency, tonePosition,
} from '../engine/music'

describe('meters', () => {
  it('every meter starts with an accent pattern as long as its bar', () => {
    for (const m of METERS) {
      expect(m.accents).toHaveLength(m.n)
      expect(m.accents[0]).toBe(ACCENT)
    }
  })
  it('falls back to 4/4 for an unknown meter', () => expect(getMeter('13/16').id).toBe('4/4'))
  it('a tapped beat cycles normal → accent → silent → ghost → normal', () => {
    expect(nextLevel(NORMAL)).toBe(ACCENT)
    expect(nextLevel(ACCENT)).toBe(SILENT)
    expect(nextLevel(SILENT)).toBe(SOFT)
    expect(nextLevel(SOFT)).toBe(NORMAL)
  })
  it('an accent on the first beat is the downbeat; elsewhere it is an accent', () => {
    expect(articulation(ACCENT, 0)).toBe('down')
    expect(articulation(ACCENT, 2)).toBe('accent')
    expect(articulation(NORMAL, 0)).toBe('beat')
    expect(articulation(SOFT, 1)).toBe('soft')
    expect(articulation(SILENT, 1)).toBeNull()
  })
  it('reads the groups a bar is felt in from its accents', () => {
    expect(grouping(getMeter('7/8').accents)).toEqual([2, 2, 3])
    expect(grouping(getMeter('4/4').accents)).toEqual([4])
    expect(grouping([2, 2, 3, 2, 2])).toEqual([2, 3])
  })
})

describe('tickOffsets', () => {
  it('spreads clicks evenly across the beat', () => {
    expect(tickOffsets(1)).toEqual([0])
    expect(tickOffsets(3)).toEqual([0, 1 / 3, 2 / 3])
    expect(tickOffsets(4)).toEqual([0, 0.25, 0.5, 0.75])
    expect(tickOffsets(6)).toHaveLength(6)
  })
  it('swing delays every second click of two and four', () => {
    expect(tickOffsets(2, 66)).toEqual([0, 0.66])
    expect(tickOffsets(4, 60)).toEqual([0, 0.3, 0.5, 0.8])
  })
  it('swing leaves triplets alone', () => expect(tickOffsets(3, 70)).toEqual(tickOffsets(3, 50)))
  it('keeps swing inside its range', () => expect(tickOffsets(2, 99)).toEqual([0, 0.75]))
})

describe('divisionLabel', () => {
  it('names the note value from the beat it divides', () => {
    expect(divisionLabel(1, 4)).toBe('1/4')
    expect(divisionLabel(2, 4)).toBe('1/8')
    expect(divisionLabel(3, 4)).toBe('1/8T')
    expect(divisionLabel(4, 4)).toBe('1/16')
    expect(divisionLabel(2, 8)).toBe('1/16')
  })
  it('says it in words too', () => {
    expect(divisionName(1, 4)).toBe('The beat alone')
    expect(divisionName(3, 4)).toBe('Eighth triplets')
    expect(divisionName(4, 8)).toBe('Thirty-second notes')
  })
})

describe('climb', () => {
  const climb = { on: true, step: 5, every: 4, target: 132 }
  it('steps towards the target and lands exactly on it', () => {
    expect(climbSteps(120, climb)).toEqual([120, 125, 130, 132])
  })
  it('climbs downwards when the target is slower', () => {
    expect(climbSteps(100, { ...climb, target: 92 })).toEqual([100, 95, 92])
  })
  it('is a single tempo when already at the target', () => {
    expect(climbSteps(132, climb)).toEqual([132])
    expect(climbNext(132, climb, 0)).toBe(132)
  })
})

describe('gap', () => {
  const gap = { on: true, bars: [false, false, true], drop: 0 }
  it('follows the cycle of bars', () => {
    expect([0, 1, 2, 3, 4, 5].map((bar) => isGapBar(bar, gap))).toEqual([false, false, true, false, false, true])
  })
  it('never silences a bar when switched off', () => expect(isGapBar(2, { ...gap, on: false })).toBe(false))
  it('keeps the chosen bars when the cycle changes length', () => {
    expect(resizeGap([false, true, true], 5)).toEqual([false, true, true, false, false])
    expect(resizeGap([false, true, true], 2)).toEqual([false, true])
  })
})

describe('tapTempo', () => {
  it('needs two taps', () => expect(tapTempo([1000])).toBeNull())
  it('averages the taps', () => expect(tapTempo([0, 500, 1000, 1500])).toBe(120))
  it('starts again after a long pause', () => expect(tapTempo([0, 500, 5000, 6000])).toBe(60))
  it('stays inside the tempo range', () => {
    expect(tapTempo([0, 100])).toBe(240)
    expect(tapTempo([0, 1990])).toBe(30)
  })
})

describe('tempo and drone', () => {
  it('names the tempo', () => {
    expect(tempoMarking(50)).toBe('Largo')
    expect(tempoMarking(120)).toBe('Allegro')
    expect(tempoMarking(240)).toBe('Prestissimo')
  })
  it('the reference tone starts on the low E; five semitones up is A', () => {
    expect(toneFrequency(0)).toBeCloseTo(82.41, 1)
    expect(toneFrequency(5)).toBeCloseTo(110, 1)
    expect(toneFrequency(5, 442)).toBeCloseTo(110.5, 1)
  })
  it('finds a tone note on the neck', () => {
    expect(tonePosition(0)).toMatchObject({ string: 'E', fret: 0 })
    expect(tonePosition(3)).toMatchObject({ string: 'E', fret: 3 })
    expect(tonePosition(5)).toMatchObject({ string: 'A', fret: 0 })
    expect(tonePosition(11)).toMatchObject({ string: 'D', fret: 1 })
  })
})

describe('tuner notes', () => {
  it('names the nearest note and how far off it is', () => {
    expect(nearestNote(41.203)).toMatchObject({ name: 'E', octave: 1 })
    expect(nearestNote(41.2034).cents).toBeCloseTo(0, 2)
    expect(nearestNote(55 * 2 ** (7 / 1200)).cents).toBeCloseTo(7, 6)
    expect(nearestNote(30.868)).toMatchObject({ name: 'B', octave: 0 })
    expect(nearestNote(466.16)).toMatchObject({ name: 'A♯', octave: 4 })
  })
  it('follows the tuning of A', () => {
    expect(nearestNote(442, 442).cents).toBeCloseTo(0, 6)
    expect(nearestNote(440, 442).cents).toBeCloseTo(-7.85, 1)
    expect(midiToHz(69, 432)).toBe(432)
  })
  it('measures against a chosen note in whichever octave it is played', () => {
    // E is four semitones above C. A slightly flat E an octave up is still measured against E.
    expect(centsFromNote(82.2, 4)).toMatchObject({ name: 'E', octave: 2 })
    expect(centsFromNote(82.2, 4).cents).toBeCloseTo(-4.35, 1)
    // A very flat F is still asked to be an E when E is the note wanted.
    expect(centsFromNote(43.0, 4).cents).toBeGreaterThan(50)
  })
})

describe('shift', () => {
  it('moves the click to a named part of the beat', () => {
    expect(shiftOffset(0)).toBe(0)
    expect(shiftOffset(1)).toBe(0.25)
    expect(shiftOffset(2)).toBeCloseTo(1 / 3, 9)
    expect(shiftOffset(3)).toBe(0.5)
    expect(shiftOffset(5)).toBe(0.75)
  })
  it('the and is the swung offbeat when there is swing', () => {
    expect(shiftOffset(3, 62)).toBe(0.62)
    expect(shiftOffset(1, 62)).toBe(0.25) // the others stay put
  })
  it('an unknown shift is no shift', () => expect(shiftOffset(99)).toBe(0))
})

describe('mix', () => {
  it('sets how loud the clicks between beats are', () => {
    expect(subGain(0)).toBe(0)
    expect(subGain(40)).toBe(1)                       // as the voices were designed
    expect(20 * Math.log10(subGain(100))).toBeCloseTo(8, 6) // level with the beat
    expect(subGain(20)).toBeLessThan(1)
  })
})

describe('pocket', () => {
  const grid = [1.0, 1.5, 2.0]
  it('measures a note against the nearest click', () => {
    expect(offsetFromGrid(grid, 1.512)).toBeCloseTo(0.012, 6)
    expect(offsetFromGrid(grid, 1.98)).toBeCloseTo(-0.02, 6)
  })
  it('ignores a note that belongs to no click', () => {
    expect(offsetFromGrid(grid, 1.25)).toBeNull()
    expect(offsetFromGrid([], 1)).toBeNull()
  })
  it('says where the notes sit and how tightly', () => {
    expect(pocketStats([])).toBeNull()
    const stats = pocketStats([10, 14, 6, 10])
    expect(stats.mean).toBe(10)
    expect(stats.spread).toBeCloseTo(2.83, 2)
    expect(stats.count).toBe(4)
  })
})
