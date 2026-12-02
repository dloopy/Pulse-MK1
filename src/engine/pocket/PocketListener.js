// Listens to the player and measures how far each note lands from the click.
// Nothing is recorded or sent anywhere: the audio is analysed on the spot and discarded.
import { offsetFromGrid } from '../music'
import { renderVoice } from '../voices'
import { leakOf } from './onset'

const MAX_OFFSET_SEC = 0.12

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export class PocketListener {
  // onNote({ offsetMs, time }): `time` is when the note was played, on the click's own clock.
  // onLevel(0–1)
  constructor(engine, input, { onNote, onLevel }) {
    this.engine = engine
    this.input = input
    this.onNote = onNote
    this.onLevel = onLevel
    this.latencySec = 0
    this.node = null
    this.source = null
    this.collecting = null // during calibration: the arrival times of the clicks heard
    this.leaks = new Map() // voice id → how much of it lands in the bass band
    this.voice = null
    this.kind = 'mic'
    this.takes = new Map() // requests for a recording still being answered: id → resolve
    this.nextTake = 0
  }

  // Throws if the input is refused or unavailable.
  async start(deviceId) {
    const source = await this.input.open(deviceId)
    try {
      await this._connect(source)
    } catch (error) {
      this.input.close() // hand the input back if the listener could not be set up
      throw error
    }
  }

  async _connect(source) {
    const ctx = this.engine.ctx
    const { default: url } = await import('./pocket.worklet.js?worker&url')
    await ctx.audioWorklet.addModule(url)
    this.source = source
    this.node = new AudioWorkletNode(ctx, 'pocket', {
      numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'max', channelInterpretation: 'discrete',
    })
    this.node.port.onmessage = (e) => this._message(e.data)
    source.connect(this.node)
    this._configure()
  }

  stop() {
    if (this.node) {
      try { this.source?.disconnect(this.node) } catch { /* the input was already closed */ }
      this.node.port.close()
      this.input.close()
    }
    this.node = null
    this.source = null
  }

  // 'line' for a cable, 'mic' for a microphone, which also hears the click.
  setSource(kind) {
    this.kind = kind
    this._configure()
  }

  // Which click a microphone may hear leaking in, so the detector can discount it.
  setVoice(id) {
    this.voice = id
    this._configure()
  }

  setLatency(ms) {
    this.latencySec = ms / 1000
  }

  _configure() {
    if (!this.node) return
    let leak = 0
    if (this.kind === 'mic' && this.voice) {
      if (!this.leaks.has(this.voice)) {
        const sr = this.engine.ctx.sampleRate
        this.leaks.set(this.voice, leakOf(renderVoice(this.voice, sr).down.data, sr))
      }
      leak = this.leaks.get(this.voice)
    }
    this.node.port.postMessage({ source: this.kind, leak, mode: 'bass' })
  }

  // What the browser reports for the trip from click to input, in ms. A starting point only:
  // browsers under-report it, which is why there is a calibration.
  estimateLatency() {
    return Math.round((this.engine.outputLatency() + this.input.latency()) * 1000)
  }

  _message(data) {
    if (data.type === 'level') {
      this.onLevel?.(Math.min(1, data.level))
    } else if (data.type === 'take') {
      this.takes.get(data.id)?.({ data: data.data, startsAt: data.startsAt })
      this.takes.delete(data.id)
    } else if (data.type === 'note') {
      if (this.collecting) {
        this.collecting.push(data.time)
        return
      }
      // While a take plays back, what the input hears is the playback, not the player.
      if (!this.engine.running || this.engine.replaying) return
      // When the note was played, in the click's own time: the arrival minus the round trip.
      const time = data.time - this.latencySec
      const offset = offsetFromGrid(this.engine.grid, time, MAX_OFFSET_SEC)
      if (offset !== null) this.onNote?.({ offsetMs: offset * 1000, time })
    }
  }

  // What the player played over the engine's last take, to lay back over it:
  // { data, startsAt, latencySec }, or null if nothing was kept. The audio never leaves the page.
  recording(take) {
    if (!this.node || !take) return Promise.resolve(null)
    const id = this.nextTake++
    const latencySec = this.latencySec
    return new Promise((resolve) => {
      const giveUp = setTimeout(() => { this.takes.delete(id); resolve(null) }, 1500)
      this.takes.set(id, (found) => {
        clearTimeout(giveUp)
        resolve(found.data.length > 0 ? { ...found, latencySec } : null)
      })
      // What was played against the click at time t reached the input `latencySec` later.
      this.node.port.postMessage({ take: { id, from: take.from + latencySec, to: take.to + latencySec } })
    })
  }

  // Plays a run of clicks and listens for them, to measure the delay between the two. The click has
  // to reach the input: through the air to a microphone, or down a cable from the output to the input.
  // Returns the delay in ms, or null if the clicks were not heard.
  async calibrate() {
    if (!this.node || this.engine.running) return null
    this.node.port.postMessage({ mode: 'click' })
    this.collecting = []
    const times = this.engine.calibrationClicks(8, 0.3)
    if (times.length === 0) return null
    const ctx = this.engine.ctx
    await new Promise((resolve) => setTimeout(resolve, (times[times.length - 1] - ctx.currentTime + 0.6) * 1000))
    const heard = this.collecting
    this.collecting = null
    this._configure()

    // Pair each click with the first arrival after it, within half a second.
    const delays = []
    for (const time of times) {
      const arrival = heard.find((t) => t > time && t - time < 0.45)
      if (arrival !== undefined) delays.push(arrival - time)
    }
    if (delays.length < 5) return null
    return Math.round(median(delays) * 1000)
  }
}
