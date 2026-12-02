import { KINDS, VOICES, renderVoice } from '../engine/voices'
import { exposure, peak } from '../engine/dsp'

const SR = 48000
const rendered = Object.fromEntries(VOICES.map((v) => [v.id, renderVoice(v.id, SR)]))
const loud = (id, kind) => exposure(rendered[id][kind].data, SR)

describe.each(VOICES.map((v) => v.id))('%s', (id) => {
  const set = rendered[id]

  it('never clips and contains only real numbers', () => {
    for (const kind of KINDS) {
      const { data } = set[kind]
      expect(data.every(Number.isFinite)).toBe(true)
      expect(peak(data)).toBeLessThanOrEqual(0.9)
    }
  })

  it('is loud enough to be heard', () => {
    // The first Pulse peaked at about 0.03 on a normal beat, which is why its woodblock vanished.
    expect(peak(set.beat.data)).toBeGreaterThan(0.15)
    expect(peak(set.down.data)).toBeGreaterThan(0.25)
  })

  it('starts and ends in silence, so it never clicks at its edges', () => {
    for (const kind of KINDS) {
      const { data } = set[kind]
      expect(Math.abs(data[0])).toBeLessThan(0.02)
      expect(Math.abs(data[data.length - 1])).toBeLessThan(0.001)
    }
  })

  it('renders the same samples every time', () => {
    expect(renderVoice(id, SR).down.data).toEqual(set.down.data)
  })

  it('says how early to start it so that it lands on the beat', () => {
    for (const kind of KINDS) {
      expect(set[kind].lead).toBeGreaterThanOrEqual(0)
      expect(set[kind].lead).toBeLessThan(0.02)
    }
  })
})

describe('balance between voices', () => {
  it('an accent is louder than a beat, a ghost note much quieter', () => {
    for (const { id } of VOICES) {
      expect(loud(id, 'down')).toBeGreaterThan(loud(id, 'accent'))
      expect(loud(id, 'accent')).toBeGreaterThan(loud(id, 'beat'))
      expect(loud(id, 'beat') - loud(id, 'soft')).toBeGreaterThan(8)
      expect(loud(id, 'beat') - loud(id, 'sub')).toBeGreaterThan(5)
    }
  })

  it('switching voice does not jump in loudness', () => {
    // Each voice is matched to the same target, then trimmed by its own `trim`.
    for (const voice of VOICES) {
      expect(loud(voice.id, 'beat') - voice.trim).toBeGreaterThan(-31)
      expect(loud(voice.id, 'beat') - voice.trim).toBeLessThan(-28)
    }
  })

  it('the shaker, which swells into the beat, is started early; a click is not', () => {
    expect(rendered.shaker.beat.lead).toBeGreaterThan(0.004)
    expect(rendered.click.beat.lead).toBeLessThan(0.001)
  })
})
