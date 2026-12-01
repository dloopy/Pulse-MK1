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
const NOTE_NAMES = { 4: 'Quarter', 8: 'Eighth', 16: 'Sixteenth', 32: 'Thirty-second' }

// In words, for players who do not read "1/8T". `d` is what one beat is worth (4 = a quarter note).
export function divisionName(per, d) {
  switch (per) {
    case 1: return 'The beat alone'
    case 2: return `${NOTE_NAMES[d * 2]} notes`
    case 3: return `${NOTE_NAMES[d * 2]} triplets`
    case 4: return `${NOTE_NAMES[d * 4]} notes`
    case 5: return 'Quintuplets'
    case 6: return `${NOTE_NAMES[d * 4]} triplets`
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

// Where each click of a beat falls, as fractions of the beat. Swing pushes every second click late.
export function tickOffsets(per, swing = MIN_SWING) {
  const s = swingApplies(per) ? clamp(swing, MIN_SWING, MAX_SWING) / 100 : 0.5
  if (per === 2) return [0, s]
  if (per === 4) return [0, s / 2, 0.5, 0.5 + s / 2]
  return Array.from({ length: per }, (_, k) => k / per)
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

// ── Drone: a held reference note, one octave of the bass from low E ──────────
export const DRONE_NOTES = ['E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B', 'C', 'C♯', 'D', 'D♯']
const E2 = 82.4069
// `note` is 0–11, counted in semitones up from E.
export const droneFrequency = (note) => E2 * 2 ** (note / 12)

// Where the note sits on a four-string bass in standard tuning, staying in the first four frets.
const OPEN_STRINGS = [{ name: 'E', at: 0 }, { name: 'A', at: 5 }, { name: 'D', at: 10 }]
export function dronePosition(note) {
  const string = [...OPEN_STRINGS].reverse().find((s) => note >= s.at)
  return { string: string.name, stringIndex: OPEN_STRINGS.indexOf(string), fret: note - string.at }
}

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
