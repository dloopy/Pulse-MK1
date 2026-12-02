// The grooves: what the drummer plays. Each is written out the way a drum machine shows it, one
// row per drum and one character per step: X a hard stroke, x a medium one, o a soft one, . a rest.
//
// `grid` is steps per beat (4 = sixteenths, 3 = triplets). `swing` says which steps the Swing setting
// pushes late: 8 for the offbeat eighth, 16 for every second sixteenth, absent for grooves that are
// written swung. A groove may run over two bars.
import { ACCENT, NORMAL, SOFT, tickOffsets } from './music'

const STROKE_OF = { X: 'hard', x: 'medium', o: 'soft' }

// A groove that needs no writing: it plays whatever accents the player has set on the string.
// Kick on an accented one, snare on other accents, a ghost stroke on soft beats, hi-hat on the rest
// and on the clicks in between.
export const FOLLOW = { id: 'follow', label: 'Follow', follows: true }

export const GROOVES = [
  // ── 4/4 ──
  { id: 'rock', label: 'Rock', meter: '4/4', grid: 4, swing: 8, rows: {
    hat:   'X.x.X.x.X.x.X.x.',
    snare: '....X.......X...',
    kick:  'X.......X.X.....' } },
  { id: 'sixteen', label: '16 Beat', meter: '4/4', grid: 4, swing: 16, rows: {
    hat:   'XoxoXoxoXoxoXoxo',
    snare: '....X.......X...',
    kick:  'X..x....X.X.....' } },
  { id: 'funk', label: 'Funk', meter: '4/4', grid: 4, swing: 16, rows: {
    hat:   'x.x.x.x.x.x.x...',
    open:  '..............x.',
    snare: '....X..o.o..X..o',
    kick:  'X..X......X..X..' } },
  { id: 'disco', label: 'Disco', meter: '4/4', grid: 4, swing: 16, rows: {
    hat:   'x...x...x...x...',
    open:  '..x...x...x...x.',
    snare: '....X.......X...',
    kick:  'X...X...X...X...' } },
  { id: 'motown', label: 'Motown', meter: '4/4', grid: 4, swing: 8, rows: {
    hat:   'x.x.x.x.x.x.x.x.',
    snare: 'X...X...X...X...',
    kick:  'X.......X.x.....' } },
  { id: 'hiphop', label: 'Hip-hop', meter: '4/4', grid: 4, swing: 16, rows: {
    hat:   'x.x.x.x.x.x.x.x.',
    clap:  '....X.......X...',
    snare: '....x.......x...',
    kick:  'X......X..X.....' } },
  { id: 'halftime', label: 'Half-time', meter: '4/4', grid: 4, swing: 16, rows: {
    hat:   'X.x.X.x.X.x.X.x.',
    snare: '........X.......',
    kick:  'X.........x.....' } },
  { id: 'ballad', label: 'Ballad', meter: '4/4', grid: 4, swing: 8, rows: {
    hat:   'x.x.x.x.x.x.x.x.',
    rim:   '....X.......X...',
    kick:  'X.......X.x.....' } },
  { id: 'reggae', label: 'Reggae', meter: '4/4', grid: 4, swing: 16, rows: {
    hat:   'o.X.o.X.o.X.o.X.',
    rim:   '........X.......',
    kick:  '........X.......' } },
  { id: 'shuffle', label: 'Shuffle', meter: '4/4', grid: 3, rows: {
    hat:   'X.xX.xX.xX.x',
    snare: '...X.....X..',
    kick:  'X.....X....x' } },
  { id: 'blues', label: 'Slow blues', meter: '4/4', grid: 3, rows: {
    hat:   'XxxXxxXxxXxx',
    snare: '...X.....X..',
    kick:  'X.....X.....' } },
  { id: 'jazz', label: 'Jazz', meter: '4/4', grid: 3, rows: {
    ride:  'X..X.xX..X.x',
    pedal: '...x.....x..',
    kick:  'o..o..o..o..' } },
  { id: 'bossa', label: 'Bossa nova', meter: '4/4', grid: 4, swing: 16, rows: {
    hat:   'x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.',
    rim:   'X.....X.....X.......X.....X.....',
    kick:  'X.....x.X.....x.X.....x.X.....x.' } },
  { id: 'samba', label: 'Samba', meter: '4/4', grid: 4, swing: 16, rows: {
    shaker: 'XoxXXoxXXoxXXoxX',
    rim:    'X..X..X...X.X...',
    kick:   'X..xX..xX..xX..x' } },
  { id: 'clave', label: 'Son clave', meter: '4/4', grid: 4, swing: 16, rows: {
    clave:  'X..X..X...X.X...',
    cow:    'x...x...x...x...',
    shaker: 'xoxoxoxoxoxoxoxo',
    kick:   'X.....x.X.....x.' } },

  // ── Other meters ──
  { id: 'two', label: 'Two-beat', meter: '2/4', grid: 4, swing: 8, rows: {
    hat:   'x.x.x.x.',
    snare: '..X...X.',
    kick:  'X...X...' } },
  { id: 'march', label: 'March', meter: '2/4', grid: 4, swing: 16, rows: {
    snare: 'X.o.X.oo',
    kick:  'X...X...' } },
  { id: 'waltz', label: 'Waltz', meter: '3/4', grid: 4, swing: 8, rows: {
    hat:   '....x...x...',
    rim:   '....x...x...',
    kick:  'X...........' } },
  { id: 'jazzwaltz', label: 'Jazz waltz', meter: '3/4', grid: 3, rows: {
    ride:  'X..X.xX..',
    pedal: '...x.....',
    kick:  'o........' } },
  { id: 'five', label: 'Five', meter: '5/4', grid: 4, swing: 8, rows: {
    hat:   'X.x.X.x.X.x.X.x.X.x.',
    snare: '........X.......X...',
    kick:  'X.....x.....X.......' } },
  { id: 'jazzfive', label: 'Jazz five', meter: '5/4', grid: 3, rows: {
    ride:  'X..X.xX..X.xX..',
    pedal: '...x........x..',
    kick:  'o........o.....' } },
  { id: 'six', label: 'Six', meter: '6/4', grid: 2, swing: 8, rows: {
    hat:   'XxXxXxXxXxXx',
    snare: '....X.....X.',
    kick:  'X.....X.x...' } },
  { id: 'seven', label: 'Seven', meter: '7/4', grid: 2, swing: 8, rows: {
    hat:   'XxXxXxXxXxXxXx',
    snare: '..X...X...X.X.',
    kick:  'X...X...X.....' } },
  { id: 'sixeight', label: '6/8 ballad', meter: '6/8', grid: 1, rows: {
    hat:   'XxxXxx',
    snare: '...X..',
    kick:  'X....x' } },
  { id: 'afro6', label: 'Afro 6/8', meter: '6/8', grid: 1, rows: {
    cow:    'X.X.XX.X.X.X',
    shaker: 'xoxxoxxoxxox',
    rim:    '...x.....x..',
    kick:   'X.....X.....' } },
  { id: 'seven8', label: '7/8', meter: '7/8', grid: 1, rows: {
    hat:   'XxXxXxx',
    snare: '..X...X',
    kick:  'X...X..' } },
  { id: 'nine8', label: '9/8', meter: '9/8', grid: 1, rows: {
    hat:   'XxxXxxXxx',
    snare: '...X..X..',
    kick:  'X.......x' } },
  { id: 'blues12', label: '12/8 blues', meter: '12/8', grid: 1, rows: {
    hat:   'XxxXxxXxxXxx',
    snare: '...X.....X..',
    kick:  'X.....X....x' } },
  { id: 'afro12', label: 'Afro 12/8', meter: '12/8', grid: 1, rows: {
    cow:    'X.X.XX.X.X.X',
    shaker: 'xoxxoxxoxxox',
    rim:    '...x.....x..',
    kick:   'X..x..X..x..' } },
]

export const getGroove = (id) => (id === FOLLOW.id ? FOLLOW : GROOVES.find((g) => g.id === id) ?? null)

// The grooves that can be played in a meter: the written ones, then Follow, which fits any.
export const groovesFor = (meterId) => [...GROOVES.filter((g) => g.meter === meterId), FOLLOW]

// The groove in force: the chosen one if it fits the meter, otherwise none (the click plays).
export function activeGroove(grooveId, meterId) {
  const groove = getGroove(grooveId)
  if (!groove) return null
  return groove.follows || groove.meter === meterId ? groove : null
}

// Where each step of a beat falls, as fractions of the beat, with the swing applied.
export function stepOffsets(groove, swing) {
  const s = swing / 100
  if (groove.grid === 4 && groove.swing === 16) return [0, s / 2, 0.5, 0.5 + s / 2]
  if (groove.grid === 4 && groove.swing === 8) return [0, s / 2, s, s + (1 - s) / 2]
  if (groove.grid === 2 && groove.swing === 8) return [0, s]
  return Array.from({ length: groove.grid }, (_, k) => k / groove.grid)
}

// What a written groove plays in one beat: [{ at, hits: [{ drum, stroke }] }], one entry per step.
export function grooveBeat(groove, bar, beat, beatsPerBar, swing) {
  const perBar = beatsPerBar * groove.grid
  const length = Object.values(groove.rows)[0].length
  const start = ((bar * perBar) % length) + beat * groove.grid
  return stepOffsets(groove, swing).map((at, k) => {
    const hits = []
    for (const [drum, row] of Object.entries(groove.rows)) {
      const stroke = STROKE_OF[row[(start + k) % length]]
      if (stroke) hits.push({ drum, stroke })
    }
    return { at, hits }
  })
}

// What Follow plays in one beat, from the player's own accents and division.
export function followBeat(level, beat, per, swing) {
  return tickOffsets(per, swing).map((at, k) => {
    if (k > 0) return { at, hits: [{ drum: 'hat', stroke: 'soft' }] }
    if (level === ACCENT) {
      return { at, hits: [{ drum: beat === 0 ? 'kick' : 'snare', stroke: 'hard' }, { drum: 'hat', stroke: 'medium' }] }
    }
    if (level === NORMAL) return { at, hits: [{ drum: 'hat', stroke: 'hard' }] }
    if (level === SOFT) return { at, hits: [{ drum: 'snare', stroke: 'soft' }] }
    return { at, hits: [] }
  })
}

// How a set of drum hits is drawn on the string: the kick plucks hardest, cymbals barely.
const WEIGHT = { kick: 'down', snare: 'accent', clap: 'accent', rim: 'beat', cow: 'beat', clave: 'beat', bell: 'beat' }
const ORDER = ['down', 'accent', 'beat', 'sub']
export function hitKind(hits) {
  let best = 'sub'
  for (const { drum, stroke } of hits) {
    const kind = stroke === 'soft' ? 'soft' : WEIGHT[drum] ?? 'sub'
    if (kind === 'soft') { if (best === 'sub') best = 'soft'; continue }
    if (best === 'soft' || ORDER.indexOf(kind) < ORDER.indexOf(best)) best = kind
  }
  return best
}
