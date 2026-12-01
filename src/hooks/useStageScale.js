import { useEffect, useState } from 'react'

// The device is drawn at one fixed size and scaled as a whole to fit the window, like a photo of an object.
export function fitScale(viewW, viewH, { width, height, marginX, marginY, max }) {
  const scale = Math.min((viewW - marginX * 2) / width, (viewH - marginY * 2) / height, max)
  return Math.max(0.4, scale)
}

export function useStageScale(size) {
  const measure = () => {
    const wide = window.innerWidth >= 720
    return fitScale(window.innerWidth, window.innerHeight, {
      ...size, marginX: wide ? 40 : 12, marginY: wide ? 64 : 12, max: 1.3,
    })
  }
  const [scale, setScale] = useState(measure)
  useEffect(() => {
    const update = () => setScale(measure())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height])
  return scale
}
