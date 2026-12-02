// The metronome itself. It hands clicks to the audio clock a little ahead of time, so the timing
// never depends on how busy the page is, and it keeps a record of what it scheduled so the screen can
// draw exactly what is being heard.
import { DRUMS, DRUM_NAMES, STROKES, renderDrum } from './drums'
import { activeGroove, followBeat, grooveBeat, hitKind } from './grooves'
import { articulation, climbDirection, climbNext, isGapBar, shiftOffset, subGain, tickOffsets, toneFrequency } from './music'
import { KINDS, VOICES, renderVoice } from './voices'

const LOOKAHEAD_SEC = 0.12  // how far ahead clicks are handed to the audio clock
const INTERVAL_MS = 25      // how often the scheduler wakes up
const START_DELAY_SEC = 0.08
const STALE_TICK_SEC = 0.25 // clicks older than this are dropped instead of drawn (tab was hidden)
const CHOKE_SEC = 0.004     // how fast a ringing click is faded when the next one arrives
const GRID_MEMORY = 128     // how many past click times are kept for the pocket meter
const TONE_LEVEL = 0.17
const TAPE_SEC = 45         // how much of a run is remembered, for listening back
const TAKE_BARS = 8         // how many bars are played back…
const TAKE_SEC = 36         // …or fewer, if eight would be longer than this
const TAKE_LEVEL = 0.5      // the recording of the player is brought to this peak for playback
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
    this.kit = new Map()    // drum name → { [stroke]: { buffer, lead } }
    this.preview = []       // sources of a groove being auditioned
    // The tape: every sound, beat and click of the current run, so its last bars can be played back.
    this.tape = { sounds: [], beats: [], ticks: [] }
    this.take = null        // the last bars of the run that has just ended, cut from the tape
    this.replaying = null   // set while a take is being played back
    this.ringing = new Map() // choke group → gain node of the click still sounding
    this.sources = []     // every click handed to the audio clock that may still be sounding
    this.tone = null
  }

  // ── Configuration ──────────────────────────────────────────────────────────
  // cfg: { bpm, meter, accents, per, swing, mix, shift, voice, groove, level, count, climb, gap, tune }
  configure(cfg) {
    const prev = this.cfg
    this.cfg = cfg
    const climbChanged = !prev || prev.bpm !== cfg.bpm || prev.climb.on !== cfg.climb.on ||
      prev.climb.target !== cfg.climb.target
    if (climbChanged) this._resetClimb()
    if (prev && prev.meter.id !== cfg.meter.id) this.beatNo = 0
    if (this.ctx) this._voice(cfg.voice)
    this._applyLevel()
    this._applyTone()
  }

  // The groove being played, or null when the click plays alone.
  _groove() {
    return activeGroove(this.cfg.groove.id, this.cfg.meter.id)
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
      // voices, drums and tone → level → limiter → out
      this.limiter = this.ctx.createWaveShaper()
      this.limiter.curve = limiterCurve()
      this.limiter.oversample = '2x'
      this.limiter.connect(this.ctx.destination)
      this.master = this.ctx.createGain()
      this.master.connect(this.limiter)
      this.voices.clear()
      this.kit.clear()
      this._applyLevel()
      if (this.cfg) this._voice(this.cfg.voice)
      this._renderRestWhenIdle()
    }
    if (this.ctx.state !== 'running') this.ctx.resume?.()
    return this.ctx
  }

  // Turn a set of rendered sounds into buffers the audio clock can play.
  _buffers(rendered, names) {
    const { ctx } = this
    const set = {}
    for (const name of names) {
      const { data, lead } = rendered[name]
      const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate)
      buffer.copyToChannel(data, 0)
      set[name] = { buffer, lead }
    }
    return set
  }

  // The rendered buffers of a voice, built on first use.
  _voice(id) {
    if (!this.voices.has(id)) this.voices.set(id, this._buffers(renderVoice(id, this.ctx.sampleRate), KINDS))
    return this.voices.get(id)
  }

  // …and of one drum of the kit.
  _drum(name) {
    if (!this.kit.has(name)) this.kit.set(name, this._buffers(renderDrum(name, this.ctx.sampleRate), STROKES))
    return this.kit.get(name)
  }

  // Build the other voices and the drums one at a time while nothing else is happening,
  // so choosing one is instant.
  _renderRestWhenIdle() {
    const later = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 60))
    const next = () => {
      if (!this.ctx) return
      const voice = VOICES.find((v) => !this.voices.has(v.id))
      const drum = DRUM_NAMES.find((name) => !this.kit.has(name))
      if (voice) this._voice(voice.id)
      else if (drum) this._drum(drum)
      else return
      later(next)
    }
    later(next)
  }

  _applyLevel() {
    if (!this.ctx || !this.cfg) return
    const gain = (this.cfg.level / 100) ** 2 // a squared curve tracks how loud it sounds
    this.master.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.015)
  }

  // The reference tone: sounding whenever the tuner is on and set to play rather than listen.
  _applyTone() {
    if (!this.cfg) return
    const { tune } = this.cfg
    if (!tune.on || tune.mode !== 'tone') {
      if (this.tone) {
        const { ctx, tone } = this
        tone.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.06)
        tone.oscs.forEach((o) => o.stop(ctx.currentTime + 0.5))
        this.tone = null
      }
      return
    }
    const ctx = this.unlock()
    if (!ctx) return
    const freq = toneFrequency(tune.tone, tune.a4)
    if (!this.tone) {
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
      gain.gain.setTargetAtTime(TONE_LEVEL, ctx.currentTime, 0.09)
      this.tone = { gain, oscs }
    } else {
      this.tone.oscs.forEach((osc) => osc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.02))
    }
  }

  // Hand one sound to the audio clock so that it is heard at `time`. A sound in a choke `group`
  // cuts off the one before it in that group, as it would on a real instrument.
  _start(sound, time, group, level = 1) {
    const { ctx } = this
    const { buffer, lead } = sound
    if (this.running && !this.replaying) this.tape.sounds.push({ time, sound, group, level })
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const gain = ctx.createGain()
    if (level !== 1) gain.gain.value = level
    source.connect(gain)
    gain.connect(this.master)
    const start = Math.max(ctx.currentTime, time - lead)
    source.start(start)
    const now = ctx.currentTime
    this.sources = this.sources.filter((item) => item.end > now)
    const item = { source, gain, start, end: start + buffer.duration }
    this.sources.push(item)

    if (group) {
      const before = this.ringing.get(group)
      if (before) {
        before.gain.setValueAtTime(before.gain.value, Math.max(ctx.currentTime, start - CHOKE_SEC))
        before.gain.linearRampToValueAtTime(0, Math.max(ctx.currentTime, start))
      }
      this.ringing.set(group, gain)
    }
    return item
  }

  // One click of a voice. The clicks between beats are scaled by Mix.
  _play(kind, time, voiceId = this.cfg.voice) {
    return this._start(this._voice(voiceId)[kind], time, voiceId, kind === 'sub' ? subGain(this.cfg.mix) : 1)
  }

  // The drums of one step of a groove. Hi-hats cut each other off; kick and snare ring.
  _hit(hits, time) {
    return hits.map(({ drum, stroke }) => this._start(this._drum(drum)[stroke], time, DRUMS[drum].choke ?? null))
  }

  // What one beat of the groove plays: [{ at, hits }], one entry per step.
  _grooveBeat(groove, bar, beat) {
    const { cfg } = this
    return groove.follows
      ? followBeat(cfg.accents[beat] ?? 2, beat, cfg.per, cfg.swing)
      : grooveBeat(groove, bar, beat, cfg.meter.n, cfg.swing)
  }

  // One click right now, so a voice or a level can be heard while setting it.
  audition(kind = 'down') {
    const ctx = this.unlock()
    if (!ctx || this.running || !this.cfg) return
    this._play(kind, ctx.currentTime + 0.02)
    this._emit({ time: 0, bar: 0, beat: 0, sub: 0, at: 0, kind, silent: null, count: false })
  }

  // One bar of the chosen groove, so it can be heard while choosing it. A new audition replaces the last.
  auditionGroove() {
    const ctx = this.unlock()
    this.stopAudition()
    const groove = this.cfg && this._groove()
    if (!ctx || this.running || !groove) return
    const dur = 60 / this.cfg.bpm
    const first = ctx.currentTime + 0.06
    for (let beat = 0; beat < this.cfg.meter.n; beat++) {
      for (const { at, hits } of this._grooveBeat(groove, 0, beat)) {
        this.preview.push(...this._hit(hits, first + (beat + at) * dur))
      }
    }
  }

  stopAudition() {
    if (this.ctx) {
      const now = this.ctx.currentTime
      for (const { source, gain, start } of this.preview) {
        if (start > now) source.stop()
        else gain.gain.setTargetAtTime(0, now, 0.012)
      }
    }
    this.preview = []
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
    this.stopAudition()
    // Any drum the groove needs is built before the first beat is due, not during it.
    const groove = this._groove()
    if (groove) for (const name of groove.follows ? ['kick', 'snare', 'hat'] : Object.keys(groove.rows)) this._drum(name)
    if (groove) this._drum('rim')
    this.running = true
    this.beats = []
    this.pending = []
    this.grid = []
    this.tape = { sounds: [], beats: [], ticks: [] }
    this.take = null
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
    const ended = this.ctx ? this.heardTime() : 0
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
    if (this.replaying) {
      // A playback that is stopped leaves the take as it was, ready to be played again.
      this.replaying = null
    } else {
      this.take = this._cutTake(ended)
    }
    if (this.cfg) this._resetClimb()
  }

  // ── Listening back ─────────────────────────────────────────────────────────
  // The last few whole bars of the run that has just ended, as { from, to, bars, sounds, beats, ticks }.
  // Times are the audio clock's, as the run was heard. Null if less than a bar was played.
  _cutTake(ended) {
    const starts = this.tape.beats.filter((b) => b.phase === 'play' && b.beat === 0 && b.time < ended)
    // A bar counts once the next one has begun. The bar being played when the run stopped is kept on
    // the end of the take, but it is not somewhere to start from.
    const whole = starts.length - 1
    if (whole < 1) return null
    let first = Math.max(0, whole - TAKE_BARS)
    while (first < whole - 1 && ended - starts[first].time > TAKE_SEC) first += 1
    const from = starts[first].time
    const inside = (item) => item.time >= from && item.time < ended
    return {
      from,
      to: ended,
      bars: whole - first,
      sounds: this.tape.sounds.filter(inside),
      beats: this.tape.beats.filter(inside),
      ticks: this.tape.ticks.filter(inside),
    }
  }

  // Forget what happened more than TAPE_SEC ago.
  _trimTape() {
    const oldest = this.nextTime - TAPE_SEC
    for (const list of Object.values(this.tape)) {
      let drop = 0
      while (drop < list.length && list[drop].time < oldest) drop += 1
      if (drop > 0) list.splice(0, drop)
    }
  }

  // Play the take back exactly as it was heard: the same clicks and drums at the same moments, with
  // the same beats and plucks on the screen. `recording`, if given, is what the player played over
  // it: { data: Float32Array, startsAt: when its first sample arrived, latencySec: the trip from
  // click to input }. It is laid over the clicks where the player really was against them.
  replay(recording = null) {
    const ctx = this.unlock()
    const { take } = this
    if (!ctx || !take) return false
    if (this.running) this.stop()
    this.stopAudition()
    const delta = ctx.currentTime + 0.15 - take.from // how much later everything happens this time
    this.running = true
    this.beats = []
    this.pending = []
    this.replaying = { delta, sound: 0, beat: 0, tick: 0, ends: take.to + delta }

    if (recording && recording.data.length > 0) {
      const buffer = ctx.createBuffer(1, recording.data.length, ctx.sampleRate)
      buffer.copyToChannel(recording.data, 0)
      let top = 0
      for (let i = 0; i < recording.data.length; i++) top = Math.max(top, Math.abs(recording.data[i]))
      const source = ctx.createBufferSource()
      source.buffer = buffer
      const gain = ctx.createGain()
      gain.gain.value = top > 0.0005 ? Math.min(8, TAKE_LEVEL / top) : 1
      source.connect(gain)
      gain.connect(this.master)
      // A sample that arrived at time t was played `latencySec` before that, against the click.
      const when = recording.startsAt - recording.latencySec + delta
      const late = Math.max(0, ctx.currentTime - when)
      source.start(Math.max(ctx.currentTime, when), late)
      this.sources.push({ source, gain, start: when, end: when + buffer.duration })
    }

    this._schedule()
    this.clock = createClock(() => this._schedule())
    this.clock.start()
    return true
  }

  // The moment of the original run now being heard, while a take plays back; otherwise null.
  replayTime() {
    return this.replaying ? this.heardTime() - this.replaying.delta : null
  }

  _scheduleReplay() {
    const { take } = this
    const r = this.replaying
    const horizon = this.ctx.currentTime + LOOKAHEAD_SEC
    while (r.sound < take.sounds.length && take.sounds[r.sound].time + r.delta < horizon) {
      const { time, sound, group, level } = take.sounds[r.sound++]
      this._start(sound, time + r.delta, group, level)
    }
    while (r.beat < take.beats.length && take.beats[r.beat].time + r.delta < horizon) {
      const beat = take.beats[r.beat++]
      this.beats.push({ ...beat, time: beat.time + r.delta })
    }
    while (r.tick < take.ticks.length && take.ticks[r.tick].time + r.delta < horizon) {
      const tick = take.ticks[r.tick++]
      this.pending.push({ ...tick, time: tick.time + r.delta })
    }
    if (this.heardTime() >= r.ends) this.stop()
  }

  // Releases the audio device. The engine can be used again: the next gesture reopens it.
  dispose() {
    this.stop()
    this.ctx?.close?.()
    this.ctx = null
    this.tone = null
    this.voices.clear()
    this.kit.clear()
  }

  // ── Scheduler ──────────────────────────────────────────────────────────────
  _schedule() {
    if (!this.running || !this.ctx) return
    if (this.replaying) { this._scheduleReplay(); return }
    const now = this.ctx.currentTime
    // If the scheduler was starved (a suspended tab, a sleeping laptop), step over the beats that
    // were missed instead of firing them all at once: the count carries on where the music would be.
    while (this.nextTime < now - 0.01) this._scheduleBeat(false)
    while (this.nextTime < now + LOOKAHEAD_SEC) this._scheduleBeat(true)
    this._trimTape()
  }

  // Works out the next beat and, if `sound`, hands its clicks to the audio clock and the screen.
  _scheduleBeat(sound) {
    const { cfg } = this
    const time = this.nextTime
    const n = cfg.meter.n
    const groove = this._groove()

    if (this.countDone < this.countTotal) {
      // Count-in: plain beats, no divisions, nothing silenced. A drummer counts in on the sticks.
      const beat = this.countDone % n
      const dur = 60 / this.live
      const kind = beat === 0 ? 'down' : 'beat'
      if (sound) {
        if (groove) this._hit([{ drum: 'rim', stroke: beat === 0 ? 'hard' : 'medium' }], time)
        else this._play(kind, time)
        this._beat({ time, dur, phase: 'count', bar: 0, beat, rest: false, bpm: this.live, countBeat: this.countDone, sounds: true, nextSounds: true })
        this._tick({ time, bar: 0, beat, sub: 0, at: 0, kind, silent: null, count: true })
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
      const hushed = rest ? 'gap' : dropped ? 'drop' : null
      const beatKind = articulation(cfg.accents[beat] ?? 2, beat)
      let sounds = false

      if (groove) {
        // The drummer. Each step of the groove is drawn on the string by its heaviest drum.
        for (const [sub, { at, hits }] of this._grooveBeat(groove, bar, beat).entries()) {
          const tickTime = time + at * dur
          const silent = hushed ?? (hits.length === 0 ? 'mute' : null)
          if (!silent) this._hit(hits, tickTime)
          if (sub === 0) sounds = !silent
          if (hits.length > 0 || sub === 0) {
            this._tick({ time: tickTime, bar, beat, sub, at, kind: hits.length ? hitKind(hits) : null, silent, count: false, drums: hits })
          }
          this.grid.push(tickTime)
        }
      }
      if (!groove || cfg.groove.click) {
        // The click: alone, or kept on top of the drums. Shift moves it off the beat; the beat itself
        // stays where it is, for the ball on the screen and for the pocket meter to measure against.
        const shift = shiftOffset(cfg.shift, cfg.swing)
        if (!groove && shift > 0) this.grid.push(time)
        tickOffsets(cfg.per, cfg.swing).forEach((offset, sub) => {
          const kind = sub > 0 ? 'sub' : beatKind
          const silent = hushed ?? (kind === null ? 'mute' : null)
          const at = offset + shift
          const tickTime = time + at * dur
          if (!silent) this._play(kind, tickTime)
          if (!groove) {
            if (sub === 0) sounds = !silent
            this._tick({ time: tickTime, bar, beat, sub, at, kind, silent, count: false, shifted: shift > 0 })
            this.grid.push(tickTime)
          }
        })
      }
      if (this.grid.length > GRID_MEMORY) this.grid.splice(0, this.grid.length - GRID_MEMORY)

      // Whether the next beat will sound, so a drawn stick can wind up for it or stay down.
      const nextBeat = (beat + 1) % n
      const nextBar = nextBeat === 0 ? bar + 1 : bar
      const nextPlays = groove
        ? this._grooveBeat(groove, nextBar, nextBeat)[0].hits.length > 0
        : (cfg.accents[nextBeat] ?? 2) > 0
      this._beat({
        time, dur, phase: 'play', bar, beat, rest, bpm: this.live, sounds,
        nextSounds: nextPlays && !isGapBar(nextBar, cfg.gap) && !this.nextDropped,
        climbBar: this.barsAtTempo, climbEvery: cfg.climb.every,
      })
    }
    this.beatNo += 1
    this.nextTime += dur
  }

  // A beat and a click, for the screen now and on the tape for later.
  _beat(beat) {
    this.beats.push(beat)
    this.tape.beats.push(beat)
  }

  _tick(tick) {
    this.pending.push(tick)
    this.tape.ticks.push(tick)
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
