// Shared timing for the drawings on the glass. Every scene is redrawn from the audio clock, so what
// moves on screen is what is being heard.
import { useEffect, useRef } from 'react'

// Calls `draw(seconds, deltaSeconds)` on every frame while the component is mounted.
// `draw` may change between renders; the latest one is always used.
export function useFrame(draw) {
  const latest = useRef(draw)
  latest.current = draw
  useEffect(() => {
    let raf = 0
    let last = 0
    const frame = (ms) => {
      const t = ms / 1000
      latest.current(t, last ? Math.min(0.05, t - last) : 0)
      last = t
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])
}

// Where the beat is. While the click runs this is the engine's own position; while it is stopped,
// a silent clock at the set tempo, so a setting can be previewed moving before pressing start.
export function beatClock(engine, bpm) {
  const pos = engine.position()
  if (pos.running) return { ...pos, live: true }
  const beats = (performance.now() / 1000) * (bpm / 60)
  return { running: false, live: false, beat: Math.floor(beats), frac: beats % 1, bar: 0, nextSounds: true, phase: 'idle' }
}

export const clamp01 = (v) => Math.min(1, Math.max(0, v))
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (t) => { const x = clamp01(t); return x * x * (3 - 2 * x) }

// A value that chases its target like a weight on a spring: it overshoots a little and settles.
export function spring(stiffness = 220, damping = 18) {
  let value = 0
  let velocity = 0
  return {
    get value() { return value },
    set(v) { value = v; velocity = 0 },
    kick(v) { velocity += v },
    step(target, dt) {
      const accel = stiffness * (target - value) - damping * velocity
      velocity += accel * dt
      value += velocity * dt
      return value
    },
  }
}

// How a striker moves through one beat. If this beat sounded it rebounds off the hit; it then hangs
// at rest; if the next beat will sound it winds up and comes down to land exactly on it.
// Returns 0 at contact, REST while waiting and 1 fully raised.
export const REST = 0.4
export function strike(frac, didHit, willHit) {
  if (frac < 0.25) return didHit ? REST * Math.sin((Math.PI / 2) * (frac / 0.25)) : REST
  if (!willHit || frac < 0.5) return REST
  if (frac < 0.8) return lerp(REST, 1, smooth((frac - 0.5) / 0.3))
  return 1 - ((frac - 0.8) / 0.2) ** 2
}

// How hard each kind of click lands, for drawings that react to it.
export const HIT = { down: 1, accent: 0.9, beat: 0.7, soft: 0.3, sub: 0.28 }
