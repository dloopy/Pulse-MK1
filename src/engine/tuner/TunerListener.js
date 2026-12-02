// Connects the input to the pitch tracker and hands its readings on.
export class TunerListener {
  // onReading(reading | null, level): reading is { hz, level, clarity, heldSec }, null for silence.
  constructor(engine, input, { onReading }) {
    this.engine = engine
    this.input = input
    this.onReading = onReading
    this.node = null
    this.source = null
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
    const { default: url } = await import('./tuner.worklet.js?worker&url')
    await ctx.audioWorklet.addModule(url)
    this.source = source
    this.node = new AudioWorkletNode(ctx, 'tuner', {
      numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'max', channelInterpretation: 'discrete',
    })
    this.node.port.onmessage = (e) => this.onReading(e.data.reading, Math.min(1, e.data.level))
    source.connect(this.node)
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
}
