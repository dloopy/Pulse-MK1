// Runs in the audio thread: listens to the input and reports when each note starts,
// stamped with the audio clock.
import { createChannelPicker } from '../input/channel.js'
import { createDetector } from './onset.js'

const LEVEL_EVERY = 0.05 // seconds between input-level reports
const KEEP_SEC = 45      // how much of the input is kept in memory, for listening back

class PocketProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.options = { source: 'mic', mode: 'bass', leak: 0 }
    this.detector = createDetector(sampleRate, this.options)
    this.pick = createChannelPicker()
    this.peak = 0
    this.nextLevelAt = 0
    // The last KEEP_SEC of the input, held in memory only, so the player can hear a take back.
    // Sample n of the audio clock sits at index n modulo the length.
    this.kept = new Float32Array(Math.round(sampleRate * KEEP_SEC))
    this.latest = -1 // the audio clock's count of the newest sample kept
    this.port.onmessage = (e) => {
      if (e.data.take) {
        this._sendTake(e.data.take)
        return
      }
      // Any of { source, mode, leak }: what is plugged in, whether to listen for the bass or for the
      // click (calibration), and how much of the current click voice reaches the bass band.
      this.options = { ...this.options, ...e.data }
      this.detector = createDetector(sampleRate, this.options)
    }
  }

  // Hand over what was played between two moments of the audio clock, or as much of it as is still kept.
  _sendTake({ id, from, to }) {
    const size = this.kept.length
    const first = Math.max(Math.round(from * sampleRate), this.latest - size + 1, 0)
    const last = Math.min(Math.round(to * sampleRate), this.latest)
    const data = new Float32Array(Math.max(0, last - first + 1))
    for (let i = 0; i < data.length; i++) data[i] = this.kept[(first + i) % size]
    this.port.postMessage({ type: 'take', id, data, startsAt: first / sampleRate }, [data.buffer])
  }

  process(inputs) {
    const channel = this.pick(inputs[0])
    if (!channel) return true
    const size = this.kept.length
    for (let i = 0; i < channel.length; i++) {
      this.peak = Math.max(this.peak, Math.abs(channel[i]))
      this.kept[(currentFrame + i) % size] = channel[i]
    }
    this.latest = currentFrame + channel.length - 1
    for (const note of this.detector.process(channel)) {
      this.port.postMessage({ type: 'note', time: currentTime + note.offset / sampleRate, level: note.level })
    }
    if (currentTime >= this.nextLevelAt) {
      this.port.postMessage({ type: 'level', level: this.peak })
      this.peak = 0
      this.nextLevelAt = currentTime + LEVEL_EVERY
    }
    return true
  }
}

registerProcessor('pocket', PocketProcessor)
