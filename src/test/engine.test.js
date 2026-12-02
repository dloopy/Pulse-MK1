import { MetronomeEngine } from '../engine/MetronomeEngine'
import { getMeter } from '../engine/music'
import { accentsFor, sanitize } from '../state/settings'

// A stand-in for the browser's audio clock: time only moves when the test moves it.
// It also keeps a list of every click handed to it, as { at, stopped }.
function fakeAudio() {
  const played = []
  const param = () => ({
    value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
  })
  const node = () => ({ connect() {}, start() {}, stop() {}, gain: param(), frequency: param(), detune: param(), Q: param(), setPeriodicWave() {} })
  const gains = []
  const ctx = {
    currentTime: 0, sampleRate: 8000, state: 'running', outputLatency: 0, destination: {}, played, gains,
    createGain: () => { const g = node(); g.gain.value = 1; gains.push(g); return g }, createOscillator: node, createBiquadFilter: node, createWaveShaper: node,
    createPeriodicWave: () => ({}),
    createBufferSource: () => {
      const source = { ...node(), buffer: null }
      source.connect = (gain) => { source.out = gain }
      source.start = (at) => { source.record = { at, stopped: false, length: source.buffer.length, gain: source.out }; played.push(source.record) }
      source.stop = () => { source.record.stopped = true }
      return source
    },
    createBuffer: (_, length, sampleRate) => ({ length, duration: length / sampleRate, copyToChannel() {} }),
    resume() {}, close() {},
  }
  globalThis.AudioContext = function AudioContext() { return ctx }
  return ctx
}

const config = (overrides) => {
  const s = sanitize(overrides)
  return { ...s, meter: getMeter(s.meter), accents: accentsFor(s) }
}

// Runs the engine for `seconds` of audio time and returns every click it reported.
function run(engine, ctx, seconds, from = 0) {
  const ticks = []
  const off = engine.onTick((t) => ticks.push(t))
  if (!engine.running) engine.start()
  for (let t = from; t <= from + seconds; t += 0.02) {
    ctx.currentTime = t
    engine._schedule()
    engine.poll()
  }
  off()
  return ticks
}

describe('MetronomeEngine', () => {
  let ctx
  let engine
  beforeEach(() => {
    ctx = fakeAudio()
    engine = new MetronomeEngine({ random: () => 0.99 })
  })
  afterEach(() => engine.dispose())

  it('clicks exactly on the beat', () => {
    engine.configure(config({ bpm: 120 }))
    const beats = run(engine, ctx, 2.2).filter((t) => t.sub === 0)
    const gaps = beats.slice(1).map((t, i) => t.time - beats[i].time)
    gaps.forEach((gap) => expect(gap).toBeCloseTo(0.5, 9))
    expect(beats.slice(0, 5).map((t) => t.beat)).toEqual([0, 1, 2, 3, 0])
    expect(beats.slice(0, 4).map((t) => t.kind)).toEqual(['down', 'beat', 'beat', 'beat'])
  })

  it('divides and swings the beat', () => {
    engine.configure(config({ bpm: 60, per: 2, swing: 66 }))
    const ticks = run(engine, ctx, 1.5)
    expect(ticks[1].kind).toBe('sub')
    expect(ticks[1].time - ticks[0].time).toBeCloseTo(0.66, 9)
  })

  it('counts in before the first bar', () => {
    engine.configure(config({ bpm: 240, count: { on: true, bars: 1 } }))
    const ticks = run(engine, ctx, 2.2)
    expect(ticks.slice(0, 4).every((t) => t.count)).toBe(true)
    expect(ticks[4]).toMatchObject({ count: false, bar: 0, beat: 0 })
  })

  it('plays accents, ghost notes and silent beats as set', () => {
    engine.configure(config({ bpm: 240, accents: { '4/4': [3, 0, 1, 3] } }))
    const ticks = run(engine, ctx, 1)
    expect(ticks.slice(0, 4).map((t) => t.kind)).toEqual(['down', null, 'soft', 'accent'])
    expect(ticks.slice(0, 4).map((t) => t.silent)).toEqual([null, 'mute', null, null])
  })

  it('goes silent for the bars of the gap cycle that are switched off', () => {
    engine.configure(config({ bpm: 240, gap: { on: true, bars: [false, true, true], drop: 0 } }))
    const ticks = run(engine, ctx, 4.2)
    const silentBars = [0, 1, 2, 3].map((bar) => ticks.filter((t) => t.bar === bar).every((t) => t.silent === 'gap'))
    expect(silentBars).toEqual([false, true, true, false])
    // Only the bars with the click were handed to the audio clock.
    expect(ctx.played.length).toBe(ticks.filter((t) => !t.silent).length)
  })

  it('drops beats at random, but never the first', () => {
    engine.dispose()
    let n = 0
    engine = new MetronomeEngine({ random: () => (n++ % 2 === 0 ? 0 : 0.99) }) // every other beat
    engine.configure(config({ bpm: 240, gap: { on: true, bars: [false, false], drop: 50 } }))
    const ticks = run(engine, ctx, 2)
    expect(ticks[0].silent).toBeNull()
    expect(ticks.slice(0, 6).map((t) => t.silent)).toEqual([null, 'drop', null, 'drop', null, 'drop'])
  })

  it('climbs on the bar line and stops at the target', () => {
    engine.configure(config({ bpm: 200, climb: { on: true, step: 20, every: 1, target: 230 } }))
    run(engine, ctx, 6)
    expect(engine.live).toBe(230)
    engine.stop()
    expect(engine.live).toBe(200) // the set tempo is untouched, ready to climb again
  })

  it('reports where the music is', () => {
    engine.configure(config({ bpm: 120 }))
    run(engine, ctx, 0.08 + 0.5 + 0.24)
    ctx.currentTime = 0.08 + 0.5 + 0.25
    const pos = engine.position()
    expect(pos).toMatchObject({ running: true, phase: 'play', bar: 0, beat: 1, sounds: true, nextSounds: true })
    expect(pos.frac).toBeCloseTo(0.5, 5)
  })

  it('tells the screen when the next beat will be silent', () => {
    engine.configure(config({ bpm: 120, accents: { '4/4': [3, 0, 2, 2] } }))
    engine.start()
    ctx.currentTime = 0.1
    engine._schedule()
    engine.poll()
    expect(engine.position()).toMatchObject({ beat: 0, sounds: true, nextSounds: false })
  })

  it('steps over missed beats after a stall instead of firing them all at once', () => {
    engine.configure(config({ bpm: 120 }))
    run(engine, ctx, 1)
    const before = ctx.played.length
    const ticks = run(engine, ctx, 0.5, 11) // ten seconds pass with the scheduler asleep
    expect(ctx.played.length - before).toBeLessThanOrEqual(3)
    // …and the count carried on: beat 2 of a bar is still beat 2.
    const first = ticks[0]
    expect((first.time - 0.08) / 0.5).toBeCloseTo(first.bar * 4 + first.beat, 6)
  })

  it('stops at once: clicks already handed over are cancelled', () => {
    engine.configure(config({ bpm: 240, per: 4 }))
    engine.start()
    ctx.currentTime = 0.05
    engine._schedule()
    const queued = ctx.played.filter((p) => p.at > ctx.currentTime)
    expect(queued.length).toBeGreaterThan(0)
    engine.stop()
    expect(queued.every((p) => p.stopped)).toBe(true)
  })

  it('Mix sets the level of the clicks between beats and leaves the beats alone', () => {
    engine.configure(config({ bpm: 120, per: 2, mix: 100 }))
    const ticks = run(engine, ctx, 0.8)
    const levels = ctx.played.slice(0, ticks.length).map((p) => +p.gain.gain.value.toFixed(2))
    expect(ticks.slice(0, 2).map((t) => t.kind)).toEqual(['down', 'sub'])
    expect(levels.slice(0, 2)).toEqual([1, 2.51])
  })

  describe('with a drummer', () => {
    const drumsAt = (ticks, bar, beat, sub) => ticks.find((t) => t.bar === bar && t.beat === beat && t.sub === sub)?.drums?.map((h) => h.drum)

    it('plays the groove written for the meter, step by step', () => {
      engine.configure(config({ bpm: 120, groove: { id: 'rock' } }))
      const ticks = run(engine, ctx, 2.2)
      expect(drumsAt(ticks, 0, 0, 0)).toEqual(['hat', 'kick'])
      expect(drumsAt(ticks, 0, 0, 2)).toEqual(['hat'])
      expect(drumsAt(ticks, 0, 1, 0)).toEqual(['hat', 'snare'])
      expect(ticks.find((t) => t.beat === 0).kind).toBe('down')   // a kick plucks the string hardest
      expect(ticks.find((t) => t.beat === 1 && t.sub === 0).kind).toBe('accent')
      // the offbeat hat is half a beat after the beat
      const [a, b] = ticks.filter((t) => t.bar === 0 && t.beat === 0)
      expect(b.time - a.time).toBeCloseTo(0.25, 9)
    })

    it('the click stays silent unless it is asked to play on top', () => {
      engine.configure(config({ bpm: 120, groove: { id: 'rock' } }))
      run(engine, ctx, 0.6)
      const drumsOnly = ctx.played.length
      engine.stop()
      ctx.played.length = 0
      engine.configure(config({ bpm: 120, groove: { id: 'rock', click: true } }))
      run(engine, ctx, 0.6, ctx.currentTime)
      expect(ctx.played.length).toBeGreaterThan(drumsOnly)
    })

    it('counts in on the sticks', () => {
      engine.configure(config({ bpm: 240, groove: { id: 'rock' }, count: { on: true, bars: 1 } }))
      const ticks = run(engine, ctx, 1.5)
      expect(ticks.slice(0, 4).every((t) => t.count)).toBe(true)
      expect(ticks[4].drums.map((h) => h.drum)).toEqual(['hat', 'kick'])
    })

    it('drops out with the click in a silent bar', () => {
      engine.configure(config({ bpm: 240, groove: { id: 'rock' }, gap: { on: true, bars: [false, true], drop: 0 } }))
      const ticks = run(engine, ctx, 2.2)
      expect(ticks.filter((t) => t.bar === 1).every((t) => t.silent === 'gap')).toBe(true)
      expect(ticks.filter((t) => t.bar === 0 && t.sub === 0).every((t) => t.silent === null)).toBe(true)
    })

    it('a groove from another meter is ignored and the click plays', () => {
      engine.configure(config({ bpm: 120, meter: '3/4', groove: { id: 'rock' } }))
      const ticks = run(engine, ctx, 1)
      expect(ticks[0].drums).toBeUndefined()
      expect(ticks[0].kind).toBe('down')
    })

    it('Follow plays the accents set on the string', () => {
      engine.configure(config({ bpm: 240, groove: { id: 'follow' }, accents: { '4/4': [3, 2, 3, 1] } }))
      const ticks = run(engine, ctx, 1.2)
      expect(ticks.slice(0, 4).map((t) => t.drums.map((h) => h.drum).join('+'))).toEqual(['kick+hat', 'hat', 'snare+hat', 'snare'])
    })

    it('plays one bar of a groove to audition it, and a new audition cuts the last', () => {
      engine.configure(config({ bpm: 120, groove: { id: 'rock' } }))
      engine.auditionGroove()
      const first = [...ctx.played]
      expect(first.length).toBe(8 + 2 + 3) // eight hats, two snares, three kicks
      engine.auditionGroove()
      expect(first.filter((p) => p.at > ctx.currentTime).every((p) => p.stopped)).toBe(true)
    })
  })

  describe('with the click shifted off the beat', () => {
    it('sounds on the and, while the beat stays where it was', () => {
      engine.configure(config({ bpm: 120, shift: 3 }))
      const ticks = run(engine, ctx, 1.2)
      expect(ticks[0]).toMatchObject({ beat: 0, shifted: true })
      expect(ticks[0].time - 0.08).toBeCloseTo(0.25, 9)            // half a beat after the first beat
      expect(ticks[1].time - ticks[0].time).toBeCloseTo(0.5, 9)    // still a beat apart
      expect(engine.position().beat).toBe(Math.floor((ctx.currentTime - 0.08) / 0.5) % 4)
    })

    it('the and follows the swing', () => {
      engine.configure(config({ bpm: 60, shift: 3, swing: 66 }))
      expect(run(engine, ctx, 1)[0].time - 0.08).toBeCloseTo(0.66, 9)
    })

    it('gives the pocket meter the beats as well as the clicks, since the player is on the beat', () => {
      engine.configure(config({ bpm: 120, shift: 3 }))
      run(engine, ctx, 0.7)
      expect(engine.grid.slice(0, 4).map((t) => +(t - 0.08).toFixed(6))).toEqual([0, 0.25, 0.5, 0.75])
    })

    it('counts in on the beat, so the beat is known before the click moves', () => {
      engine.configure(config({ bpm: 240, shift: 3, count: { on: true, bars: 1 } }))
      const ticks = run(engine, ctx, 1.5)
      expect(ticks[0].time - 0.08).toBeCloseTo(0, 9)
      expect(ticks[4].time - ticks[3].time).toBeCloseTo(0.25 + 0.125, 9) // the first click is half a beat late
    })

    it('leaves the drummer on the beat', () => {
      engine.configure(config({ bpm: 120, shift: 3, groove: { id: 'rock' } }))
      expect(run(engine, ctx, 0.5)[0].time - 0.08).toBeCloseTo(0, 9)
    })
  })

  describe('listening back', () => {
    const play = (overrides, seconds) => {
      engine.configure(config(overrides))
      const ticks = run(engine, ctx, seconds)
      engine.stop()
      return ticks
    }

    it('keeps nothing from a run shorter than a bar', () => {
      play({ bpm: 120 }, 1)
      expect(engine.take).toBeNull()
    })

    it('cuts the last whole bars of a run, starting on a bar line', () => {
      play({ bpm: 240 }, 12.3) // a bar a second: twelve and a bit
      const { take } = engine
      expect(take.bars).toBe(8)
      expect(take.to - take.from).toBeGreaterThan(8) // …plus the part of the bar it stopped in
      expect((take.from - 0.08) % 1).toBeCloseTo(0, 6)
      expect(take.to).toBeCloseTo(ctx.currentTime, 6)
      expect(take.beats[0]).toMatchObject({ beat: 0, phase: 'play' })
      expect(take.sounds.every((s) => s.time >= take.from && s.time < take.to)).toBe(true)
    })

    it('leaves the count-in out', () => {
      play({ bpm: 240, count: { on: true, bars: 2 } }, 5.3)
      expect(engine.take.beats.every((b) => b.phase === 'play')).toBe(true)
      expect(engine.take.from - 0.08).toBeCloseTo(2, 6) // after two bars of count
    })

    it('takes fewer bars when eight would be too long', () => {
      play({ bpm: 30 }, 44) // eight-second bars
      expect(engine.take.bars).toBeLessThanOrEqual(4)
      expect(engine.take.to - engine.take.from).toBeLessThanOrEqual(36)
    })

    it('plays the take back with every sound the same distance apart as it was', () => {
      play({ bpm: 120, per: 2, groove: { id: 'funk' } }, 5.3)
      const { take } = engine
      ctx.played.length = 0
      ctx.currentTime = 20
      expect(engine.replay()).toBe(true)
      for (let t = 20; t < 20 + (take.to - take.from) + 0.5; t += 0.02) { ctx.currentTime = t; engine._schedule(); engine.poll() }
      const delta = 20 + 0.15 - take.from
      expect(ctx.played).toHaveLength(take.sounds.length)
      ctx.played.forEach((p, i) => expect(p.at).toBeCloseTo(take.sounds[i].time - take.sounds[i].sound.lead + delta, 6))
      expect(engine.running).toBe(false) // it stops by itself at the end
      expect(engine.take).toBe(take)     // and the take is still there to hear again
    })

    it('shows the same beats and clicks on the screen as the first time', () => {
      const first = play({ bpm: 240 }, 4.3)
      const { take } = engine
      ctx.currentTime = 30
      engine.replay()
      const again = []
      engine.onTick((t) => again.push(t))
      for (let t = 30; t < 30 + (take.to - take.from) + 0.5; t += 0.02) { ctx.currentTime = t; engine._schedule(); engine.poll() }
      const original = first.filter((t) => t.time >= take.from && t.time < take.to)
      expect(again.map((t) => [t.bar, t.beat, t.kind])).toEqual(original.map((t) => [t.bar, t.beat, t.kind]))
      expect(engine.replayTime()).toBeNull()
    })

    it("lays the player's recording over the click where the player really was", () => {
      play({ bpm: 120 }, 5.3)
      const { take } = engine
      ctx.played.length = 0
      ctx.currentTime = 40
      // What the input heard from 0.05 s after the take began; the trip from click to input is 0.05 s.
      engine.replay({ data: new Float32Array(8000), startsAt: take.from + 0.05, latencySec: 0.05 })
      const delta = 40 + 0.15 - take.from
      const recording = ctx.played.find((p) => p.length === 8000)
      // So its first sample was played right on the take's first beat, and is heard with it again.
      expect(recording.at).toBeCloseTo(take.from + delta, 9)
    })

    it('a playback stopped by hand leaves the take, and a new run replaces it', () => {
      play({ bpm: 240 }, 3.3)
      const { take } = engine
      ctx.currentTime = 50
      engine.replay()
      expect(engine.replayTime()).not.toBeNull()
      engine.stop()
      expect(engine.take).toBe(take)
      engine.start()
      expect(engine.take).toBeNull()
    })

    it('does not put a playback on the tape', () => {
      play({ bpm: 240 }, 3.3)
      const before = engine.tape.sounds.length
      ctx.currentTime = 60
      engine.replay()
      ctx.currentTime = 60.3
      engine._schedule()
      expect(engine.tape.sounds.length).toBe(before)
    })
  })

  it('remembers when its clicks fell, for the pocket meter', () => {
    engine.configure(config({ bpm: 120, per: 2 }))
    run(engine, ctx, 1.2)
    expect(engine.grid.slice(0, 3).map((t) => +(t - 0.08).toFixed(6))).toEqual([0, 0.25, 0.5])
  })
})
