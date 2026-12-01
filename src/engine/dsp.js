// Small, dependency-free signal processing used to build the click voices and to listen for notes.
// Everything works on plain Float32Arrays so it runs the same in the browser, a worklet and the tests.

// A seeded random source, so the same voice renders to the same samples every time.
export function seeded(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ── Filters (RBJ biquads) ────────────────────────────────────────────────────
export function biquad(type, freq, q, sr, gainDb = 0) {
  const w = (2 * Math.PI * Math.min(freq, sr * 0.49)) / sr
  const cos = Math.cos(w)
  const alpha = Math.sin(w) / (2 * q)
  const A = 10 ** (gainDb / 40)
  let b0, b1, b2, a0, a1, a2
  switch (type) {
    case 'lowpass':
      b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
      break
    case 'highpass':
      b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
      break
    case 'bandpass': // constant 0 dB peak
      b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha
      break
    case 'highshelf': {
      const s = 2 * Math.sqrt(A) * alpha
      b0 = A * (A + 1 + (A - 1) * cos + s); b1 = -2 * A * (A - 1 + (A + 1) * cos); b2 = A * (A + 1 + (A - 1) * cos - s)
      a0 = A + 1 - (A - 1) * cos + s; a1 = 2 * (A - 1 - (A + 1) * cos); a2 = A + 1 - (A - 1) * cos - s
      break
    }
    default:
      throw new Error(`Unknown filter type: ${type}`)
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 }
}

// A filter that remembers its state between calls, for streaming audio.
export function createFilter(coeffs) {
  let z1 = 0
  let z2 = 0
  const { b0, b1, b2, a1, a2 } = coeffs
  return (x) => {
    const y = b0 * x + z1
    z1 = b1 * x - a1 * y + z2
    z2 = b2 * x - a2 * y
    return y
  }
}

export function filterInPlace(x, coeffs) {
  const step = createFilter(coeffs)
  for (let i = 0; i < x.length; i++) x[i] = step(x[i])
  return x
}

// ── Building blocks for percussive sounds ────────────────────────────────────
// One ringing partial: a sine that starts at `at` seconds, with a short attack and an exponential decay.
// `bend` raises the pitch at the start by that fraction and lets it settle over `bendTau`.
export function addPartial(out, sr, { freq, amp = 1, tau, at = 0, attack = 0.0003, phase = 0, bend = 0, bendTau = 0.01, endFreq }) {
  const start = Math.round(at * sr)
  let ph = phase
  for (let i = start; i < out.length; i++) {
    const t = (i - start) / sr
    const f = endFreq !== undefined
      ? endFreq + (freq - endFreq) * Math.exp(-t / bendTau)
      : freq * (1 + bend * Math.exp(-t / bendTau))
    ph += (2 * Math.PI * f) / sr
    const env = (1 - Math.exp(-t / attack)) * Math.exp(-t / tau)
    out[i] += amp * env * Math.sin(ph)
  }
  return out
}

// A burst of filtered noise. With `ring`, the envelope shapes the noise before the filters, so
// resonant filters keep ringing after the burst; otherwise the filtered noise is shaped afterwards.
export function addNoise(out, sr, rand, { amp = 1, tau, attack = 0.0002, at = 0, filters = [], ring = false, swell = 0 }) {
  const start = Math.round(at * sr)
  const n = out.length - start
  const burst = new Float32Array(n)
  const envAt = (i) => {
    const t = i / sr
    // `swell` is a slow rise (seconds) for sounds that build into the beat, like a shaker.
    const rise = swell > 0 ? Math.min(1, t / swell) ** 2 : 1 - Math.exp(-t / attack)
    const fall = swell > 0 ? Math.exp(-Math.max(0, t - swell) / tau) : Math.exp(-t / tau)
    return rise * fall
  }
  for (let i = 0; i < n; i++) burst[i] = (rand() * 2 - 1) * (ring ? envAt(i) : 1)
  for (const [type, freq, q] of filters) filterInPlace(burst, biquad(type, freq, q, sr))
  for (let i = 0; i < n; i++) out[start + i] += amp * burst[i] * (ring ? 1 : envAt(i))
  return out
}

// A square wave with its edges rounded just enough (PolyBLEP) that almost nothing folds back
// above half the sample rate, at the cost of one pass over the buffer.
function blep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1 }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1 }
  return 0
}
export function addSquare(out, sr, freq, amp = 1) {
  const dt = freq / sr
  let ph = 0
  for (let i = 0; i < out.length; i++) {
    out[i] += amp * ((ph < 0.5 ? 1 : -1) + blep(ph, dt) - blep((ph + 0.5) % 1, dt))
    ph += dt
    if (ph >= 1) ph -= 1
  }
  return out
}

export function applyEnvelope(x, sr, env) {
  for (let i = 0; i < x.length; i++) x[i] *= env(i / sr)
  return x
}

// Gentle overdrive. A little `bias` adds even harmonics, which small speakers need to carry a low note.
export function saturate(x, drive, bias = 0) {
  const offset = Math.tanh(bias)
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(drive * x[i] + bias) - offset
  return x
}

export function scale(x, gain) {
  for (let i = 0; i < x.length; i++) x[i] *= gain
  return x
}

// Rounds off anything above `knee` so that nothing passes `ceiling`. Below the knee the sound is untouched.
export function softLimit(x, ceiling, knee = ceiling * 0.6) {
  const room = ceiling - knee
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i])
    if (a > knee) x[i] = Math.sign(x[i]) * (knee + room * Math.tanh((a - knee) / room))
  }
  return x
}

// Fade the last few milliseconds to exact silence, so a buffer never ends on a step.
export function fadeTail(x, sr, ms = 4) {
  const n = Math.min(x.length, Math.round((ms / 1000) * sr))
  for (let i = 0; i < n; i++) {
    const k = i / n
    x[x.length - 1 - i] *= 0.5 - 0.5 * Math.cos(Math.PI * k)
  }
  return x
}

// ── Measuring ────────────────────────────────────────────────────────────────
export function peak(x) {
  let p = 0
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]))
  return p
}

// How loud a short sound is, in dB: its total energy after the K-weighting used for broadcast loudness
// (a shelf that favours the presence range, and a high-pass that discounts rumble).
export function exposure(x, sr) {
  const k = Float32Array.from(x)
  filterInPlace(k, biquad('highshelf', 1681.97, 0.7072, sr, 4))
  filterInPlace(k, biquad('highpass', 38.135, 0.5003, sr))
  let sum = 0
  for (let i = 0; i < k.length; i++) sum += k[i] * k[i]
  return 10 * Math.log10(sum / sr + 1e-20)
}

// Seconds from the start of a sound to the moment it is heard to begin: where its smoothed level
// first reaches half of its peak. Slow sounds are started this much early so they land on the beat.
export function onsetLead(x, sr) {
  const follow = Math.exp(-1 / (0.002 * sr))
  const env = new Float32Array(x.length)
  let level = 0
  let top = 0
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i])
    level = v > level ? v : level * follow
    env[i] = level
    top = Math.max(top, level)
  }
  for (let i = 0; i < x.length; i++) if (env[i] >= top / 2) return i / sr
  return 0
}

// Where the energy sits, in Hz: a rough number for how bright a sound is.
export function centroid(x, sr) {
  let num = 0
  let den = 0
  const size = 2048
  for (let k = 1; k < size / 2; k++) {
    let re = 0
    let im = 0
    const w = (2 * Math.PI * k) / size
    for (let i = 0; i < Math.min(size, x.length); i++) { re += x[i] * Math.cos(w * i); im -= x[i] * Math.sin(w * i) }
    const mag = re * re + im * im
    num += ((k * sr) / size) * mag
    den += mag
  }
  return den ? num / den : 0
}
