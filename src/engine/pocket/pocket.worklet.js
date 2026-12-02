// Runs in the audio thread: listens to the input and reports when each note starts,
// stamped with the audio clock.
import { createChannelPicker } from '../input/channel.js'
import { createDetector } from './onset.js'

const LEVEL_EVERY = 0.05 // seconds between input-level reports

class PocketProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.options = { source: 'mic', mode: 'bass', leak: 0 }
    this.detector = createDetector(sampleRate, this.options)
    this.pick = createChannelPicker()
    this.peak = 0
    this.nextLevelAt = 0
    // Any of { source, mode, leak }: what is plugged in, whether to listen for the bass or for the
    // click (calibration), and how much of the current click voice reaches the bass band.
    this.port.onmessage = (e) => {
      this.options = { ...this.options, ...e.data }
      this.detector = createDetector(sampleRate, this.options)
    }
  }

  process(inputs) {
    const channel = this.pick(inputs[0])
    if (!channel) return true
    for (let i = 0; i < channel.length; i++) this.peak = Math.max(this.peak, Math.abs(channel[i]))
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
