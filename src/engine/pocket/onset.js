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

const MODES = {
  bass: {
    filters: BASS_BAND,
    holdSec: 0.034,       // one cycle of a low B: the level never sags between two peaks
    windowSec: 0.045,
    ratio: 2.2,           // a note is a jump of about 7 dB
    floor: 0.003,         // below this the room is just humming
    refractorySec: 0.07,
    confirmSec: 0.04,     // a note is watched this long before it is reported…
    sustain: 0.5,         // …and must still be at half its peak by then: a knock on the body has died away
    clear: 4,             // and it must stand 12 dB clear of what was sounding before it began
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
const SMOOTH_SEC = 0.008    // raw peaks are compared over this long when looking for the quiet moment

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
    this.smooth = Math.max(1, Math.round((SMOOTH_SEC * sampleRate) / STEP))
    this.raw = new Float32Array(this.lookBack + this.smooth + this.hold) // peak of each recent step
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

  // The sample where the note that has just been noticed began: find the quietest moment in the
  // look-back, then the first peak after it that clearly rises out of that quiet.
  _noteStart() {
    let quietest = Infinity
    let quietAt = 0
    for (let back = 0; back <= this.lookBack; back++) {
      let level = 0
      for (let k = 0; k < this.smooth; k++) level = Math.max(level, this._raw(back + k))
      if (level < quietest) { quietest = level; quietAt = back } // ties keep the most recent
    }
    const rise = Math.max(quietest * 2, this.m.floor * 0.5)
    let back = quietAt
    while (back > 0 && this._raw(back) <= rise) back -= 1
    return this.sample - back * STEP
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
          // A rise out of something still ringing cannot be dated to the millisecond, so it is let go.
          const isNote = env >= m.sustain * p.peak && p.peak >= m.clear * p.from
          if (isNote) found.push({ offset: p.started - blockStart, level: p.peak })
          else this.lastOnset = -Infinity // a rejected rise must not make the detector deaf to a note
          this.pending = null
        }
      } else {
        let lowest = env
        for (let k = 0; k < this.filled; k++) lowest = Math.min(lowest, this.history[k])
        const ready = this.filled === size && this.sample - this.lastOnset > this.refractory
        if (ready && env > m.floor && env > m.ratio * lowest) {
          const started = this._noteStart()
          this.lastOnset = this.sample
          if (this.confirm === 0) found.push({ offset: started - blockStart, level: env })
          else this.pending = { started, triggered: this.sample, peak: env, from: lowest }
        }
      }

      this.history[this.cursor] = env
      this.cursor = (this.cursor + 1) % size
      this.filled = Math.min(size, this.filled + 1)
    }
    return found
  }
}
