// What the player has set, and how it survives a reload.
import { getGroove } from '../engine/grooves'
import {
  ACCENT, DEFAULT_A4, DEFAULT_METER, DEFAULT_MIX, MAX_A4, MAX_BPM, MAX_DROP, MAX_GAP_BARS, MAX_PER, MAX_SWING,
  METERS, MIN_A4, MIN_BPM, MIN_GAP_BARS, MIN_PER, MIN_SWING, SHIFTS, SILENT, TONE_NOTES, getMeter,
} from '../engine/music'
import { DEFAULT_VOICE, VOICES } from '../engine/voices'

export const STORAGE_KEY = 'pulse-state-v3'
// The first Pulse saved its settings here, in a different shape. They are read once and carried over.
const LEGACY_KEY = 'pulse-mk1-state'
const LEGACY_METERS = ['4/4', '3/4', '6/8', '2/4', '5/4', '7/8', '12/8', '9/8']
const LEGACY_VOICES = ['click', 'wood', 'tone', 'rim', 'hat', 'tone']

export const TUNE_MODES = ['needle', 'strobe', 'tone']
export const SOURCES = ['auto', 'mic', 'line']
const LEGACY_PER = [4, 6, 4, 3, 2, 1, 1, 1, 1]

export const FINISHES = ['silver', 'black']

export const LIMITS = {
  level: [0, 100],
  mix: [0, 100],
  countBars: [1, 2],
  climbStep: [1, 20],
  climbEvery: [1, 16],
  drop: [0, MAX_DROP],
  latency: [0, 400],
}

export const DEFAULTS = Object.freeze({
  bpm: 120,
  meter: DEFAULT_METER,
  accents: {},                 // per meter id, only where the player changed the pattern
  per: 1,                      // clicks per beat
  swing: MIN_SWING,
  mix: DEFAULT_MIX,            // how loud the clicks between beats are
  shift: 0,                    // which part of the beat the click sounds on: an index into SHIFTS
  voice: DEFAULT_VOICE,
  groove: { id: 'off', click: false },   // a drum groove in place of the click, and whether the click stays on top
  level: 80,
  count: { on: false, bars: 1 },
  climb: { on: false, target: 160, step: 5, every: 4 },
  gap: { on: false, bars: [false, false, true, true], drop: 0 },  // true = a silent bar
  pocket: { on: false, latency: null, source: 'auto' },           // latency in ms; null until measured or set
  // The tuner. `target` is -1 to follow whatever note is played, or 0–11 for a fixed note, counted in
  // semitones up from E like `tone`, the note the reference tone plays.
  tune: { on: false, mode: 'needle', target: -1, tone: 5, a4: DEFAULT_A4 },
  input: { deviceId: null },   // which audio input the tuner and Pocket listen to; null = the system default
  finish: 'silver',
})

const int = (v, [min, max], fallback) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : fallback

function sanitizeAccents(raw) {
  const out = {}
  if (!raw || typeof raw !== 'object') return out
  for (const meter of METERS) {
    const pattern = raw[meter.id]
    const valid = Array.isArray(pattern) && pattern.length === meter.n &&
      pattern.every((level) => Number.isInteger(level) && level >= SILENT && level <= ACCENT)
    if (valid) out[meter.id] = [...pattern]
  }
  return out
}

function sanitizeGapBars(raw, fallback) {
  const valid = Array.isArray(raw) && raw.length >= MIN_GAP_BARS && raw.length <= MAX_GAP_BARS &&
    raw.every((bar) => typeof bar === 'boolean')
  return valid ? [...raw] : [...fallback]
}

// Whatever comes in, valid settings come out: anything missing or out of range falls back to its default.
export function sanitize(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const d = DEFAULTS
  return {
    bpm: int(s.bpm, [MIN_BPM, MAX_BPM], d.bpm),
    meter: METERS.some((m) => m.id === s.meter) ? s.meter : d.meter,
    accents: sanitizeAccents(s.accents),
    per: int(s.per, [MIN_PER, MAX_PER], d.per),
    swing: int(s.swing, [MIN_SWING, MAX_SWING], d.swing),
    mix: int(s.mix, LIMITS.mix, d.mix),
    shift: int(s.shift, [0, SHIFTS.length - 1], d.shift),
    voice: VOICES.some((v) => v.id === s.voice) ? s.voice : d.voice,
    groove: { id: getGroove(s.groove?.id) ? s.groove.id : d.groove.id, click: s.groove?.click === true },
    level: int(s.level, LIMITS.level, d.level),
    count: { on: s.count?.on === true, bars: int(s.count?.bars, LIMITS.countBars, d.count.bars) },
    climb: {
      on: s.climb?.on === true,
      target: int(s.climb?.target, [MIN_BPM, MAX_BPM], d.climb.target),
      step: int(s.climb?.step, LIMITS.climbStep, d.climb.step),
      every: int(s.climb?.every, LIMITS.climbEvery, d.climb.every),
    },
    gap: {
      on: s.gap?.on === true,
      bars: sanitizeGapBars(s.gap?.bars, d.gap.bars),
      drop: int(s.gap?.drop, LIMITS.drop, d.gap.drop),
    },
    // Sound and listening never start by themselves when the page opens: both come back switched off.
    pocket: {
      on: false,
      latency: s.pocket?.latency === null ? null : int(s.pocket?.latency, LIMITS.latency, null),
      source: SOURCES.includes(s.pocket?.source) ? s.pocket.source : d.pocket.source,
    },
    tune: {
      on: false,
      mode: TUNE_MODES.includes(s.tune?.mode) ? s.tune.mode : d.tune.mode,
      target: int(s.tune?.target, [-1, TONE_NOTES.length - 1], d.tune.target),
      tone: int(s.tune?.tone, [0, TONE_NOTES.length - 1], d.tune.tone),
      a4: int(s.tune?.a4, [MIN_A4, MAX_A4], d.tune.a4),
    },
    input: { deviceId: typeof s.input?.deviceId === 'string' && s.input.deviceId ? s.input.deviceId : null },
    finish: FINISHES.includes(s.finish) ? s.finish : d.finish,
  }
}

export function migrateLegacy(old) {
  if (!old || typeof old !== 'object') return {}
  return {
    bpm: old.bpm,
    meter: LEGACY_METERS[old.tsIdx],
    per: LEGACY_PER[old.subIdx],
    voice: LEGACY_VOICES[old.soundIdx],
    level: old.vol,
    climb: { on: false, step: old.tr?.step, every: old.tr?.bars, target: old.tr?.target },
  }
}

function read(storage, key) {
  try {
    const raw = storage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function loadSettings(storage = globalThis.localStorage) {
  if (!storage) return sanitize()
  const saved = read(storage, STORAGE_KEY)
  if (saved) return sanitize(saved)
  return sanitize(migrateLegacy(read(storage, LEGACY_KEY)))
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage full or unavailable (private mode): the settings simply last for this visit.
  }
}

// The accent pattern in force: the player's own for this meter, or the meter's default.
export function accentsFor(settings) {
  return settings.accents[settings.meter] ?? getMeter(settings.meter).accents
}

export function setAccent(settings, beat, level) {
  const pattern = [...accentsFor(settings)]
  pattern[beat] = level
  return { ...settings, accents: { ...settings.accents, [settings.meter]: pattern } }
}

export function toggleGapBar(settings, index) {
  const bars = settings.gap.bars.map((silent, i) => (i === index ? !silent : silent))
  return { ...settings, gap: { ...settings.gap, bars } }
}
