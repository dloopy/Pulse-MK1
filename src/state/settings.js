// What the player has set, and how it survives a reload.
import {
  ACCENT, DEFAULT_METER, DRONE_NOTES, MAX_BPM, MAX_DROP, MAX_GAP_BARS, MAX_PER, MAX_SWING, METERS, MIN_BPM,
  MIN_GAP_BARS, MIN_PER, MIN_SWING, SILENT, getMeter,
} from '../engine/music'
import { DEFAULT_VOICE, VOICES } from '../engine/voices'

export const STORAGE_KEY = 'pulse-state-v3'
// The first Pulse saved its settings here, in a different shape. They are read once and carried over.
const LEGACY_KEY = 'pulse-mk1-state'
const LEGACY_METERS = ['4/4', '3/4', '6/8', '2/4', '5/4', '7/8', '12/8', '9/8']
const LEGACY_VOICES = ['click', 'wood', 'tone', 'rim', 'hat', 'tone']
const LEGACY_PER = [4, 6, 4, 3, 2, 1, 1, 1, 1]

export const FINISHES = ['silver', 'black']

export const LIMITS = {
  level: [0, 100],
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
  voice: DEFAULT_VOICE,
  level: 80,
  count: { on: false, bars: 1 },
  climb: { on: false, target: 160, step: 5, every: 4 },
  gap: { on: false, bars: [false, false, true, true], drop: 0 },  // true = a silent bar
  drone: { on: false, note: 5 },                                   // semitones above E: 5 = A
  pocket: { on: false, latency: null },                            // ms; null until measured or set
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
    voice: VOICES.some((v) => v.id === s.voice) ? s.voice : d.voice,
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
    drone: { on: false, note: int(s.drone?.note, [0, DRONE_NOTES.length - 1], d.drone.note) },
    pocket: { on: false, latency: s.pocket?.latency === null ? null : int(s.pocket?.latency, LIMITS.latency, null) },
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
