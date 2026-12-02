// Everything the wheel can edit, as one table. A key on the device opens one of these groups; the
// wheel then steps the group's current field. With no key open the wheel sets the tempo.
//
// Light keys only choose a value. Dark keys also switch something on and off (`isOn` / `setOn`):
// pressing one switches it on and shows its settings; pressing it again while they show switches it off.
//
// A field's `min` and `max` are numbers, or functions of (settings, runtime) for lists whose length is
// only known while running. `runtime` is { inputs: [{ deviceId, label }] }, the audio inputs present.
import { FOLLOW, activeGroove, groovesFor } from '../engine/grooves'
import { guessSource } from '../engine/input/AudioInput'
import {
  MAX_A4, MAX_BPM, MAX_GAP_BARS, MAX_PER, MAX_SWING, METERS, MIN_A4, MIN_BPM, MIN_GAP_BARS, MIN_PER, MIN_SWING, SHIFTS,
  TONE_NOTES, clamp, divisionName, getMeter, grouping, resizeGap, swingApplies, toneFrequency, tonePosition,
} from '../engine/music'
import { VOICES, getVoice } from '../engine/voices'
import { LIMITS, SOURCES, TUNE_MODES, accentsFor } from './settings'

const plural = (n, word) => `${word}${n === 1 ? '' : 's'}`
const ordinal = (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n % 100 >= 11 && n % 100 <= 13) ? 0 : n % 10]}`
const capital = (word) => word[0].toUpperCase() + word.slice(1)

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

const swingField = {
  id: 'swing', tab: 'Swing', min: MIN_SWING, max: MAX_SWING, detent: 10, coarse: 5,
  read: (s) => s.swing,
  write: (s, v) => ({ ...s, swing: v }),
  show: (s) => {
    const groove = activeGroove(s.groove.id, s.meter)
    const applies = groove ? groove.follows ? swingApplies(s.per) : Boolean(groove.swing) : swingApplies(s.per)
    return {
      value: String(s.swing), unit: '%',
      note: !applies ? (groove && !groove.follows ? `${groove.label} is already written swung` : 'Set Clicks to 2 or 4 to hear it')
        : s.swing === MIN_SWING ? 'Straight' : s.swing >= 66 ? 'Shuffle: long, short' : 'A light swing',
    }
  },
}

// Index 0 is the system default; the rest are the inputs the browser lists.
const inputOptions = (rt) => [{ deviceId: null, label: 'System default' }, ...(rt?.inputs ?? [])]
const inputField = {
  id: 'input', tab: 'Input', min: 0, max: (s, rt) => inputOptions(rt).length - 1, detent: 30,
  read: (s, rt) => Math.max(0, inputOptions(rt).findIndex((d) => d.deviceId === s.input.deviceId)),
  write: (s, v, rt) => ({ ...s, input: { deviceId: inputOptions(rt)[v]?.deviceId ?? null } }),
  show: (s, rt) => {
    const options = inputOptions(rt)
    const chosen = options.find((d) => d.deviceId === s.input.deviceId) ?? options[0]
    return { value: chosen.label, note: options.length > 1 ? `${options.length - 1} ${plural(options.length - 1, 'input')} found. An interface shows up here` : 'Turn it on to list your inputs' }
  },
}

export function inputLabel(s, rt) {
  return inputField.show(s, rt).value
}

// Whether Pocket treats the input as a microphone or a cable, once "auto" has been resolved.
export function pocketSource(s, rt) {
  return s.pocket.source === 'auto' ? guessSource(inputLabel(s, rt)) : s.pocket.source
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
    fields: [
      {
        id: 'per', tab: 'Clicks', min: MIN_PER, max: MAX_PER, detent: 30,
        read: (s) => s.per,
        write: (s, v) => ({ ...s, per: v }),
        show: (s) => ({ value: String(s.per), unit: 'per beat', note: divisionName(s.per, getMeter(s.meter).d) }),
      },
      swingField,
      {
        id: 'mix', tab: 'Mix', min: LIMITS.mix[0], max: LIMITS.mix[1], detent: 30, by: 5, coarse: 2,
        read: (s) => s.mix,
        write: (s, v) => ({ ...s, mix: v }),
        show: (s) => ({
          value: String(s.mix), unit: '%',
          note: s.per === 1 ? 'How loud the clicks between beats are: set Clicks above 1'
            : s.mix === 0 ? 'The clicks between beats are silent' : s.mix === 100 ? 'Every click as loud as the beat' : 'How loud the clicks between beats are',
        }),
      },
      {
        id: 'shift', tab: 'Shift', min: 0, max: SHIFTS.length - 1, detent: 30,
        read: (s) => s.shift,
        write: (s, v) => ({ ...s, shift: v }),
        show: (s) => ({
          value: SHIFTS[s.shift].name,
          note: activeGroove(s.groove.id, s.meter) && !s.groove.click ? 'Shift moves the click, not the drummer'
            : s.shift === 0 ? 'Move the click off the beat and keep the beat yourself'
            : 'The click is here now. The ball still shows the beat',
        }),
      },
    ],
  },
  {
    id: 'voice', label: 'Voice', shortcut: '3',
    fields: [{
      id: 'voice', min: 0, max: VOICES.length - 1, detent: 30,
      read: (s) => VOICES.findIndex((v) => v.id === s.voice),
      write: (s, v) => ({ ...s, voice: VOICES[v].id }),
      show: (s) => ({
        value: getVoice(s.voice).label,
        note: activeGroove(s.groove.id, s.meter) && !s.groove.click ? 'The drummer is playing: this is the click under Groove'
          : `${VOICES.findIndex((v) => v.id === s.voice) + 1} of ${VOICES.length}`,
      }),
    }],
  },
  {
    id: 'groove', label: 'Groove', shortcut: '4',
    fields: [
      {
        // 0 is no groove: the click plays. The rest are the grooves written for the meter, then Follow.
        id: 'beat', tab: 'Beat', min: 0, max: (s) => groovesFor(s.meter).length, detent: 30,
        read: (s) => {
          const groove = activeGroove(s.groove.id, s.meter)
          return groove ? groovesFor(s.meter).indexOf(groove) + 1 : 0
        },
        write: (s, v) => ({ ...s, groove: { ...s.groove, id: v === 0 ? 'off' : groovesFor(s.meter)[v - 1].id } }),
        show: (s) => {
          const groove = activeGroove(s.groove.id, s.meter)
          const count = groovesFor(s.meter).length
          if (!groove) return { value: 'Click', note: `No drummer. ${count} ${plural(count, 'groove')} in ${s.meter}` }
          return {
            value: groove.label,
            note: groove === FOLLOW ? 'Plays your accents: kick on the one, snare on the others' : `In ${s.meter} · change the meter for other grooves`,
          }
        },
      },
      swingField,
      {
        id: 'click', tab: 'Click', min: 0, max: 1, detent: 30,
        read: (s) => (s.groove.click ? 1 : 0),
        write: (s, v) => ({ ...s, groove: { ...s.groove, click: v === 1 } }),
        show: (s) => ({ value: s.groove.click ? 'On' : 'Off', note: s.groove.click ? 'The click plays on top of the drums' : 'Drums only' }),
      },
    ],
  },
  {
    id: 'level', label: 'Level', shortcut: '5',
    fields: [{
      id: 'level', min: LIMITS.level[0], max: LIMITS.level[1], detent: 4, coarse: 10,
      read: (s) => s.level,
      write: (s, v) => ({ ...s, level: v }),
      show: (s) => ({ value: String(s.level), unit: '%', note: s.level === 0 ? 'Silent' : 'Volume of everything Pulse plays' }),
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
    // Pocket and Tune are instruments to watch, so their pages stay up until they are closed.
    id: 'pocket', label: 'Pocket', shortcut: '9', sticky: true, ...switchable('pocket'),
    fields: [
      {
        id: 'latency', tab: 'Delay', min: LIMITS.latency[0], max: LIMITS.latency[1], detent: 6, coarse: 10,
        read: (s) => s.pocket.latency ?? 0,
        write: (s, v) => ({ ...s, pocket: { ...s.pocket, latency: v } }),
        show: (s) => ({ value: String(s.pocket.latency ?? 0), unit: 'ms', note: 'Time from the click to your input' }),
      },
      inputField,
      {
        id: 'source', tab: 'Source', min: 0, max: SOURCES.length - 1, detent: 30,
        read: (s) => SOURCES.indexOf(s.pocket.source),
        write: (s, v) => ({ ...s, pocket: { ...s.pocket, source: SOURCES[v] } }),
        show: (s, rt) => ({
          value: s.pocket.source === 'auto' ? `Auto: ${pocketSource(s, rt)}` : capital(s.pocket.source),
          note: pocketSource(s, rt) === 'line' ? 'A cable: nothing but your bass in the signal' : 'A microphone: it hears the room, and the click in it',
        }),
      },
    ],
  },
  {
    id: 'tune', label: 'Tune', shortcut: '0', sticky: true, ...switchable('tune'),
    fields: [
      {
        id: 'mode', tab: 'View', min: 0, max: TUNE_MODES.length - 1, detent: 30,
        read: (s) => TUNE_MODES.indexOf(s.tune.mode),
        write: (s, v) => ({ ...s, tune: { ...s.tune, mode: TUNE_MODES[v] } }),
        show: (s) => ({
          value: capital(s.tune.mode),
          note: { needle: 'A needle: fast to read', strobe: 'A strobe: the bands stand still when you are in tune', tone: 'Plays a note to tune or play against' }[s.tune.mode],
        }),
      },
      {
        // While listening this is the note aimed for (or Auto); in tone mode, the note that is played.
        id: 'note', tab: 'Note', min: (s) => (s.tune.mode === 'tone' ? 0 : -1), max: TONE_NOTES.length - 1, detent: 30,
        read: (s) => (s.tune.mode === 'tone' ? s.tune.tone : s.tune.target),
        write: (s, v) => ({ ...s, tune: { ...s.tune, [s.tune.mode === 'tone' ? 'tone' : 'target']: v } }),
        show: (s) => {
          if (s.tune.mode !== 'tone') {
            return s.tune.target < 0
              ? { value: 'Auto', note: 'Follows whichever note you play' }
              : { value: TONE_NOTES[s.tune.target], note: 'Only this note, in any octave' }
          }
          const { string, fret } = tonePosition(s.tune.tone)
          const where = fret === 0 ? `Open ${string} string` : `${string} string, ${ordinal(fret)} fret`
          return { value: TONE_NOTES[s.tune.tone], note: `${where} · ${toneFrequency(s.tune.tone, s.tune.a4).toFixed(1)} Hz` }
        },
      },
      inGroup('tune', 'a4', [MIN_A4, MAX_A4], {
        tab: 'A4', detent: 12,
        show: (s) => ({ value: String(s.tune.a4), unit: 'Hz', note: s.tune.a4 === 440 ? 'Concert pitch' : 'The A above middle C is tuned to this' }),
      }),
      inputField,
    ],
  },
]

export const getKey = (id) => KEYS.find((k) => k.id === id)

const bound = (value, s, rt) => (typeof value === 'function' ? value(s, rt) : value)
export const fieldRange = (field, s, rt) => ({ min: bound(field.min, s, rt), max: bound(field.max, s, rt) })

// Move a field by whole steps, staying inside its range. A field with `by` moves that much per step.
export function stepField(settings, field, steps, rt) {
  const { min, max } = fieldRange(field, settings, rt)
  const current = field.read(settings, rt)
  const next = clamp(current + steps * (field.by ?? 1), min, max)
  return next === current ? settings : field.write(settings, next, rt)
}
