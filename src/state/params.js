// Everything the wheel can edit, as one table. A key on the device opens one of these groups; the
// wheel then steps the group's current field. With no key open the wheel sets the tempo.
//
// Light keys only choose a value. Dark keys also switch something on and off (`isOn` / `setOn`):
// pressing one switches it on and shows its settings; pressing it again while they show switches it off.
import {
  DRONE_NOTES, MAX_BPM, MAX_GAP_BARS, MAX_PER, MAX_SWING, METERS, MIN_BPM, MIN_GAP_BARS, MIN_PER, MIN_SWING,
  clamp, divisionName, droneFrequency, dronePosition, getMeter, grouping, resizeGap, swingApplies,
} from '../engine/music'
import { VOICES, getVoice } from '../engine/voices'
import { LIMITS, accentsFor } from './settings'

const plural = (n, word) => `${word}${n === 1 ? '' : 's'}`
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n % 100 >= 11 && n % 100 <= 13) ? 0 : n % 10]}`

const switchable = (group) => ({
  isOn: (s) => s[group].on,
  setOn: (s, on) => ({ ...s, [group]: { ...s[group], on } }),
})
const inGroup = (group, id, limits, extra) => ({
  id, min: limits[0], max: limits[1], detent: 24,
  read: (s) => s[group][id],
  write: (s, v) => ({ ...s, [group]: { ...s[group], [id]: v } }),
  ...extra,
})

// Each field: min/max, read/write against the settings, `detent` (degrees of wheel per step),
// `coarse` (steps per Shift+arrow) and `show` → { value, unit, note } for the screen.
export const TEMPO = {
  id: 'tempo', min: MIN_BPM, max: MAX_BPM, detent: 6, coarse: 10,
  read: (s) => s.bpm,
  write: (s, v) => ({ ...s, bpm: v }),
}

export const KEYS = [
  {
    id: 'meter', label: 'Meter', shortcut: '1',
    fields: [{
      id: 'meter', min: 0, max: METERS.length - 1, detent: 30,
      read: (s) => METERS.findIndex((m) => m.id === s.meter),
      write: (s, v) => ({ ...s, meter: METERS[v].id }),
      show: (s) => {
        const groups = grouping(accentsFor(s))
        return { value: s.meter, note: groups.length > 1 ? `Felt as ${groups.join(' + ')} · tap a beat to change it` : 'Tap a beat below to change it' }
      },
    }],
  },
  {
    id: 'divide', label: 'Divide', shortcut: '2',
    fields: [{
      id: 'per', min: MIN_PER, max: MAX_PER, detent: 30,
      read: (s) => s.per,
      write: (s, v) => ({ ...s, per: v }),
      show: (s) => ({ value: String(s.per), unit: 'per beat', note: divisionName(s.per, getMeter(s.meter).d) }),
    }],
  },
  {
    id: 'swing', label: 'Swing', shortcut: '3',
    fields: [{
      id: 'swing', min: MIN_SWING, max: MAX_SWING, detent: 10, coarse: 5,
      read: (s) => s.swing,
      write: (s, v) => ({ ...s, swing: v }),
      show: (s) => ({
        value: String(s.swing), unit: '%',
        note: !swingApplies(s.per) ? 'Set Divide to 2 or 4 to hear it'
          : s.swing === MIN_SWING ? 'Straight' : s.swing >= 66 ? 'Shuffle: long, short' : 'A light swing',
      }),
    }],
  },
  {
    id: 'voice', label: 'Voice', shortcut: '4',
    fields: [{
      id: 'voice', min: 0, max: VOICES.length - 1, detent: 30,
      read: (s) => VOICES.findIndex((v) => v.id === s.voice),
      write: (s, v) => ({ ...s, voice: VOICES[v].id }),
      show: (s) => ({
        value: getVoice(s.voice).label,
        note: s.voice === 'kit' ? 'Kick on 1 · snare on accents · hi-hat between'
          : `${VOICES.findIndex((v) => v.id === s.voice) + 1} of ${VOICES.length}`,
      }),
    }],
  },
  {
    id: 'level', label: 'Level', shortcut: '5',
    fields: [{
      id: 'level', min: LIMITS.level[0], max: LIMITS.level[1], detent: 4, coarse: 10,
      read: (s) => s.level,
      write: (s, v) => ({ ...s, level: v }),
      show: (s) => ({ value: String(s.level), unit: '%', note: s.level === 0 ? 'Silent' : 'Click and drone volume' }),
    }],
  },
  {
    id: 'count', label: 'Count', shortcut: '6', ...switchable('count'),
    fields: [inGroup('count', 'bars', LIMITS.countBars, {
      detent: 30,
      show: (s) => ({ value: String(s.count.bars), unit: plural(s.count.bars, 'bar'), note: 'Counted in before the first bar' }),
    })],
  },
  {
    id: 'climb', label: 'Climb', shortcut: '7', ...switchable('climb'),
    fields: [
      inGroup('climb', 'target', [MIN_BPM, MAX_BPM], {
        tab: 'To', detent: 6, coarse: 10,
        show: (s) => ({ value: String(s.climb.target), unit: 'bpm', note: `From ${s.bpm}, where the wheel is set` }),
      }),
      inGroup('climb', 'step', LIMITS.climbStep, {
        tab: 'Step',
        show: (s) => ({ value: String(s.climb.step), unit: 'bpm', note: 'How far each step moves the tempo' }),
      }),
      inGroup('climb', 'every', LIMITS.climbEvery, {
        tab: 'Every',
        show: (s) => ({ value: String(s.climb.every), unit: plural(s.climb.every, 'bar'), note: 'Bars played at each tempo' }),
      }),
    ],
  },
  {
    id: 'gap', label: 'Gap', shortcut: '8', ...switchable('gap'),
    fields: [
      {
        id: 'bars', tab: 'Bars', min: MIN_GAP_BARS, max: MAX_GAP_BARS, detent: 30,
        read: (s) => s.gap.bars.length,
        write: (s, v) => ({ ...s, gap: { ...s.gap, bars: resizeGap(s.gap.bars, v) } }),
        show: (s) => {
          const silent = s.gap.bars.filter(Boolean).length
          return { value: String(s.gap.bars.length), unit: 'bars', note: `${silent} silent · tap a bar to change it` }
        },
      },
      inGroup('gap', 'drop', LIMITS.drop, {
        tab: 'Drop', detent: 30, by: 10,
        show: (s) => ({ value: String(s.gap.drop), unit: '%', note: s.gap.drop === 0 ? 'No beats dropped at random' : 'Beats dropped at random' }),
      }),
    ],
  },
  {
    id: 'drone', label: 'Drone', shortcut: '9', ...switchable('drone'),
    fields: [inGroup('drone', 'note', [0, DRONE_NOTES.length - 1], {
      detent: 30,
      show: (s) => {
        const { string, fret } = dronePosition(s.drone.note)
        const where = fret === 0 ? `Open ${string} string` : `${string} string, ${ordinal(fret)} fret`
        return { value: DRONE_NOTES[s.drone.note], note: `${where} · ${droneFrequency(s.drone.note).toFixed(1)} Hz` }
      },
    })],
  },
  {
    id: 'pocket', label: 'Pocket', shortcut: '0', ...switchable('pocket'),
    // The pocket page shows what it hears, not this field; the wheel still trims the latency by hand.
    fields: [{
      id: 'latency', min: LIMITS.latency[0], max: LIMITS.latency[1], detent: 6, coarse: 10,
      read: (s) => s.pocket.latency ?? 0,
      write: (s, v) => ({ ...s, pocket: { ...s.pocket, latency: v } }),
      show: (s) => ({ value: String(s.pocket.latency ?? 0), unit: 'ms', note: 'Delay between the click and the microphone' }),
    }],
  },
]

export const getKey = (id) => KEYS.find((k) => k.id === id)

// Move a field by whole steps, staying inside its range. A field with `by` moves that much per step.
export function stepField(settings, field, steps) {
  const current = field.read(settings)
  const next = clamp(current + steps * (field.by ?? 1), field.min, field.max)
  return next === current ? settings : field.write(settings, next)
}
