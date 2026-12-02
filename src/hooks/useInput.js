import { useCallback, useEffect, useState } from 'react'
import { AudioInput, listInputs } from '../engine/input/AudioInput'

// The shared audio input and the list of inputs the browser offers.
// The list is empty until the player has allowed an input once: browsers hide the names before that.
export function useInput(engine) {
  const [input] = useState(() => new AudioInput(engine))
  const [inputs, setInputs] = useState([])

  const refresh = useCallback(() => {
    listInputs().then(setInputs).catch(() => setInputs([]))
  }, [])

  useEffect(() => {
    refresh()
    const devices = globalThis.navigator?.mediaDevices
    devices?.addEventListener?.('devicechange', refresh)
    return () => devices?.removeEventListener?.('devicechange', refresh)
  }, [refresh])

  return { input, inputs, refresh }
}
