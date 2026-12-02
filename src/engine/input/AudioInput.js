// The audio coming into Pulse: a microphone, or an interface with a bass plugged into it.
// The tuner and Pocket both listen through this, so the input is opened once and shared.

// What a call would want switched on is wrong for music: echo cancelling, noise removal and automatic
// gain all smear, delay or reshape the notes. Two channels are asked for because an interface often
// puts the instrument on its second input.
const constraints = (deviceId) => ({
  audio: {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: { ideal: 2 },
  },
})

export function inputSupported() {
  return Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.AudioWorkletNode)
}

// Whether an input is a microphone or a cable, going by its name. Built-in and headset microphones
// say so; an interface is named after itself ("Scarlett 2i2", "USB Audio CODEC").
export function guessSource(label = '') {
  return /mic|built-?in|internal|macbook|imac|iphone|ipad|airpods|headset|webcam|camera|default/i.test(label) ? 'mic' : 'line'
}

// The audio inputs the browser knows of. Their names are only given once the player has allowed one.
export async function listInputs() {
  if (!globalThis.navigator?.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.label)
    .map((d) => ({ deviceId: d.deviceId, label: d.label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '') }))
}

export class AudioInput {
  constructor(engine) {
    this.engine = engine
    this.users = 0
    this.deviceId = undefined
    this.stream = null
    this.source = null
    this.opening = null
  }

  // Open the input (or join it if it is already open on the same device) and return its source node.
  // Throws if the player refuses, or the device has gone.
  async open(deviceId = null) {
    this.users += 1
    if (this.source && this.deviceId === deviceId) return this.source
    if (this.opening && this.deviceId === deviceId) return this.opening
    this._stop()
    this.deviceId = deviceId
    this.opening = (async () => {
      const ctx = this.engine.unlock()
      if (!ctx || !inputSupported()) throw new Error('unsupported')
      let stream
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints(deviceId))
      } catch (error) {
        // A remembered device that has been unplugged: fall back to whatever the system offers.
        if (!deviceId || error?.name !== 'OverconstrainedError') throw error
        stream = await navigator.mediaDevices.getUserMedia(constraints(null))
      }
      if (this.deviceId !== deviceId || this.users === 0) {
        stream.getTracks().forEach((track) => track.stop())
        throw new Error('cancelled')
      }
      // On iPhones, recording needs the page to say it both plays and records.
      if (navigator.audioSession) {
        try { navigator.audioSession.type = 'play-and-record' } catch { /* older Safari */ }
      }
      this.stream = stream
      this.source = ctx.createMediaStreamSource(stream)
      return this.source
    })()
    try {
      return await this.opening
    } catch (error) {
      this.users = Math.max(0, this.users - 1)
      throw error
    } finally {
      this.opening = null
    }
  }

  close() {
    this.users = Math.max(0, this.users - 1)
    if (this.users === 0) this._stop()
  }

  // What the browser reports for the delay of this input, in seconds.
  latency() {
    return this.stream?.getAudioTracks()[0]?.getSettings?.().latency ?? 0.012
  }

  label() {
    return this.stream?.getAudioTracks()[0]?.label ?? ''
  }

  _stop() {
    this.source?.disconnect()
    this.stream?.getTracks().forEach((track) => track.stop())
    this.source = null
    this.stream = null
    if (globalThis.navigator?.audioSession) {
      try { navigator.audioSession.type = 'playback' } catch { /* older Safari */ }
    }
  }
}
