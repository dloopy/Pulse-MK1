import { OnsetDetector, leakOf } from '../engine/pocket/onset'
import { renderVoice } from '../engine/voices'
import { seeded } from '../engine/dsp'

const SR = 48000

// A plucked bass note: harmonics of `freq` with a 4 ms attack. It rings until `gap` seconds before
// `until`, where the plucking finger lands on the string and damps it ahead of the next note.
function addNote(out, at, freq, until = at + 0.45, gap = 0.06, amp = 0.3) {
  const start = Math.round(at * SR)
  const end = Math.min(out.length, Math.round(until * SR))
  for (let i = start; i < end; i++) {
    const t = (i - start) / SR
    const damp = Math.min(1, Math.max(0, (until - gap - i / SR) / 0.015 + 1))
    const env = (1 - Math.exp(-t / 0.004)) * Math.exp(-t / 0.5) * damp
    let v = 0
    for (let h = 1; h <= 6; h++) v += Math.sin(2 * Math.PI * freq * h * t) / h
    out[i] += amp * env * v
  }
}

// Runs the detector in 128-sample blocks, like the audio thread does, and returns note times in seconds.
function detect(signal, mode, leak = 0) {
  const detector = new OnsetDetector(SR, mode, leak)
  const times = []
  for (let at = 0; at + 128 <= signal.length; at += 128) {
    for (const note of detector.process(signal.subarray(at, at + 128))) times.push((at + note.offset) / SR)
  }
  return times
}

function room(seconds) {
  const out = new Float32Array(SR * seconds)
  const rand = seeded(7)
  for (let i = 0; i < out.length; i++) out[i] = (rand() * 2 - 1) * 0.0008 // a quiet room
  return out
}

describe('OnsetDetector', () => {
  it('finds each bass note within a few milliseconds', () => {
    const signal = room(4)
    const played = [0.5, 1.0, 1.52, 2.0, 2.47, 3.0]
    played.forEach((at, i) => addNote(signal, at, [41.2, 55, 73.4, 98, 61.7, 82.4][i], played[i + 1] ?? at + 0.45))
    const heard = detect(signal, 'bass')
    expect(heard).toHaveLength(played.length)
    heard.forEach((t, i) => expect(Math.abs(t - played[i]) * 1000).toBeLessThan(8))
  })

  it('skips a note plucked straight after the last one, rather than timing it wrongly', () => {
    const signal = room(3)
    const played = [0.5, 1.0, 1.5, 2.0]
    played.forEach((at, i) => addNote(signal, at, 55, played[i + 1] ?? at + 0.45, 0.015))
    const heard = detect(signal, 'bass')
    expect(heard).toHaveLength(1) // only the first, which came out of silence
    for (const t of heard) expect(Math.min(...played.map((at) => Math.abs(t - at))) * 1000).toBeLessThan(8)
  })

  it('is accurate to a couple of milliseconds once the last note has been damped for 30 ms', () => {
    for (const gap of [0.03, 0.04, 0.06, 0.1]) {
      const signal = room(3)
      const played = [0.5, 1.0, 1.5, 2.0]
      played.forEach((at, i) => addNote(signal, at, 55, played[i + 1] ?? at + 0.45, gap))
      const heard = detect(signal, 'bass')
      expect(heard).toHaveLength(4)
      heard.forEach((t, i) => expect(Math.abs(t - played[i]) * 1000).toBeLessThan(3))
    }
  })

  it('works on a five-string: the low B is one note, not many', () => {
    const signal = room(3)
    addNote(signal, 0.5, 30.87, 2.5)
    const heard = detect(signal, 'bass')
    expect(heard).toHaveLength(1)
    expect(Math.abs(heard[0] - 0.5) * 1000).toBeLessThan(8)
  })

  it('hears nothing in a quiet room', () => {
    expect(detect(room(3), 'bass')).toHaveLength(0)
  })

  it('does not mistake one long note for several', () => {
    const signal = room(3)
    addNote(signal, 0.5, 41.2, 2.5)
    expect(detect(signal, 'bass')).toHaveLength(1)
  })

  // Loud enough to be a speaker right next to the microphone.
  // Returns how much of that voice leaks into the bass band, as the listener would tell the detector.
  const addClicks = (signal, voice, times, gain = 0.5) => {
    const click = renderVoice(voice, SR).down.data
    for (const at of times) for (let i = 0; i < click.length; i++) signal[Math.round(at * SR) + i] += click[i] * gain
    return leakOf(click, SR)
  }

  it.each(['click', 'tone', 'wood', 'clave', 'rim', 'bell', 'hat', 'shaker'])(
    'ignores the %s leaking into the microphone', (voice) => {
      const signal = room(3)
      const leak = addClicks(signal, voice, [0.5, 1.0, 1.5, 2.0])
      expect(detect(signal, 'bass', leak)).toHaveLength(0)
    })

  // Rim and cowbell put the most into the bass band, so they cost a little accuracy.
  it.each([['click', 8], ['wood', 8], ['bell', 10], ['rim', 10]])('times the bass with the %s playing over it', (voice, withinMs) => {
    const signal = room(3)
    const leak = addClicks(signal, voice, [0.5, 1.0, 1.5, 2.0])
    const played = [0.53, 1.003, 1.47, 2.012] // late, on it, early, a little late
    played.forEach((at, i) => addNote(signal, at, 55, played[i + 1] ?? at + 0.45))
    const heard = detect(signal, 'bass', leak)
    expect(heard).toHaveLength(4)
    heard.forEach((t, i) => expect(Math.abs(t - played[i]) * 1000).toBeLessThan(withinMs))
  })

  it('in click mode, times the metronome itself for calibration', () => {
    const signal = room(3)
    const times = [0.5, 0.8, 1.1, 1.4]
    addClicks(signal, 'click', times, 0.2)
    const heard = detect(signal, 'click')
    expect(heard).toHaveLength(4)
    heard.forEach((t, i) => expect(Math.abs(t - times[i]) * 1000).toBeLessThan(3))
  })
})
