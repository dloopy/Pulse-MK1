// Pure musical rules: no audio, no DOM. Everything the scheduler and the screen need to agree on.

export const MIN_BPM = 30
export const MAX_BPM = 240

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
export const clampBpm = (v) => clamp(Math.round(v), MIN_BPM, MAX_BPM)

// How hard one beat is played.
export const SILENT = 0
export const SOFT = 1    // a ghost note
export const NORMAL = 2
export const ACCENT = 3

// `accents` is the pattern a meter starts with: it marks the groups a bassist would feel (3+2, 2+2+3…).
export const METERS = [
  { id: '2/4',  n: 2,  d: 4, accents: [3, 2] },
  { id: '3/4',  n: 3,  d: 4, accents: [3, 2, 2] },
  { id: '4/4',  n: 4,  d: 4, accents: [3, 2, 2, 2] },
  { id: '5/4',  n: 5,  d: 4, accents: [3, 2, 2, 3, 2] },
  { id: '6/4',  n: 6,  d: 4, accents: [3, 2, 2, 3, 2, 2] },
  { id: '7/4',  n: 7,  d: 4, accents: [3, 2, 2, 2, 3, 2, 2] },
  { id: '6/8',  n: 6,  d: 8, accents: [3, 2, 2, 3, 2, 2] },
  { id: '7/8',  n: 7,  d: 8, accents: [3, 2, 3, 2, 3, 2, 2] },
  { id: '9/8',  n: 9,  d: 8, accents: [3, 2, 2, 3, 2, 2, 3, 2, 2] },
  { id: '12/8', n: 12, d: 8, accents: [3, 2, 2, 3, 2, 2, 3, 2, 2, 3, 2, 2] },
]

export const DEFAULT_METER = '4/4'
export const getMeter = (id) => METERS.find((m) => m.id === id) ?? METERS.find((m) => m.id === DEFAULT_METER)

// A tapped beat steps up through the levels and wraps: normal → accent → silent → ghost → normal.
export const nextLevel = (level) => (level + 1) % 4

// Which articulation of the voice a beat plays. An accent on the first beat is the downbeat.
export function articulation(level, beat) {
  if (level === ACCENT) return beat === 0 ? 'down' : 'accent'
  if (level === NORMAL) return 'beat'
  if (level === SOFT) return 'soft'
  return null
}

// How the accents split the bar into groups: [3, 2, 2] for a 7/8 felt as 3+2+2.
export function grouping(accents) {
  const groups = []
  accents.forEach((level, beat) => {
    if (beat === 0 || level === ACCENT) groups.push(1)
    else groups[groups.length - 1] += 1
  })
  return groups
}

// ── Division: how many clicks share one beat ─────────────────────────────────
export const MIN_PER = 1
export const MAX_PER = 6
const NOTE_VALUES = { 4: 'Quarter', 8: 'Eighth', 16: 'Sixteenth', 32: 'Thirty-second' }

// In words, for players who do not read "1/8T". `d` is what one beat is worth (4 = a quarter note).
export function divisionName(per, d) {
  switch (per) {
    case 1: return 'The beat alone'
    case 2: return `${NOTE_VALUES[d * 2]} notes`
    case 3: return `${NOTE_VALUES[d * 2]} triplets`
    case 4: return `${NOTE_VALUES[d * 4]} notes`
    case 5: return 'Quintuplets'
    case 6: return `${NOTE_VALUES[d * 4]} triplets`
    default: return ''
  }
}

// The note value a player would call it, given what the beat itself is worth.
export function divisionLabel(per, d) {
  switch (per) {
    case 1: return `1/${d}`
    case 2: return `1/${d * 2}`
    case 3: return `1/${d * 2}T`
    case 4: return `1/${d * 4}`
    case 5: return 'Quint'
    case 6: return `1/${d * 4}T`
    default: return ''
  }
}

export const MIN_SWING = 50
export const MAX_SWING = 75
export const swingApplies = (per) => per === 2 || per === 4

// How loud the clicks between beats are, set by Mix (0–100). At 40 they sit where the voices were
// designed, 8 dB under a beat; at 100 they are as loud as the beat; at 0 they are silent.
export const DEFAULT_MIX = 40
export function subGain(mix) {
  if (mix <= 0) return 0
  return 10 ** ((8 * (mix - DEFAULT_MIX)) / (100 - DEFAULT_MIX) / 20)
}

// Where each click of a beat falls, as fractions of the beat. Swing pushes every second click late.
export function tickOffsets(per, swing = MIN_SWING) {
  const s = swingApplies(per) ? clamp(swing, MIN_SWING, MAX_SWING) / 100 : 0.5
  if (per === 2) return [0, s]
  if (per === 4) return [0, s / 2, 0.5, 0.5 + s / 2]
  return Array.from({ length: per }, (_, k) => k / per)
}

// ── Shift: the click moved off the beat ──────────────────────────────────────
// A classic way to own the time: the click sounds on the "and", or on the last triplet, and the player
// supplies the beat. Listed in the order they fall within the beat.
export const SHIFTS = [
  { at: 0,     name: 'On the beat',    short: '' },
  { at: 1 / 4, name: 'The e',          short: 'e' },
  { at: 1 / 3, name: 'Second triplet', short: 'trip 2' },
  { at: 1 / 2, name: 'The and',        short: 'and' },
  { at: 2 / 3, name: 'Third triplet',  short: 'trip 3' },
  { at: 3 / 4, name: 'The a',          short: 'a' },
]

// How far into the beat the click is moved, as a fraction of the beat. The "and" follows the swing,
// so with swing on it is the swung offbeat that sounds.
export function shiftOffset(shift, swing = MIN_SWING) {
  const { at } = SHIFTS[shift] ?? SHIFTS[0]
  return at === 0.5 ? clamp(swing, MIN_SWING, MAX_SWING) / 100 : at
}

// ── Climb: the tempo steps towards a target every few bars ───────────────────
export const climbDirection = (from, target) => Math.sign(target - from)

export function climbNext(live, climb, dir) {
  if (dir === 0) return live
  const next = live + dir * climb.step
  return dir > 0 ? Math.min(next, climb.target) : Math.max(next, climb.target)
}

// Every tempo the climb will pass through, start and target included.
export function climbSteps(from, climb) {
  const dir = climbDirection(from, climb.target)
  const steps = [from]
  while (dir !== 0 && steps[steps.length - 1] !== climb.target) {
    steps.push(climbNext(steps[steps.length - 1], climb, dir))
  }
  return steps
}

// ── Gap: some bars of the cycle are silent, to test your own time ───────────
export const MIN_GAP_BARS = 2
export const MAX_GAP_BARS = 8
export const MAX_DROP = 80

// `gap.bars` is the cycle: true marks a silent bar.
export function isGapBar(bar, gap) {
  return gap.on && gap.bars[bar % gap.bars.length] === true
}

// Change the length of the cycle, keeping the bars already chosen. New bars start with the click on.
export function resizeGap(bars, length) {
  return Array.from({ length }, (_, i) => bars[i] ?? false)
}

// ── Tempo ────────────────────────────────────────────────────────────────────
const MARKINGS = [
  [60, 'Largo'], [66, 'Larghetto'], [76, 'Adagio'], [108, 'Andante'], [120, 'Moderato'],
  [156, 'Allegro'], [176, 'Vivace'], [200, 'Presto'], [Infinity, 'Prestissimo'],
]
export const tempoMarking = (bpm) => MARKINGS.find(([limit]) => bpm < limit)[1]

// Tempo from a run of taps (ms timestamps). A pause longer than `gapMs` starts a new run.
export function tapTempo(times, gapMs = 2000, window = 6) {
  let run = []
  for (const t of times) {
    if (run.length && t - run[run.length - 1] > gapMs) run = []
    run.push(t)
  }
  run = run.slice(-window)
  if (run.length < 2) return null
  const avg = (run[run.length - 1] - run[0]) / (run.length - 1)
  return clampBpm(60000 / avg)
}

// ── Pitch: the tuner and its reference tone ─────────────────────────────────
export const MIN_A4 = 430
export const MAX_A4 = 450
export const DEFAULT_A4 = 440
export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const A4_MIDI = 69

export const midiToHz = (midi, a4 = DEFAULT_A4) => a4 * 2 ** ((midi - A4_MIDI) / 12)

// The note a frequency is nearest to, and how far from it in cents (positive = sharp).
export function nearestNote(hz, a4 = DEFAULT_A4) {
  const exact = A4_MIDI + 12 * Math.log2(hz / a4)
  const midi = Math.round(exact)
  return { midi, name: NOTE_NAMES[((midi % 12) + 12) % 12], octave: Math.floor(midi / 12) - 1, cents: (exact - midi) * 100 }
}

// How far a frequency is from a chosen note name, whichever octave it is played in.
// `pitchClass` counts semitones up from C.
export function centsFromNote(hz, pitchClass, a4 = DEFAULT_A4) {
  const exact = A4_MIDI + 12 * Math.log2(hz / a4)
  const midi = pitchClass + 12 * Math.round((exact - pitchClass) / 12)
  return { midi, name: NOTE_NAMES[pitchClass], octave: Math.floor(midi / 12) - 1, cents: (exact - midi) * 100 }
}

// The reference tone covers one octave of the bass from low E. `note` is 0–11, in semitones up from E.
export const TONE_NOTES = ['E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B', 'C', 'C♯', 'D', 'D♯']
const E2_MIDI = 40
export const toneFrequency = (note, a4 = DEFAULT_A4) => midiToHz(E2_MIDI + note, a4)

// Where a tone note sits on a four-string bass in standard tuning, staying in the first four frets.
const OPEN_STRINGS = [{ name: 'E', at: 0 }, { name: 'A', at: 5 }, { name: 'D', at: 10 }]
export function tonePosition(note) {
  const string = [...OPEN_STRINGS].reverse().find((s) => note >= s.at)
  return { string: string.name, stringIndex: OPEN_STRINGS.indexOf(string), fret: note - string.at }
}

// The open strings a bass is tuned to, lowest first, with a fifth string below and a sixth above.
export const BASS_STRINGS = [
  { name: 'B', midi: 23 }, { name: 'E', midi: 28 }, { name: 'A', midi: 33 },
  { name: 'D', midi: 38 }, { name: 'G', midi: 43 }, { name: 'C', midi: 48 },
]

// ── Pocket: how far from the click the player's notes land ──────────────────
// The offset of a note at time `t` from the nearest of `times` (sorted, seconds). Null if none are near.
export function offsetFromGrid(times, t, maxSec = 0.12) {
  let best = null
  for (const time of times) {
    const d = t - time
    if (best === null || Math.abs(d) < Math.abs(best)) best = d
  }
  return best !== null && Math.abs(best) <= maxSec ? best : null
}

// Where the notes sit on average (ms, positive = late) and how tightly they cluster around that.
export function pocketStats(offsetsMs) {
  if (offsetsMs.length === 0) return null
  const mean = offsetsMs.reduce((a, b) => a + b, 0) / offsetsMs.length
  const variance = offsetsMs.reduce((a, b) => a + (b - mean) ** 2, 0) / offsetsMs.length
  return { mean, spread: Math.sqrt(variance), count: offsetsMs.length }
}
