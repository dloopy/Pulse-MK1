// The click voices. Each one is designed here as a small synthesis recipe and rendered once into
// sample buffers when the audio starts: no files to load, and every click plays back identically.
//
// A voice has five articulations. `down` is an accented first beat, `accent` an accent anywhere else,
// `beat` a normal beat, `soft` a ghost note, and `sub` a click between beats. They differ in tone as
// well as level, the way a drummer's loud and quiet strokes do.
import {
  addNoise, addPartial, addSquare, applyEnvelope, biquad, exposure, fadeTail, filterInPlace, onsetLead,
  peak, saturate, scale, seeded, softLimit,
} from './dsp'

export const KINDS = ['down', 'accent', 'beat', 'soft', 'sub']

// Loudness of each articulation relative to a normal beat, in dB.
const KIND_DB = { down: 5, accent: 3, beat: 0, soft: -11, sub: -8 }
const TARGET_DB = -29.5  // K-weighted energy of a normal beat
const CEILING = 0.89     // no buffer peaks above -1 dBFS

const buf = (sr, seconds) => new Float32Array(Math.ceil(sr * seconds))
const pick = (kind, values) => values[KINDS.indexOf(kind)]

// ── Recipes ──────────────────────────────────────────────────────────────────
// The studio click: one very short resonant ping.
function click(sr, kind, rand) {
  const out = buf(sr, 0.06)
  const f = pick(kind, [2000, 1500, 1000, 1000, 1000])
  const tau = pick(kind, [0.0065, 0.0055, 0.005, 0.004, 0.003])
  addPartial(out, sr, { freq: f, amp: 1, tau, attack: 0.00015 })
  addPartial(out, sr, { freq: f * 2.02, amp: 0.3, tau: tau * 0.4, attack: 0.0001 })
  addNoise(out, sr, rand, { amp: pick(kind, [0.5, 0.45, 0.35, 0.15, 0.2]), tau: 0.0007, filters: [['highpass', 3000, 0.7]] })
  return out
}

// A quartz-metronome beep: a clean note that rings just long enough to have a pitch.
function tone(sr, kind) {
  const out = buf(sr, 0.22)
  const f = pick(kind, [1760, 1318.5, 880, 880, 880])
  const tau = pick(kind, [0.04, 0.036, 0.032, 0.022, 0.016])
  addPartial(out, sr, { freq: f, amp: 1, tau, attack: 0.0012 })
  addPartial(out, sr, { freq: f * 2, amp: 0.14, tau: tau * 0.5, attack: 0.0012 })
  addPartial(out, sr, { freq: f * 3, amp: 0.05, tau: tau * 0.3, attack: 0.0012 })
  return out
}

// A woodblock: a hollow knock with a bright mallet tick on the front.
function wood(sr, kind, rand) {
  const out = buf(sr, 0.2)
  const f = pick(kind, [1180, 1050, 930, 930, 990])
  const len = pick(kind, [1.15, 1, 0.9, 0.7, 0.6])
  addPartial(out, sr, { freq: f, amp: 1, tau: 0.03 * len, bend: 0.03, bendTau: 0.004 })
  addPartial(out, sr, { freq: f * 2.71, amp: 0.34, tau: 0.012 * len })
  addPartial(out, sr, { freq: f * 4.6, amp: pick(kind, [0.2, 0.16, 0.12, 0.04, 0.06]), tau: 0.006 * len })
  addPartial(out, sr, { freq: f * 0.52, amp: 0.24, tau: 0.018 * len })
  addNoise(out, sr, rand, { amp: pick(kind, [0.7, 0.6, 0.45, 0.15, 0.2]), tau: 0.0014, filters: [['bandpass', 4500, 1]] })
  return out
}

// Claves: almost a pure note, hard and penetrating. It cuts through a loud bass.
function clave(sr, kind, rand) {
  const out = buf(sr, 0.26)
  const f = pick(kind, [2640, 2500, 2360, 2360, 2420])
  const len = pick(kind, [1.1, 1, 0.9, 0.6, 0.5])
  addPartial(out, sr, { freq: f, amp: 1, tau: 0.042 * len, attack: 0.0002 })
  addPartial(out, sr, { freq: f * 2.93, amp: 0.13, tau: 0.008 * len })
  addNoise(out, sr, rand, { amp: pick(kind, [0.4, 0.35, 0.3, 0.1, 0.15]), tau: 0.0006, filters: [['highpass', 5000, 0.7]] })
  return out
}

// A cross-stick on the rim of a snare: a dry crack with a little shell behind it.
function rim(sr, kind, rand) {
  const out = buf(sr, 0.16)
  const p = pick(kind, [1.06, 1.02, 1, 0.97, 1])
  const len = pick(kind, [1.1, 1, 0.95, 0.7, 0.6])
  addNoise(out, sr, rand, { amp: 0.9, tau: 0.0032 * len, filters: [['highpass', 1800, 0.7]] })
  addPartial(out, sr, { freq: 1750 * p, amp: 0.55, tau: 0.01 * len })
  addPartial(out, sr, { freq: 480 * p, amp: 0.6, tau: 0.02 * len })
  addPartial(out, sr, { freq: 330 * p, amp: 0.3, tau: 0.03 * len })
  if (kind === 'down' || kind === 'accent') addPartial(out, sr, { freq: 3400 * p, amp: 0.28, tau: 0.006 })
  return out
}

// The drum-machine cowbell: two square waves a fifth-and-a-bit apart, through a band-pass.
function bell(sr, kind) {
  const out = buf(sr, 0.5)
  const r = pick(kind, [1.12, 1, 0.9, 0.9, 0.95])
  const len = pick(kind, [1.15, 1, 0.85, 0.5, 0.4])
  const squares = buf(sr, 0.5)
  addSquare(squares, sr, 540 * r, 0.5)
  addSquare(squares, sr, 800 * r, 0.5)
  const band = Float32Array.from(squares)
  filterInPlace(band, biquad('bandpass', 1700 * r, 1.2, sr))
  for (let i = 0; i < out.length; i++) out[i] = 0.4 * squares[i] + 0.9 * band[i]
  filterInPlace(out, biquad('lowpass', 7000, 0.7, sr))
  return applyEnvelope(out, sr, (t) => (1 - Math.exp(-t / 0.0004)) * (0.62 * Math.exp(-t / (0.012 * len)) + 0.38 * Math.exp(-t / (0.085 * len))))
}

// Six clashing square waves and a little hiss, the classic closed hi-hat.
const HAT_PARTIALS = [205.3, 304.4, 369.6, 522.7, 540, 800]
function hatLayer(sr, seconds, rand, tau, bright = 1) {
  const out = buf(sr, seconds)
  for (const f of HAT_PARTIALS) addSquare(out, sr, f * 1.34, 0.18)
  filterInPlace(out, biquad('bandpass', 7600 * bright, 1.1, sr))
  filterInPlace(out, biquad('highpass', 4800, 0.7, sr))
  addNoise(out, sr, rand, { amp: 0.16, tau: 1, filters: [['bandpass', 8200 * bright, 0.8], ['highpass', 5000, 0.7]] })
  filterInPlace(out, biquad('lowpass', 12500, 0.7, sr))
  return applyEnvelope(out, sr, (t) => (1 - Math.exp(-t / 0.0003)) * Math.exp(-t / tau))
}
function hat(sr, kind, rand) {
  return hatLayer(sr, 0.22, rand, pick(kind, [0.05, 0.036, 0.024, 0.012, 0.015]), pick(kind, [1, 1, 1, 0.9, 1.05]))
}

// A shaker: the sound builds up to the beat instead of starting on it.
function shaker(sr, kind, rand) {
  const out = buf(sr, 0.24)
  addNoise(out, sr, rand, {
    amp: 1, tau: pick(kind, [0.04, 0.034, 0.028, 0.018, 0.02]), swell: pick(kind, [0.014, 0.012, 0.01, 0.008, 0.007]),
    filters: [['bandpass', pick(kind, [6800, 6200, 5600, 5000, 5800]), 0.9], ['highpass', 2500, 0.7]],
  })
  return out
}

// A bass drum: a note that falls from a thump to a sub, driven so its overtones reach small speakers.
function kickLayer(sr, seconds, rand, { from, to, fall, tau, drive, tick }) {
  const out = buf(sr, seconds)
  addPartial(out, sr, { freq: from, endFreq: to, bendTau: fall, amp: 1, tau, attack: 0.0006 })
  saturate(out, drive, 0.18)
  addNoise(out, sr, rand, { amp: tick, tau: 0.0022, filters: [['highpass', 900, 0.7], ['lowpass', 6500, 0.7]] })
  addPartial(out, sr, { freq: 3100, amp: tick * 0.3, tau: 0.002 })
  return out
}
function kick(sr, kind, rand) {
  return kickLayer(sr, 0.8, rand, {
    from: pick(kind, [200, 180, 160, 130, 140]), to: pick(kind, [46, 48, 50, 54, 56]),
    fall: pick(kind, [0.032, 0.028, 0.026, 0.022, 0.02]), tau: pick(kind, [0.15, 0.12, 0.1, 0.06, 0.05]),
    drive: pick(kind, [2.6, 2.2, 1.9, 1.2, 1.3]), tick: pick(kind, [0.5, 0.42, 0.34, 0.1, 0.16]),
  })
}

function snareLayer(sr, seconds, rand, { body, wires, snap }) {
  const out = buf(sr, seconds)
  addPartial(out, sr, { freq: 185, amp: 0.8 * body, tau: 0.055, bend: 0.3, bendTau: 0.008 })
  addPartial(out, sr, { freq: 332, amp: 0.4 * body, tau: 0.035, bend: 0.2, bendTau: 0.006 })
  addNoise(out, sr, rand, { amp: wires, tau: 0.075, filters: [['highpass', 1300, 0.7], ['lowpass', 9500, 0.7]] })
  addNoise(out, sr, rand, { amp: snap, tau: 0.004, filters: [['highpass', 3000, 0.7]] })
  return saturate(out, 1.4)
}

function mixInto(out, layer, gain) {
  for (let i = 0; i < Math.min(out.length, layer.length); i++) out[i] += gain * layer[i]
  return out
}

// A small drum kit. The beat's level picks the drum: kick on the one, snare on other accents,
// hi-hat on normal beats and between them, and a ghost stroke on the snare for soft beats.
function kit(sr, kind, rand) {
  const out = buf(sr, 0.8)
  if (kind === 'down') {
    mixInto(out, kickLayer(sr, 0.8, rand, { from: 180, to: 48, fall: 0.03, tau: 0.13, drive: 2.3, tick: 0.4 }), 1)
    mixInto(out, hatLayer(sr, 0.2, rand, 0.03), 0.3)
  } else if (kind === 'accent') {
    mixInto(out, snareLayer(sr, 0.4, rand, { body: 1, wires: 0.75, snap: 0.6 }), 1)
    mixInto(out, hatLayer(sr, 0.2, rand, 0.03), 0.22)
  } else if (kind === 'soft') {
    mixInto(out, snareLayer(sr, 0.3, rand, { body: 0.5, wires: 0.55, snap: 0.15 }), 1)
  } else {
    mixInto(out, hatLayer(sr, 0.2, rand, kind === 'beat' ? 0.03 : 0.016), 1)
  }
  return out
}

// `feel` is how the on-screen string answers a voice: how many overtones ring, how sharp the pluck is
// (lower = sharper), how fast it wobbles and dies, and how hard it is hit. `trim` is a level
// correction in dB on top of the measured loudness match.
export const VOICES = [
  { id: 'click',  label: 'Click',   render: click,  trim: 0,   feel: { modes: 9, sharp: 2.0, freq: 6.0,  damp: 5.0,  amp: 1.0 } },
  { id: 'tone',   label: 'Tone',    render: tone,   trim: -2,  feel: { modes: 1, sharp: 2.0, freq: 4.5,  damp: 3.5,  amp: 1.1 } },
  { id: 'wood',   label: 'Wood',    render: wood,   trim: 0,   feel: { modes: 5, sharp: 2.0, freq: 5.0,  damp: 7.0,  amp: 1.0 } },
  { id: 'clave',  label: 'Clave',   render: clave,  trim: -2,  feel: { modes: 7, sharp: 1.8, freq: 7.5,  damp: 6.0,  amp: 0.95 } },
  { id: 'rim',    label: 'Rim',     render: rim,    trim: 0,   feel: { modes: 9, sharp: 1.6, freq: 8.0,  damp: 9.0,  amp: 0.9 } },
  { id: 'bell',   label: 'Cowbell', render: bell,   trim: -1,  feel: { modes: 6, sharp: 1.5, freq: 7.0,  damp: 4.0,  amp: 1.0 } },
  { id: 'hat',    label: 'Hi-hat',  render: hat,    trim: 0,   feel: { modes: 9, sharp: 1.2, freq: 11.0, damp: 10.0, amp: 0.8 } },
  { id: 'shaker', label: 'Shaker',  render: shaker, trim: 0,   feel: { modes: 9, sharp: 1.1, freq: 10.0, damp: 8.0,  amp: 0.75 } },
  { id: 'kick',   label: 'Kick',    render: kick,   trim: 7,   feel: { modes: 2, sharp: 2.0, freq: 3.0,  damp: 3.5,  amp: 1.5 } },
  // The kit's articulations are different drums, so each is levelled by itself.
  { id: 'kit',    label: 'Kit',     render: kit,    trim: 0,   feel: { modes: 5, sharp: 1.7, freq: 5.0,  damp: 5.0,  amp: 1.2 },
    levels: { down: 10, accent: 5, beat: -2, soft: -8, sub: -7 } },
]

export const DEFAULT_VOICE = 'click'
export const getVoice = (id) => VOICES.find((v) => v.id === id) ?? VOICES[0]

// Render every articulation of a voice at `sr`, matched in loudness and safe from clipping.
// Returns { [kind]: { data: Float32Array, lead: seconds } }.
export function renderVoice(id, sr) {
  const voice = getVoice(id)
  const levels = voice.levels ?? KIND_DB
  const set = {}
  KINDS.forEach((kind, k) => {
    // The same seed per voice and articulation: a voice always sounds the same.
    const data = voice.render(sr, kind, seeded(VOICES.indexOf(voice) * 16 + k + 1))
    trimSilence(data)
    const wanted = TARGET_DB + voice.trim + levels[kind]
    // Bring it to its loudness. A sound too spiky to get there without clipping has its peaks
    // rounded off and is brought up again, a few times over, the way a mastering limiter would.
    for (let pass = 0; pass < 6; pass++) {
      scale(data, 10 ** ((wanted - exposure(data, sr)) / 20))
      if (peak(data) <= CEILING) break
      softLimit(data, CEILING)
    }
    softLimit(data, CEILING)
    const out = data.subarray(0, audibleLength(data, sr))
    fadeTail(out, sr)
    set[kind] = { data: out, lead: onsetLead(out, sr) }
  })
  return set
}

// Remove any DC offset left by the synthesis, so the buffer starts and ends at rest.
function trimSilence(x) {
  let mean = 0
  for (let i = 0; i < x.length; i++) mean += x[i]
  mean /= x.length
  if (Math.abs(mean) > 1e-6) for (let i = 0; i < x.length; i++) x[i] -= mean
}

// Samples up to the point where the sound has died away to 60 dB below its peak.
function audibleLength(x, sr) {
  const floor = peak(x) * 0.001
  let last = 0
  for (let i = x.length - 1; i > 0; i--) if (Math.abs(x[i]) > floor) { last = i; break }
  return Math.min(x.length, last + Math.round(sr * 0.006))
}
