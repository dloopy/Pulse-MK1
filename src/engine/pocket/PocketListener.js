// Listens to the player through the microphone and measures how far each note lands from the click.
// Nothing is recorded or sent anywhere: the audio is analysed on the spot and discarded.
import { offsetFromGrid } from '../music'
import { renderVoice } from '../voices'
import { leakOf } from './onset'

const MAX_OFFSET_SEC = 0.12
const FALLBACK_INPUT_LATENCY_SEC = 0.012

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function pocketSupported() {
  return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.AudioWorkletNode)
}

export class PocketListener {
  // onNote({ offsetMs }), onLevel(0–1)
  constructor(engine, { onNote, onLevel }) {
    this.engine = engine
    this.onNote = onNote
    this.onLevel = onLevel
    this.latencySec = 0
    this.stream = null
    this.node = null
    this.source = null
    this.collecting = null // during calibration: the arrival times of the clicks heard
    this.leaks = new Map() // voice id → how much of it lands in the bass band
    this.voice = null
  }

  // Tell the detector which click it may hear leaking in, so it can discount it.
  setVoice(id) {
    this.voice = id
    if (!this.node) return
    if (!this.leaks.has(id)) {
      const sr = this.engine.ctx.sampleRate
      this.leaks.set(id, leakOf(renderVoice(id, sr).down.data, sr))
    }
    this.node.port.postMessage({ leak: this.leaks.get(id) })
  }

  // Throws if the microphone is refused or unavailable.
  async start() {
    const ctx = this.engine.unlock()
    if (!ctx || !pocketSupported()) throw new Error('unsupported')
    // Everything a phone call wants switched on is wrong for music: it smears and delays the notes.
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    })
    if (navigator.audioSession) {
      try { navigator.audioSession.type = 'play-and-record' } catch { /* older Safari */ }
    }
    const { default: url } = await import('./pocket.worklet.js?worker&url')
    await ctx.audioWorklet.addModule(url)
    this.source = ctx.createMediaStreamSource(this.stream)
    this.node = new AudioWorkletNode(ctx, 'pocket', { numberOfInputs: 1, numberOfOutputs: 0 })
    this.node.port.onmessage = (e) => this._message(e.data)
    this.source.connect(this.node)
    if (this.voice) this.setVoice(this.voice)
  }

  stop() {
    this.source?.disconnect()
    this.node?.port.close()
    this.stream?.getTracks().forEach((track) => track.stop())
    this.source = null
    this.node = null
    this.stream = null
    if (globalThis.navigator?.audioSession) {
      try { navigator.audioSession.type = 'playback' } catch { /* older Safari */ }
    }
  }

  setLatency(ms) {
    this.latencySec = ms / 1000
  }

  // What the browser reports for the trip from click to microphone, in ms. A starting point only:
  // browsers under-report it, which is why there is a calibration.
  estimateLatency() {
    const input = this.stream?.getAudioTracks()[0]?.getSettings?.().latency ?? FALLBACK_INPUT_LATENCY_SEC
    return Math.round((this.engine.outputLatency() + input) * 1000)
  }

  _message(data) {
    if (data.type === 'level') {
      this.onLevel?.(Math.min(1, data.level))
    } else if (data.type === 'note') {
      if (this.collecting) {
        this.collecting.push(data.time)
        return
      }
      // When the note was played, in the click's own time: the arrival minus the round trip.
      const offset = offsetFromGrid(this.engine.grid, data.time - this.latencySec, MAX_OFFSET_SEC)
      if (offset !== null && this.engine.running) this.onNote?.({ offsetMs: offset * 1000 })
    }
  }

  // Plays a run of clicks and listens for them, to measure the delay between the two.
  // Needs the click to reach the microphone: speakers, or a headphone held up to it.
  // Returns the delay in ms, or null if the clicks could not be heard.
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
    this.node?.port.postMessage({ mode: 'bass' })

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
