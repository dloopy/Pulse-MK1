import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { useRotary } from '../hooks/useRotary'

const TICKS = 60

// The one wheel. Turning it changes whatever the screen is showing; its centre starts and stops the click.
export const Wheel = forwardRef(function Wheel({ engine, field, range, value, valueText, label, running, onStep, onToggle }, ref) {
  const ringRef = useRef(null)
  const turnRef = useRef(null)
  const glowRef = useRef(null)
  const rotation = useRef(0)

  const rotate = (deg) => {
    rotation.current += deg
    if (turnRef.current) turnRef.current.style.transform = `rotate(${rotation.current}deg)`
  }

  // Lets keyboard steps turn the drawn wheel too.
  useImperativeHandle(ref, () => ({ nudge: (steps) => rotate(steps * field.detent) }), [field])
  useRotary(ringRef, { detent: field.detent, onStep, onRotate: rotate })

  // The lamp under the centre button beats with the click.
  useEffect(() => engine.onTick((tick) => {
    if (tick.sub !== 0 || tick.silent) return
    const strong = tick.kind === 'down' || tick.kind === 'accent'
    glowRef.current?.animate?.(
      [{ opacity: 1, transform: `scale(${strong ? 1.22 : 1.1})` }, { opacity: 0.55, transform: 'scale(1)' }],
      { duration: 260, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
    )
  }), [engine])

  return (
    <div className="wheel">
      <svg className="wheel-scale" viewBox="-108 -108 216 216" aria-hidden="true">
        {Array.from({ length: TICKS }, (_, i) => (
          <line key={i} y1={-106.5} y2={i % 5 === 0 ? -100.5 : -103.5} transform={`rotate(${(i * 360) / TICKS})`} />
        ))}
      </svg>
      <div
        ref={ringRef} className="wheel-ring" role="slider" tabIndex={0}
        aria-label={label} aria-valuemin={range.min} aria-valuemax={range.max} aria-valuenow={value} aria-valuetext={valueText}
        onPointerUp={(e) => e.currentTarget.blur()}
      >
        <div ref={turnRef} className="wheel-turn"><span className="wheel-dimple" /></div>
      </div>
      <button
        type="button" className="wheel-centre" data-running={running}
        aria-label={running ? 'Stop' : 'Start'} aria-pressed={running}
        onClick={onToggle} onPointerUp={(e) => e.currentTarget.blur()}
      >
        <span ref={glowRef} className="wheel-glow" />
        <svg viewBox="0 0 24 24" aria-hidden="true">
          {running ? <rect x="7" y="7" width="10" height="10" rx="1.5" /> : <path d="M9 6.5v11l9-5.5z" />}
        </svg>
      </button>
    </div>
  )
})
