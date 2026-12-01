import { useCallback, useEffect, useState } from 'react'
import { MetronomeEngine } from '../engine/MetronomeEngine'

const STOPPED = Object.freeze({ running: false, phase: 'idle', bar: 0, beat: 0, rest: false, bpm: null, countBeat: 0 })

const sameTransport = (a, b) =>
  a.running === b.running && a.phase === b.phase && a.bar === b.bar && a.beat === b.beat &&
  a.rest === b.rest && a.bpm === b.bpm && a.countBeat === b.countBeat

// Owns the engine and mirrors the parts of its state the interface renders from.
// `transport` changes once per beat; anything smoother reads `engine.position()` directly.
export function useEngine(config) {
  const [engine] = useState(() => new MetronomeEngine())
  const [transport, setTransport] = useState(STOPPED)
  const running = transport.running

  useEffect(() => { engine.configure(config) }, [engine, config])
  useEffect(() => () => engine.dispose(), [engine])

  // While running: deliver clicks to the screen and follow the beat.
  useEffect(() => {
    if (!running) return undefined
    let raf = 0
    const frame = () => {
      engine.poll()
      const p = engine.position()
      if (p.running) {
        const next = { running: true, phase: p.phase, bar: p.bar, beat: p.beat, rest: p.rest, bpm: p.bpm, countBeat: p.countBeat ?? 0 }
        setTransport((prev) => (sameTransport(prev, next) ? prev : next))
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [engine, running])

  // Coming back to the tab: the browser may have paused the audio while it was hidden.
  useEffect(() => {
    const wake = () => { if (document.visibilityState === 'visible' && engine.running) engine.unlock() }
    document.addEventListener('visibilitychange', wake)
    return () => document.removeEventListener('visibilitychange', wake)
  }, [engine])

  // Keep the display awake while the click runs: the player's hands are on the instrument.
  useEffect(() => {
    if (!running || !navigator.wakeLock) return undefined
    let lock = null
    let released = false
    const acquire = () => {
      if (document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen').then((l) => {
        if (released) l.release()
        else lock = l
      }).catch(() => {})
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      released = true
      document.removeEventListener('visibilitychange', acquire)
      lock?.release()
    }
  }, [running])

  const toggle = useCallback(() => {
    if (engine.running) {
      engine.stop()
      setTransport(STOPPED)
    } else {
      engine.start()
      if (engine.running) setTransport({ ...STOPPED, running: true, phase: engine.countTotal > 0 ? 'count' : 'play', bpm: engine.live })
    }
  }, [engine])

  return { engine, transport, toggle }
}
