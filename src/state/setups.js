// Setups: five stored configurations, recalled with one press, like the presets on a car radio.
// A setup holds what is played and how it is practised. It leaves alone what belongs to the room
// and the instrument: the volume, the finish, the audio input, and the tuner.
import { activeGroove } from '../engine/grooves'
import { getVoice } from '../engine/voices'
import { sanitize } from './settings'

export const SETUP_COUNT = 5
export const STORAGE_KEY = 'pulse-setups-v1'
const FIELDS = ['bpm', 'meter', 'accents', 'per', 'swing', 'mix', 'shift', 'voice', 'groove', 'count', 'climb', 'gap']

const pick = (settings) => Object.fromEntries(FIELDS.map((field) => [field, settings[field]]))

// The part of the settings a setup remembers, as a copy of its own.
export const toSetup = (settings) => JSON.parse(JSON.stringify(pick(settings)))

// The settings with a setup put in force. Everything a setup does not hold is left as it is.
export const applySetup = (settings, setup) => ({ ...settings, ...pick(sanitize(setup)) })

// Text that is the same for two equal values whatever order their keys were written in.
function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${k}:${stable(value[k])}`).join(',')}}`
  return JSON.stringify(value)
}

// Whether the settings are exactly what a setup holds: its lamp is lit while they are.
export const matchesSetup = (settings, setup) => Boolean(setup) && stable(pick(settings)) === stable(pick(sanitize(setup)))

// A setup in a few words, shown on the glass when it is recalled: "Funk · 96", "Wood · 7/8 · 120".
// Kept to what it sounds like and how fast, so it always fits beside the status line.
export function describeSetup(setup) {
  const s = sanitize(setup)
  const groove = activeGroove(s.groove.id, s.meter)
  return [groove ? groove.label : getVoice(s.voice).label, s.meter !== '4/4' && s.meter, s.bpm].filter(Boolean).join(' · ')
}

// What the five buttons hold before the player stores anything: places to start from, and a tour
// of what the device does. Holding a button replaces its setup.
export const FACTORY = [
  { bpm: 104, groove: { id: 'rock' } },
  { bpm: 96, groove: { id: 'funk' }, swing: 54 },
  { bpm: 132, groove: { id: 'jazz' } },
  // The click only on two and four, the way a jazz player practises: you supply one and three.
  { bpm: 120, voice: 'hat', accents: { '4/4': [0, 2, 0, 2] } },
  // Two bars with the click, two without, to find out whether the time is yours.
  { bpm: 90, voice: 'wood', gap: { on: true, bars: [false, false, true, true], drop: 0 } },
].map((setup) => toSetup(sanitize(setup)))

function read(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

// Always five. A slot the player has emptied or never filled keeps what the factory put there.
export function loadSetups(storage = globalThis.localStorage) {
  const saved = storage ? read(storage) : null
  return Array.from({ length: SETUP_COUNT }, (_, i) => {
    const stored = Array.isArray(saved) ? saved[i] : null
    return stored && typeof stored === 'object' ? toSetup(sanitize(stored)) : FACTORY[i]
  })
}

export function saveSetups(setups, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(setups))
  } catch {
    // Storage full or unavailable: the setups last for this visit.
  }
}
