// Runs in the audio thread: follows the pitch of whatever is being played into the input.
import { createChannelPicker } from '../input/channel.js'
import { PitchTracker } from './pitch.js'

class TunerProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.tracker = new PitchTracker(sampleRate)
    this.pick = createChannelPicker()
    this.peak = 0
  }

  process(inputs) {
    const channel = this.pick(inputs[0])
    if (!channel) return true
    for (let i = 0; i < channel.length; i++) this.peak = Math.max(this.peak, Math.abs(channel[i]))
    const reading = this.tracker.process(channel)
    if (reading !== undefined) {
      this.port.postMessage({ reading, level: this.peak })
      this.peak = 0
    }
    return true
  }
}

registerProcessor('tuner', TunerProcessor)
