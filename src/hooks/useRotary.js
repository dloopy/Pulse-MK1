import { useEffect, useRef } from 'react'

// Turn a run of small movements into whole steps, keeping the remainder for the next movement.
export function accumulate(acc, delta, detent) {
  const total = acc + delta
  const steps = Math.trunc(total / detent)
  return { steps, acc: total - steps * detent }
}

const angleAt = (el, x, y) => {
  const r = el.getBoundingClientRect()
  return (Math.atan2(y - (r.top + r.height / 2), x - (r.left + r.width / 2)) * 180) / Math.PI
}

// Makes an element behave like a wheel: drag around its centre, or scroll over it.
// `detent` is degrees per step; `onStep(steps)` gets whole steps; `onRotate(deg)` gets every movement
// so the wheel can be drawn turning.
export function useRotary(ref, { detent, onStep, onRotate }) {
  const latest = useRef({})
  latest.current = { detent, onStep, onRotate }

  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    let last = null
    let acc = 0

    const move = (deg) => {
      const { detent: d, onStep: step, onRotate: rotate } = latest.current
      rotate?.(deg)
      const next = accumulate(acc, deg, d)
      acc = next.acc
      if (next.steps !== 0) {
        step(next.steps)
        // Each notch of the wheel is felt under the finger, on phones that can.
        navigator.vibrate?.(4)
      }
    }

    const down = (e) => {
      if (e.button > 0) return
      el.setPointerCapture(e.pointerId)
      last = angleAt(el, e.clientX, e.clientY)
      acc = 0
      el.dataset.turning = 'true'
    }
    const drag = (e) => {
      if (last === null) return
      const angle = angleAt(el, e.clientX, e.clientY)
      let delta = angle - last
      if (delta > 180) delta -= 360
      if (delta < -180) delta += 360
      last = angle
      move(delta)
    }
    const up = () => {
      last = null
      delete el.dataset.turning
    }
    // One notch of a mouse wheel is about 100px; a trackpad sends many small deltas.
    const wheel = (e) => {
      e.preventDefault()
      move((-e.deltaY / 100) * latest.current.detent)
    }

    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', drag)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', drag)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('wheel', wheel)
    }
  }, [ref])
}
