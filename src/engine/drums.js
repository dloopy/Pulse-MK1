// The drum kit behind the grooves: twelve instruments, each a synthesis recipe in the manner of the
// classic drum machines, rendered once into buffers like the click voices. Every instrument has three
// strokes (hard, medium, soft) that differ in tone as well as level, as a drummer's do.
import { addNoise, addPartial, addSquare, applyEnvelope, biquad, filterInPlace, saturate, seeded } from './dsp'
import { TARGET_DB, bell, buf, clave, finishSound, hatLayer, kickLayer, rim, shaker } from './voices'

export const STROKES = ['hard', 'medium', 'soft']
const STROKE_DB = { hard: 0, medium: -5, soft: -12 }
// The click voices take an articulation name; a stroke borrows the nearest one.
const AS_KIND = { hard: 'accent', medium: 'beat', soft: 'soft' }
const pick = (stroke, values) => values[STROKES.indexOf(stroke)]

function kick(sr, stroke, rand) {
  return kickLayer(sr, 0.8, rand, {
    from: pick(stroke, [185, 165, 140]), to: pick(stroke, [47, 49, 52]), fall: pick(stroke, [0.03, 0.027, 0.023]),
    tau: pick(stroke, [0.13, 0.11, 0.07]), drive: pick(stroke, [2.4, 2.0, 1.3]), tick: pick(stroke, [0.42, 0.32, 0.12]),
  })
}

// A snare: two shell notes that drop in pitch, the hiss of the wires, and a crack on the front.
// A soft stroke is nearly all wires: the ghost note.
function snare(sr, stroke, rand) {
  const out = buf(sr, 0.4)
  const body = pick(stroke, [1, 0.85, 0.45])
  addPartial(out, sr, { freq: 188, amp: 0.8 * body, tau: 0.055, bend: 0.3, bendTau: 0.008 })
  addPartial(out, sr, { freq: 334, amp: 0.42 * body, tau: 0.035, bend: 0.2, bendTau: 0.006 })
  addNoise(out, sr, rand, { amp: pick(stroke, [0.8, 0.7, 0.5]), tau: pick(stroke, [0.085, 0.07, 0.045]), filters: [['highpass', 1300, 0.7], ['lowpass', 9500, 0.7]] })
  addNoise(out, sr, rand, { amp: pick(stroke, [0.65, 0.45, 0.12]), tau: 0.004, filters: [['highpass', 3000, 0.7]] })
  return saturate(out, pick(stroke, [1.5, 1.3, 1.0]))
}

// A handclap: three quick bursts and a tail, the way several hands never land together.
function clap(sr, stroke, rand) {
  const out = buf(sr, 0.4)
  const band = [['bandpass', 1250, 1.4], ['highpass', 600, 0.7]]
  for (const at of [0, 0.011, 0.022]) addNoise(out, sr, rand, { amp: 0.8, tau: 0.006, at, filters: band })
  addNoise(out, sr, rand, { amp: 0.7, tau: pick(stroke, [0.09, 0.07, 0.05]), at: 0.03, filters: band })
  return out
}

const hat = (sr, stroke, rand) => hatLayer(sr, 0.22, rand, pick(stroke, [0.034, 0.024, 0.014]), pick(stroke, [1, 1, 0.92]))
const open = (sr, stroke, rand) => hatLayer(sr, 0.9, rand, pick(stroke, [0.26, 0.2, 0.14]))
// The hi-hat closed with the foot: a short, dark "chick".
const pedal = (sr, stroke, rand) => filterInPlace(hatLayer(sr, 0.16, rand, 0.011, 0.8), biquad('lowpass', 8000, 0.7, sr))

// A ride cymbal: a dense cluster of clashing tones that rings on, with the stick's ping on top.
const RIDE_PARTIALS = [372, 548, 813, 1187, 1642, 2231]
function rideLayer(sr, rand, { tau, ping, wash }) {
  const out = buf(sr, 1.8)
  for (const f of RIDE_PARTIALS) addSquare(out, sr, f * 1.61, 0.16)
  filterInPlace(out, biquad('bandpass', 5200, 0.6, sr))
  filterInPlace(out, biquad('highpass', 2600, 0.7, sr))
  applyEnvelope(out, sr, (t) => wash * (1 - Math.exp(-t / 0.001)) * (0.5 * Math.exp(-t / 0.06) + 0.5 * Math.exp(-t / tau)))
  addPartial(out, sr, { freq: 3870, amp: ping, tau: 0.09 })
  addPartial(out, sr, { freq: 5310, amp: ping * 0.6, tau: 0.05 })
  addNoise(out, sr, rand, { amp: ping * 0.5, tau: 0.003, filters: [['highpass', 5000, 0.7]] })
  return out
}
const ride = (sr, stroke, rand) => rideLayer(sr, rand, { tau: pick(stroke, [0.55, 0.45, 0.3]), ping: pick(stroke, [0.5, 0.42, 0.3]), wash: 1 })
// The bell of the ride: more note, less wash.
function rideBell(sr, stroke, rand) {
  const out = rideLayer(sr, rand, { tau: 0.4, ping: 0.2, wash: 0.5 })
  addPartial(out, sr, { freq: 690, amp: 0.8, tau: 0.22 })
  addPartial(out, sr, { freq: 1832, amp: 0.6, tau: 0.16 })
  addPartial(out, sr, { freq: 2910, amp: 0.35, tau: 0.1 })
  return out
}

// `level` is how loud the instrument sits in the kit, in dB against a normal metronome beat.
// `choke`: instruments in the same group cut each other off, as a closing hi-hat stops an open one.
export const DRUMS = {
  kick:   { render: kick,   level: 12 },
  snare:  { render: snare,  level: 7 },
  clap:   { render: clap,   level: 5 },
  rim:    { render: (sr, s, rand) => rim(sr, AS_KIND[s], rand), level: 3 },
  hat:    { render: hat,    level: -2, choke: 'hat' },
  open:   { render: open,   level: 1,  choke: 'hat' },
  pedal:  { render: pedal,  level: -5, choke: 'hat' },
  ride:   { render: ride,   level: 0 },
  bell:   { render: rideBell, level: 2 },
  cow:    { render: (sr, s) => bell(sr, AS_KIND[s]), level: 1 },
  clave:  { render: (sr, s, rand) => clave(sr, AS_KIND[s], rand), level: 0 },
  shaker: { render: (sr, s, rand) => shaker(sr, AS_KIND[s], rand), level: -4 },
}
export const DRUM_NAMES = Object.keys(DRUMS)

// Render the three strokes of one drum. Returns { hard, medium, soft } of { data, lead }.
export function renderDrum(name, sr) {
  const drum = DRUMS[name]
  const set = {}
  STROKES.forEach((stroke, k) => {
    const data = drum.render(sr, stroke, seeded(900 + DRUM_NAMES.indexOf(name) * 8 + k))
    set[stroke] = finishSound(data, sr, TARGET_DB + drum.level + STROKE_DB[stroke])
  })
  return set
}
