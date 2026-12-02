// Finds the moment each note starts in a live audio signal. Runs sample by sample inside the audio
// thread, and in the tests against synthesised bass.
//
// How: keep only the band the instrument lives in and take its level as the highest peak of the last
// 34 ms. That is one full cycle of a five-string's low B, so the level is flat while any note rings
// and falls away at once after it is damped. A jump well above the lowest recent level is a note.
//
// That steady level says a note has started but is too slow to say exactly when. So the raw peaks
// are kept as well, and the note is dated from them: the first peak to rise out of the quietest
// moment just before it.
//
// A note plucked while the last one is still ringing at full level has no such quiet moment. Those
// are skipped, never reported at the wrong time.
//
// The metronome's own click can reach the microphone from a speaker. A click is nearly all highs, but
// a little of it lands in the bass band. So the highs are followed too, and the share of them that
// this voice is known to leak into the bass band (`leak`) is taken off the bass level before looking
// for a jump. What is left is the instrument.
import { biquad, createFilter } from '../dsp'

export const BASS_BAND = [['highpass', 35, 0.7], ['lowpass', 350, 0.54], ['lowpass', 350, 1.31]]
export const HIGH_BAND = [['highpass', 1200, 0.54], ['highpass', 1200, 1.31]]
export const MAX_LEAK = 0.6
const LEAK_MARGIN = 1.6 // the leak is taken off with some room to spare
const SILENCE = 0.15    // a level under this share of a note's peak, just before it, is a real gap

const MODES = {
  bass: {
    filters: BASS_BAND,
    holdSec: 0.034,       // one cycle of a low B: the level never sags between two peaks
    fineSec: 0.012,       // the scale on which real silence before a note is looked for
    windowSec: 0.045,
    ratio: 2.2,           // a note is a jump of about 7 dB
    floor: 0.003,         // below this the room is just humming
    refractorySec: 0.07,
    confirmSec: 0.04,     // a note is watched this long before it is reported…
    sustain: 0.5,         // …and must still be at half its peak by then: a knock on the body has died away
    clear: 4,             // and it must stand 12 dB clear of what was sounding before it began
  },
  // The bite of a pluck: the band above 700 Hz, where a new note is a burst and the note before it
  // has already faded. Used on a bass plugged straight in, where no click can leak into the signal.
  attack: {
    filters: [['highpass', 700, 0.54], ['highpass', 700, 1.31]],
    holdSec: 0.034,
    windowSec: 0.045,
    ratio: 2.2,
    floor: 0.0012,
    refractorySec: 0.06,
    confirmSec: 0.012,
    sustain: 0,           // a pluck's bite is over at once; it is not asked to last
    clear: 2.5,
  },
  // The metronome's click, heard through the microphone, used to measure the round trip.
  click: {
    filters: HIGH_BAND,
    holdSec: 0.004,
    windowSec: 0.02,
    ratio: 4,
    floor: 0.006,
    refractorySec: 0.12,
    confirmSec: 0,
  },
}

const STEP = 32 // the level is examined every 32 samples: under a millisecond
const LOOK_BACK_SEC = 0.075 // how far before the jump the start of a note is searched for

const follower = (specs, releaseSec, sr) => {
  const filters = specs.map(([type, freq, q]) => createFilter(biquad(type, freq, q, sr)))
  const release = Math.exp(-1 / (releaseSec * sr))
  let env = 0
  return (x) => {
    for (const f of filters) x = f(x)
    const a = Math.abs(x)
    env = a > env ? a : env * release
    return env
  }
}

// The loudest a sound gets in the bass band and in the highs. Their ratio is how much of a click
// voice leaks into the band the bass is listened for in.
export function bandPeaks(data, sr) {
  const low = follower(BASS_BAND, 0.03, sr)
  const high = follower(HIGH_BAND, 0.03, sr)
  let lowPeak = 0
  let highPeak = 0
  for (let i = 0; i < data.length; i++) {
    lowPeak = Math.max(lowPeak, low(data[i]))
    highPeak = Math.max(highPeak, high(data[i]))
  }
  return { low: lowPeak, high: highPeak }
}

export function leakOf(data, sr) {
  const { low, high } = bandPeaks(data, sr)
  return Math.min(MAX_LEAK, high > 0 ? low / high : MAX_LEAK)
}

export class OnsetDetector {
  // `leak`: how much of the click's highs show up in the bass band (0 = none, e.g. on headphones).
  constructor(sampleRate, mode = 'bass', leak = 0) {
    const m = MODES[mode]
    this.m = m
    this.filters = m.filters.map(([type, freq, q]) => createFilter(biquad(type, freq, q, sampleRate)))
    // The highs are held longer than the bass level, so the subtraction outlasts the leak it cancels.
    this.high = mode === 'bass' ? follower(HIGH_BAND, 0.06, sampleRate) : null
    this.leak = Math.min(MAX_LEAK, leak) * LEAK_MARGIN
    this.refractory = Math.round(m.refractorySec * sampleRate)
    this.confirm = Math.round(m.confirmSec * sampleRate)
    this.hold = Math.max(2, Math.round((m.holdSec * sampleRate) / STEP))
    this.lookBack = Math.round((LOOK_BACK_SEC * sampleRate) / STEP)
    this.fine = Math.max(1, Math.round(((m.fineSec ?? m.holdSec) * sampleRate) / STEP))
    this.raw = new Float32Array(this.lookBack + this.hold * 2) // peak of each recent step
    this.rawCursor = 0
    this.stepPeak = 0
    this.history = new Float32Array(Math.max(4, Math.round((m.windowSec * sampleRate) / STEP)))
    this.cursor = 0     // next slot in `history`
    this.filled = 0
    this.sample = 0     // samples seen so far
    this.lastOnset = -Infinity
    this.pending = null // a note being watched before it is reported
  }

  // The raw peak `back` steps ago (0 = the step just finished).
  _raw(back) {
    const size = this.raw.length
    return this.raw[(this.rawCursor - 1 - back + size * 2) % size]
  }

  // Where the rise that has just been noticed began: find the quietest moment in the look-back,
  // then the first peak after it that clearly rises out of that quiet. "Quiet" is judged on the
  // highest peak over `span` steps. Returns the sample and how quiet that moment was.
  _riseFrom(span) {
    let quiet = Infinity
    let quietAt = 0
    // Never look back into the note before: its own first cycle is quiet too, and would make any
    // later swell of the same note look like a fresh start.
    const since = Math.floor((this.sample - this.lastOnset) / STEP) - this.hold - span
    const reach = Math.min(this.lookBack, since)
    for (let back = 0; back <= reach; back++) {
      let level = 0
      for (let k = 0; k < span; k++) level = Math.max(level, this._raw(back + k))
      if (level < quiet) { quiet = level; quietAt = back } // ties keep the most recent
    }
    if (quiet === Infinity) return { start: this.sample, quiet }
    const rise = Math.max(quiet * 2, this.m.floor * 0.5)
    let back = quietAt
    while (back > 0 && this._raw(back) <= rise) back -= 1
    return { start: this.sample - back * STEP, quiet }
  }

  // A note is dated in one of two ways. If there was real silence just before it (the last note was
  // damped), the silence is found on a fine scale and the note is dated to the millisecond. If the
  // last note was still sounding, a fine scale would mistake the dip between two of its cycles for
  // silence, so the quiet moment is judged over a whole cycle instead.
  _date(peak) {
    const safe = this._riseFrom(this.hold)
    const fine = this.fine < this.hold ? this._riseFrom(this.fine) : safe
    return { safe, fine, start: fine.quiet <= peak * SILENCE ? fine.start : safe.start }
  }

  // Feed one block. Returns the notes found as { offset, level }: `offset` is in samples from the
  // start of this block (negative: the note began before it), `level` is the peak it reached.
  process(block) {
    const { m } = this
    const found = []
    const size = this.history.length
    for (let i = 0; i < block.length; i++) {
      let x = block[i]
      for (const f of this.filters) x = f(x)
      this.stepPeak = Math.max(this.stepPeak, Math.abs(x))
      const highs = this.high ? this.high(block[i]) : 0
      this.sample += 1
      if (this.sample % STEP !== 0) continue
      const blockStart = this.sample - (i + 1)

      // The level: the highest peak of the last few steps, less what the click leaks into this band.
      this.raw[this.rawCursor] = Math.max(0, this.stepPeak - this.leak * highs)
      this.rawCursor = (this.rawCursor + 1) % this.raw.length
      this.stepPeak = 0
      let env = 0
      for (let back = 0; back < this.hold; back++) env = Math.max(env, this._raw(back))

      if (this.pending) {
        const p = this.pending
        p.peak = Math.max(p.peak, env)
        if (this.sample - p.triggered >= this.confirm) {
          // It must still be sounding, and stand clear of whatever was ringing before it. A rise out
          // of something almost as loud cannot be dated, so it is let go rather than guessed.
          const isNote = env >= m.sustain * p.peak && p.peak >= m.clear * Math.max(p.safe.quiet, m.floor / m.clear)
          const start = p.fine.quiet <= p.peak * SILENCE ? p.fine.start : p.safe.start
          if (isNote) found.push({ offset: start - blockStart, level: p.peak })
          else this.lastOnset = -Infinity // a rejected rise must not make the detector deaf to a note
          this.pending = null
        }
      } else {
        let lowest = env
        for (let k = 0; k < this.filled; k++) lowest = Math.min(lowest, this.history[k])
        const ready = this.filled === size && this.sample - this.lastOnset > this.refractory
        if (ready && env > m.floor && env > m.ratio * lowest) {
          const dated = this._date(env)
          this.lastOnset = this.sample
          if (this.confirm === 0) found.push({ offset: dated.start - blockStart, level: env })
          else this.pending = { safe: dated.safe, fine: dated.fine, triggered: this.sample, peak: env }
        }
      }

      this.history[this.cursor] = env
      this.cursor = (this.cursor + 1) % size
      this.filled = Math.min(size, this.filled + 1)
    }
    return found
  }
}

// A bass plugged straight into an interface. Two detectors listen side by side: one to the body of
// the note, which is hard to miss but hides a note played over a ringing one, and one to the bite of
// the pluck, which catches those and dates a note more sharply. Each note is reported once, from
// the bite when there is one.
const SAME_NOTE_SEC = 0.03

export class LineDetector {
  constructor(sampleRate) {
    this.sr = sampleRate
    this.body = new OnsetDetector(sampleRate, 'bass')
    this.bite = new OnsetDetector(sampleRate, 'attack')
    this.sample = 0
    this.bites = [] // sample positions of recent bites, to recognise the body of the same note
  }

  // Same contract as OnsetDetector.process.
  process(block) {
    const start = this.sample
    const found = []
    for (const note of this.bite.process(block)) {
      this.bites.push(start + note.offset)
      found.push(note)
    }
    for (const note of this.body.process(block)) {
      const at = start + note.offset
      const same = this.bites.some((b) => Math.abs(b - at) <= SAME_NOTE_SEC * this.sr)
      if (!same) found.push(note)
    }
    this.sample += block.length
    const oldest = this.sample - this.sr
    while (this.bites.length && this.bites[0] < oldest) this.bites.shift()
    return found.sort((a, b) => a.offset - b.offset)
  }
}

// The detector for a kind of input: 'mic' hears the room (and the click in it), 'line' a cable.
export function createDetector(sampleRate, { source = 'mic', mode = 'bass', leak = 0 } = {}) {
  if (mode === 'click') return new OnsetDetector(sampleRate, 'click')
  return source === 'line' ? new LineDetector(sampleRate) : new OnsetDetector(sampleRate, 'bass', leak)
}
