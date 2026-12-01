// Runs in the audio thread: listens to the microphone and reports when each note starts,
// stamped with the audio clock.
import { OnsetDetector } from './onset.js'

const LEVEL_EVERY = 0.05 // seconds between input-level reports

class PocketProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.mode = 'bass'
    this.leak = 0
    this.detector = new OnsetDetector(sampleRate, this.mode, this.leak)
    this.peak = 0
    this.nextLevelAt = 0
    // { mode } switches between listening for the bass and for the click; { leak } says how much of
    // the current click voice reaches the bass band.
    this.port.onmessage = (e) => {
      if (e.data.mode !== undefined) this.mode = e.data.mode
      if (e.data.leak !== undefined) this.leak = e.data.leak
      this.detector = new OnsetDetector(sampleRate, this.mode, this.leak)
    }
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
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
