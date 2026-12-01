// The metronome itself. It hands clicks to the audio clock a little ahead of time, so the timing
// never depends on how busy the page is, and it keeps a record of what it scheduled so the screen can
// draw exactly what is being heard.
import { articulation, climbDirection, climbNext, droneFrequency, isGapBar, tickOffsets } from './music'
import { KINDS, VOICES, renderVoice } from './voices'

const LOOKAHEAD_SEC = 0.12  // how far ahead clicks are handed to the audio clock
const INTERVAL_MS = 25      // how often the scheduler wakes up
const START_DELAY_SEC = 0.08
const STALE_TICK_SEC = 0.25 // clicks older than this are dropped instead of drawn (tab was hidden)
const CHOKE_SEC = 0.004     // how fast a ringing click is faded when the next one arrives
const GRID_MEMORY = 128     // how many past click times are kept for the pocket meter
const DRONE_LEVEL = 0.17
const LIMIT_KNEE = 0.82     // the output is untouched below this level

const IDLE = Object.freeze({ running: false, phase: 'idle', bar: 0, beat: 0, frac: 0, rest: false })

// A repeating timer in a worker, falling back to the page's own timer where workers are unavailable.
// A worker keeps ticking when the tab is in the background; the page's timers are throttled there.
function createClock(onTick) {
  let worker = null
  let timer = null
  let ms = 0
  const fallback = () => {
    worker = null
    clearInterval(timer)
    timer = ms > 0 ? setInterval(onTick, ms) : null
  }
  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./clock.worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = onTick
      worker.onerror = fallback
    } catch {
      worker = null
    }
  }
  const set = (next) => {
    ms = next
    if (worker) worker.postMessage(ms)
    else fallback()
  }
  return {
    start: () => set(INTERVAL_MS),
    dispose: () => { set(0); worker?.terminate() },
  }
}

// The safety net on the output: a straight line up to the knee, then a smooth bend that never passes 1.
function limiterCurve(size = 4097) {
  const curve = new Float32Array(size)
  const room = 1 - LIMIT_KNEE
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1
    const a = Math.abs(x)
    curve[i] = a <= LIMIT_KNEE ? x : Math.sign(x) * (LIMIT_KNEE + room * Math.tanh((a - LIMIT_KNEE) / room))
  }
  return curve
}

export class MetronomeEngine {
  // `random` decides which beats drop out; tests pass their own.
  constructor({ random = Math.random } = {}) {
    this.random = random
    this.cfg = null
    this.ctx = null
    this.running = false
    this.live = 120       // the tempo being played right now (differs from cfg.bpm during a climb)
    this.beats = []       // beats handed to the audio clock, oldest first
    this.pending = []     // clicks scheduled but not yet shown
    this.grid = []        // times of recent clicks, sounded or not, for the pocket meter
    this.tickListeners = new Set()
    this.clock = null     // exists only while running
    this.voices = new Map() // voice id → { [kind]: { buffer, lead } }
    this.ringing = new Map() // choke group → gain node of the click still sounding
    this.sources = []     // every click handed to the audio clock that may still be sounding
    this.drone = null
  }

  // ── Configuration ──────────────────────────────────────────────────────────
  // cfg: { bpm, meter, accents, per, swing, voice, level, count, climb, gap, drone }
  configure(cfg) {
    const prev = this.cfg
    this.cfg = cfg
    const climbChanged = !prev || prev.bpm !== cfg.bpm || prev.climb.on !== cfg.climb.on ||
      prev.climb.target !== cfg.climb.target
    if (climbChanged) this._resetClimb()
    if (prev && prev.meter.id !== cfg.meter.id) this.beatNo = 0
    if (this.ctx) this._voice(cfg.voice)
    this._applyLevel()
    this._applyDrone()
  }

  _resetClimb() {
    this.live = this.cfg.bpm
    this.climbDir = this.cfg.climb.on ? climbDirection(this.cfg.bpm, this.cfg.climb.target) : 0
    this.barsAtTempo = 0
  }

  // ── Audio graph ────────────────────────────────────────────────────────────
  // Browsers only allow sound after a user gesture, so this is called from clicks and key presses.
  unlock() {
    if (!this.ctx) {
      const Ctx = globalThis.AudioContext ?? globalThis.webkitAudioContext
      if (!Ctx) return null
      this.ctx = new Ctx({ latencyHint: 'interactive' })
      // On iPhones the ring/silent switch mutes web audio unless the page says it is a player.
      if (globalThis.navigator?.audioSession) {
        try { navigator.audioSession.type = 'playback' } catch { /* older Safari: nothing to set */ }
      }
      // voices and drone → level → limiter → out
      this.limiter = this.ctx.createWaveShaper()
      this.limiter.curve = limiterCurve()
      this.limiter.oversample = '2x'
      this.limiter.connect(this.ctx.destination)
      this.master = this.ctx.createGain()
      this.master.connect(this.limiter)
      this.voices.clear()
      this._applyLevel()
      if (this.cfg) this._voice(this.cfg.voice)
      this._renderRestWhenIdle()
    }
    if (this.ctx.state !== 'running') this.ctx.resume?.()
    return this.ctx
  }

  // The rendered buffers of a voice, built on first use.
  _voice(id) {
    let voice = this.voices.get(id)
    if (!voice) {
      const { ctx } = this
      const rendered = renderVoice(id, ctx.sampleRate)
      voice = {}
      for (const kind of KINDS) {
        const { data, lead } = rendered[kind]
        const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
        buffer.copyToChannel(data, 0)
        voice[kind] = { buffer, lead }
      }
      this.voices.set(id, voice)
    }
    return voice
  }

  // Build the other voices one at a time while nothing else is happening, so choosing one is instant.
  _renderRestWhenIdle() {
    const later = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 60))
    const next = () => {
      if (!this.ctx) return
      const missing = VOICES.find((v) => !this.voices.has(v.id))
      if (!missing) return
      this._voice(missing.id)
      later(next)
    }
    later(next)
  }

  _applyLevel() {
    if (!this.ctx || !this.cfg) return
    const gain = (this.cfg.level / 100) ** 2 // a squared curve tracks how loud it sounds
    this.master.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.015)
  }

  _applyDrone() {
    if (!this.cfg) return
    if (!this.cfg.drone.on) {
      if (this.drone) {
        const { ctx, drone } = this
        drone.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.06)
        drone.oscs.forEach((o) => o.stop(ctx.currentTime + 0.5))
        this.drone = null
      }
      return
    }
    const ctx = this.unlock()
    if (!ctx) return
    const freq = droneFrequency(this.cfg.drone.note)
    if (!this.drone) {
      // A bowed-bass kind of tone: a fundamental with a strong second and third partial so the pitch
      // survives small speakers, from two oscillators a few cents apart so it moves like a real string.
      const partials = [0, 1, 0.62, 0.45, 0.28, 0.2, 0.12, 0.08, 0.05, 0.03]
      const wave = ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials))
      const gain = ctx.createGain()
      gain.gain.value = 0
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 2200
      filter.connect(gain)
      gain.connect(this.master)
      const oscs = [-3, 3].map((cents) => {
        const osc = ctx.createOscillator()
        osc.setPeriodicWave(wave)
        osc.frequency.value = freq
        osc.detune.value = cents
        osc.connect(filter)
        osc.start()
        return osc
      })
      gain.gain.setTargetAtTime(DRONE_LEVEL, ctx.currentTime, 0.09)
      this.drone = { gain, oscs }
    } else {
      this.drone.oscs.forEach((osc) => osc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.02))
    }
  }

  // Start one click of the current voice so that it is heard at `time`.
  _play(kind, time, voiceId = this.cfg.voice) {
    const { ctx } = this
    const { buffer, lead } = this._voice(voiceId)[kind]
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const gain = ctx.createGain()
    source.connect(gain)
    gain.connect(this.master)
    const start = Math.max(ctx.currentTime, time - lead)
    source.start(start)
    const now = ctx.currentTime
    this.sources = this.sources.filter((item) => item.end > now)
    this.sources.push({ source, gain, start, end: start + buffer.duration })

    // A new click cuts off the one before it, as it would on a real drum. In the kit only the hi-hat
    // is cut by the next hi-hat; kick and snare ring.
    const group = voiceId !== 'kit' ? voiceId : (kind === 'beat' || kind === 'sub') ? 'kit-hat' : null
    if (group) {
      const before = this.ringing.get(group)
      if (before) {
        before.gain.setValueAtTime(1, Math.max(ctx.currentTime, start - CHOKE_SEC))
        before.gain.linearRampToValueAtTime(0, Math.max(ctx.currentTime, start))
      }
      this.ringing.set(group, gain)
    }
  }

  // One click right now, so a voice or a level can be heard while setting it.
  audition(kind = 'down') {
    const ctx = this.unlock()
    if (!ctx || this.running || !this.cfg) return
    this._play(kind, ctx.currentTime + 0.02)
    this._emit({ time: 0, bar: 0, beat: 0, sub: 0, at: 0, kind, silent: null, count: false })
  }

  // A run of plain clicks at known times, for measuring the delay to the microphone.
  // Returns the times they were scheduled for.
  calibrationClicks(count = 8, gapSec = 0.3) {
    const ctx = this.unlock()
    if (!ctx || this.running) return []
    const first = ctx.currentTime + 0.25
    return Array.from({ length: count }, (_, i) => {
      const time = first + i * gapSec
      this._play('down', time, 'click')
      return time
    })
  }

  // ── Transport ──────────────────────────────────────────────────────────────
  start() {
    const ctx = this.unlock()
    if (!ctx || this.running) return
    this.running = true
    this.beats = []
    this.pending = []
    this.grid = []
    this.beatNo = 0
    this.countTotal = this.cfg.count.on ? this.cfg.count.bars * this.cfg.meter.n : 0
    this.countDone = 0
    this.nextDropped = false // the first beat is never dropped
    this._resetClimb()
    this.nextTime = ctx.currentTime + START_DELAY_SEC
    this._schedule()
    this.clock = createClock(() => this._schedule())
    this.clock.start()
  }

  stop() {
    if (!this.running) return
    this.running = false
    this.clock.dispose()
    this.clock = null
    this.beats = []
    this.pending = []
    // Clicks already handed to the audio clock: the ones not yet started never sound, and the ones
    // sounding are faded quickly, so stopping is immediate and clean.
    if (this.ctx) {
      const now = this.ctx.currentTime
      for (const { source, gain, start } of this.sources) {
        if (start > now) source.stop()
        else gain.gain.setTargetAtTime(0, now, 0.012)
      }
    }
    this.sources = []
    this.ringing.clear()
    if (this.cfg) this._resetClimb()
  }

  // Releases the audio device. The engine can be used again: the next gesture reopens it.
  dispose() {
    this.stop()
    this.ctx?.close?.()
    this.ctx = null
    this.drone = null
    this.voices.clear()
  }

  // ── Scheduler ──────────────────────────────────────────────────────────────
  _schedule() {
    if (!this.running || !this.ctx) return
    const now = this.ctx.currentTime
    // If the scheduler was starved (a suspended tab, a sleeping laptop), step over the beats that
    // were missed instead of firing them all at once: the count carries on where the music would be.
    while (this.nextTime < now - 0.01) this._scheduleBeat(false)
    while (this.nextTime < now + LOOKAHEAD_SEC) this._scheduleBeat(true)
  }

  // Works out the next beat and, if `sound`, hands its clicks to the audio clock and the screen.
  _scheduleBeat(sound) {
    const { cfg } = this
    const time = this.nextTime
    const n = cfg.meter.n

    if (this.countDone < this.countTotal) {
      // Count-in: plain beats in the chosen voice, no divisions, nothing silenced.
      const beat = this.countDone % n
      const dur = 60 / this.live
      const kind = beat === 0 ? 'down' : 'beat'
      if (sound) {
        this._play(kind, time)
        this.beats.push({ time, dur, phase: 'count', bar: 0, beat, rest: false, bpm: this.live, countBeat: this.countDone, sounds: true, nextSounds: true })
        this.pending.push({ time, bar: 0, beat, sub: 0, at: 0, kind, silent: null, count: true })
      }
      this.countDone += 1
      this.nextTime += dur
      return
    }

    const beat = this.beatNo % n
    const bar = Math.floor(this.beatNo / n)

    // A climb changes tempo on the bar line, in audio time, so the step lands exactly on the one.
    if (beat === 0 && bar > 0 && this.climbDir !== 0 && this.live !== cfg.climb.target) {
      this.barsAtTempo += 1
      if (this.barsAtTempo >= cfg.climb.every) {
        this.live = climbNext(this.live, cfg.climb, this.climbDir)
        this.barsAtTempo = 0
      }
    }

    const dur = 60 / this.live
    const rest = isGapBar(bar, cfg.gap)
    const dropped = this.nextDropped
    // Decide now whether the beat after this one drops out, so the screen can see it coming.
    this.nextDropped = cfg.gap.on && cfg.gap.drop > 0 && this.random() < cfg.gap.drop / 100

    if (sound) {
      const beatKind = articulation(cfg.accents[beat] ?? 2, beat)
      tickOffsets(cfg.per, cfg.swing).forEach((at, sub) => {
        const kind = sub > 0 ? 'sub' : beatKind
        const silent = rest ? 'gap' : dropped ? 'drop' : kind === null ? 'mute' : null
        const tickTime = time + at * dur
        if (!silent) this._play(kind, tickTime)
        this.pending.push({ time: tickTime, bar, beat, sub, at, kind, silent, count: false })
        this.grid.push(tickTime)
      })
      if (this.grid.length > GRID_MEMORY) this.grid.splice(0, this.grid.length - GRID_MEMORY)

      const nextBeat = (beat + 1) % n
      const nextBar = nextBeat === 0 ? bar + 1 : bar
      const nextSounds = (cfg.accents[nextBeat] ?? 2) > 0 && !isGapBar(nextBar, cfg.gap) && !this.nextDropped
      this.beats.push({
        time, dur, phase: 'play', bar, beat, rest, bpm: this.live, nextSounds,
        sounds: !rest && !dropped && beatKind !== null,
        climbBar: this.barsAtTempo, climbEvery: cfg.climb.every,
      })
    }
    this.beatNo += 1
    this.nextTime += dur
  }

  // ── What the screen reads ──────────────────────────────────────────────────
  // The moment being heard: the audio clock, pulled back by however long the output takes to sound.
  heardTime() {
    return this.ctx.currentTime - this.outputLatency()
  }

  outputLatency() {
    return this.ctx?.outputLatency || this.ctx?.baseLatency || 0
  }

  // Where the music is right now. `frac` runs 0 → 1 across the current beat.
  position() {
    if (!this.running || !this.ctx) return IDLE
    const now = this.heardTime()
    let current = null
    for (const b of this.beats) {
      if (b.time > now) break
      current = b
    }
    if (!current) {
      const first = this.beats[0]
      return first ? { running: true, ...first, frac: 0 } : IDLE
    }
    return { running: true, ...current, frac: Math.min(1, (now - current.time) / current.dur) }
  }

  // Call once per frame: hands every click that has just sounded to the listeners.
  poll() {
    if (!this.running || !this.ctx) return
    const now = this.heardTime()
    while (this.pending.length && this.pending[0].time <= now) {
      const tick = this.pending.shift()
      if (now - tick.time < STALE_TICK_SEC) this._emit(tick)
    }
    while (this.beats.length > 1 && this.beats[1].time <= now) this.beats.shift()
  }

  onTick(listener) {
    this.tickListeners.add(listener)
    return () => this.tickListeners.delete(listener)
  }

  _emit(tick) {
    this.tickListeners.forEach((listener) => listener(tick))
  }
}
