import { useEffect, useRef, useState } from 'react'
import { TunerListener } from '../engine/tuner/TunerListener'

// Runs the tuner while `on`. The readings arrive about 47 times a second, far too often to render
// from, so they are kept in a ref for the display to read on each frame. Returns:
//   status: 'off' | 'starting' | 'listening' | 'blocked' | 'unsupported'
//   readingRef: { reading, level, at } — reading is { hz, heldSec, … } or null for silence;
//               `at` is when it arrived (performance.now)
export function useTuner(engine, input, { on, deviceId, onOpen }) {
  const [status, setStatus] = useState('off')
  const readingRef = useRef({ reading: null, level: 0, at: 0 })
  const opened = useRef(onOpen)
  opened.current = onOpen

  useEffect(() => {
    if (!on) return undefined
    let cancelled = false
    const listener = new TunerListener(engine, input, {
      onReading: (reading, level) => { readingRef.current = { reading, level, at: performance.now() } },
    })
    setStatus('starting')
    listener.start(deviceId).then(() => {
      if (cancelled) { listener.stop(); return }
      setStatus('listening')
      opened.current()
    }).catch((error) => {
      if (!cancelled && error?.message !== 'cancelled') setStatus(error?.message === 'unsupported' ? 'unsupported' : 'blocked')
    })
    return () => {
      cancelled = true
      listener.stop()
      readingRef.current = { reading: null, level: 0, at: 0 }
      setStatus('off')
    }
  }, [engine, input, on, deviceId])

  return { status, readingRef }
}
