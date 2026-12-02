import { PitchTracker, centsBetween } from '../engine/tuner/pitch'
import { seeded } from '../engine/dsp'

const SR = 48000
const cents = (hz, by) => hz * 2 ** (by / 1200)

// A steady tone with the overtones of a plucked string. `stiff` sharpens the overtones a little, as
// real strings do; `noise` adds a hiss at that level; `partials` picks which overtones are present.
function tone(hz, seconds, { stiff = 0, noise = 0, partials = [1, 2, 3, 4, 5, 6], amp = 0.2 } = {}) {
  const out = new Float32Array(Math.round(SR * seconds))
  const rand = seeded(11)
  for (let i = 0; i < out.length; i++) {
    let v = 0
    for (const h of partials) v += Math.sin(2 * Math.PI * hz * h * Math.sqrt(1 + stiff * h * h) * (i / SR)) / h
    out[i] = amp * v + (rand() * 2 - 1) * noise
  }
  return out
}

// Runs the tracker in 128-sample blocks, as the audio thread does, and returns its last reading.
function listen(signal) {
  const tracker = new PitchTracker(SR)
  let reading = null
  for (let at = 0; at + 128 <= signal.length; at += 128) {
    const fresh = tracker.process(signal.subarray(at, at + 128))
    if (fresh !== undefined) reading = fresh
  }
  return reading
}

const STRINGS = { 'low B': 30.868, E: 41.203, A: 55, D: 73.416, G: 97.999, 'high C': 130.813 }

describe('PitchTracker', () => {
  it.each(Object.entries(STRINGS))('reads the %s string to within a hundredth of a cent', (name, hz) => {
    for (const off of [0, 0.01, -0.37, 4.2, -18]) {
      const played = cents(hz, off)
      const reading = listen(tone(played, 2))
      expect(Math.abs(centsBetween(reading.hz, played))).toBeLessThan(0.01)
    }
  })

  it('tells a hundredth of a cent apart', () => {
    const a = listen(tone(55, 2)).hz
    const b = listen(tone(cents(55, 0.01), 2)).hz
    expect(centsBetween(b, a)).toBeGreaterThan(0.005)
    expect(centsBetween(b, a)).toBeLessThan(0.015)
  })

  it('stays within a twentieth of a cent through hiss 40 dB below the note', () => {
    for (const hz of [41.203, 97.999]) {
      const reading = listen(tone(hz, 2, { noise: 0.002 }))
      expect(Math.abs(centsBetween(reading.hz, hz))).toBeLessThan(0.05)
    }
  })

  it('measures the fundamental, not the sharper overtones of a stiff string', () => {
    const reading = listen(tone(41.203, 2, { stiff: 0.0002 }))
    const fundamental = 41.203 * Math.sqrt(1 + 0.0002)
    expect(Math.abs(centsBetween(reading.hz, fundamental))).toBeLessThan(0.02)
  })

  it('still names the right note when the fundamental is missing', () => {
    // What a small microphone hears of a low E: the overtones, and nothing at 41 Hz.
    const reading = listen(tone(41.203, 2, { partials: [2, 3, 4, 5, 6] }))
    expect(Math.abs(centsBetween(reading.hz, 41.203))).toBeLessThan(0.05)
  })

  it('reads higher instruments too', () => {
    for (const hz of [220, 440, 987.77]) {
      expect(Math.abs(centsBetween(listen(tone(hz, 1.5)).hz, hz))).toBeLessThan(0.01)
    }
  })

  it('gives a usable reading within a quarter of a second', () => {
    const reading = listen(tone(cents(55, 12), 0.25))
    expect(Math.abs(centsBetween(reading.hz, cents(55, 12)))).toBeLessThan(1)
  })

  it('follows the note when it changes', () => {
    const signal = new Float32Array(SR * 3)
    signal.set(tone(55, 1.5))
    signal.set(tone(73.416, 1.5), SR * 1.5)
    expect(Math.abs(centsBetween(listen(signal).hz, 73.416))).toBeLessThan(0.05)
  })

  it('rides through a break in the signal without a wild reading', () => {
    // Half a cycle goes missing at one second, as in a dropout. Every fine reading after the note
    // has settled must still be right; only readings marked rough may stray.
    const clean = tone(55, 2.5)
    const signal = new Float32Array(clean.length)
    signal.set(clean.subarray(0, SR))
    signal.set(clean.subarray(SR + 436), SR)
    const tracker = new PitchTracker(SR)
    const fine = []
    for (let at = 0; at + 128 <= signal.length; at += 128) {
      const fresh = tracker.process(signal.subarray(at, at + 128))
      if (fresh && !fresh.rough && at / SR > 0.5) fine.push(Math.abs(centsBetween(fresh.hz, 55)))
    }
    expect(fine.length).toBeGreaterThan(40)
    expect(Math.max(...fine)).toBeLessThan(0.5)
  })

  it('reports silence as silence', () => {
    expect(listen(new Float32Array(SR))).toBeNull()
    expect(listen(tone(55, 1, { amp: 0.0005 }))).toBeNull()
  })
})
