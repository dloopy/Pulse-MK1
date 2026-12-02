import { useCallback, useEffect, useRef, useState } from 'react'
import { PocketListener } from '../engine/pocket/PocketListener'

const KEEP = 16 // notes shown and averaged

// Runs the pocket meter while `on`. Returns:
//   status: 'off' | 'starting' | 'listening' | 'calibrating' | 'blocked' | 'unsupported'
//   notes:  the last few notes heard, as { id, offsetMs } (positive = late)
//   levelRef: the input level, 0–1, updated without re-rendering
//   calibrate(): measures the click-to-input delay; resolves to ms or null
//   clear(): forget the notes heard so far
export function usePocket(engine, input, { on, deviceId, source, voice, latencyMs, onEstimate, onOpen }) {
  const [status, setStatus] = useState('off')
  const [notes, setNotes] = useState([])
  const levelRef = useRef(0)
  const listenerRef = useRef(null)
  const nextId = useRef(0)
  const callbacks = useRef({})
  callbacks.current = { onEstimate, onOpen }

  useEffect(() => {
    if (!on) return undefined
    let cancelled = false
    const listener = new PocketListener(engine, input, {
      onNote: ({ offsetMs }) => setNotes((list) => [...list.slice(1 - KEEP), { id: nextId.current++, offsetMs }]),
      onLevel: (level) => { levelRef.current = level },
    })
    setStatus('starting')
    setNotes([])
    listener.start(deviceId).then(() => {
      if (cancelled) { listener.stop(); return }
      listenerRef.current = listener
      setStatus('listening')
      callbacks.current.onEstimate(listener.estimateLatency())
      callbacks.current.onOpen()
    }).catch((error) => {
      if (!cancelled && error?.message !== 'cancelled') setStatus(error?.message === 'unsupported' ? 'unsupported' : 'blocked')
    })
    return () => {
      cancelled = true
      listener.stop()
      listenerRef.current = null
      levelRef.current = 0
      setStatus('off')
    }
  }, [engine, input, on, deviceId])

  useEffect(() => { listenerRef.current?.setSource(source) }, [source, status])
  useEffect(() => { listenerRef.current?.setVoice(voice) }, [voice, status])
  useEffect(() => { if (latencyMs !== null) listenerRef.current?.setLatency(latencyMs) }, [latencyMs, status])

  const calibrate = useCallback(async () => {
    const listener = listenerRef.current
    if (!listener) return null
    setStatus('calibrating')
    const ms = await listener.calibrate()
    if (listenerRef.current === listener) setStatus('listening')
    return ms
  }, [])

  const clear = useCallback(() => setNotes([]), [])

  return { status, notes, levelRef, calibrate, clear }
}
