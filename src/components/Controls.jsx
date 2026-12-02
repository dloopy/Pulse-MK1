import { useEffect, useRef, useState } from 'react'

// A latching key: pressed once it stays down and hands the wheel to its setting.
// Dark keys also carry a lamp, lit while their feature is on.
export function KeyCap({ label, selected, lit, hasLamp, tone, onPress }) {
  const state = hasLamp ? `, ${lit ? 'on' : 'off'}` : ''
  return (
    <button
      type="button" className="key" data-tone={tone} data-selected={selected}
      aria-label={`${label}${state}`} aria-expanded={selected}
      onClick={onPress} onPointerUp={(e) => e.currentTarget.blur()}
    >
      {hasLamp && <span className="key-lamp" data-lit={lit} />}
      <span className="key-label">{label}</span>
    </button>
  )
}

// A pad big enough to hit without looking, for tapping the tempo in.
export function TapPad({ onTap }) {
  return (
    <button
      type="button" className="tap" aria-label="Tap tempo"
      onPointerDown={(e) => { if (!(e.button > 0)) onTap() }}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) onTap() }}
      onPointerUp={(e) => e.currentTarget.blur()}
    >
      <span className="tap-grip" aria-hidden="true" />
      <span className="tap-label">Tap</span>
    </button>
  )
}

const HOLD_MS = 600

// One of the five setup buttons. A press recalls its setup; holding it stores the current one,
// as on a car radio. A bar fills along the button while it is held, so storing is never a surprise.
function SetupButton({ index, active, onRecall, onStore }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(0)
  const stored = useRef(false) // whether this press has already stored

  const begin = () => {
    stored.current = false
    setHolding(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      stored.current = true
      setHolding(false)
      onStore(index)
    }, HOLD_MS)
  }
  const cancel = () => {
    clearTimeout(timer.current)
    setHolding(false)
  }
  const end = () => {
    if (!holding) return
    cancel()
    if (!stored.current) onRecall(index)
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  const isPress = (e) => e.key === 'Enter' || e.key === ' '
  return (
    <button
      type="button" className="setup" data-active={active} data-holding={holding}
      aria-label={`Setup ${index + 1}${active ? ', in use' : ''}`}
      aria-description="Press to recall. Hold, or press Shift and Enter, to store the current settings."
      onPointerDown={(e) => { if (!(e.button > 0)) begin() }}
      onPointerUp={(e) => { end(); e.currentTarget.blur() }}
      onPointerLeave={cancel} onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!isPress(e) || e.repeat) return
        e.preventDefault()
        if (e.shiftKey) onStore(index)
        else begin()
      }}
      onKeyUp={(e) => { if (isPress(e)) end() }}
      // Assistive technology presses a button without a pointer or a key: that is a plain recall.
      onClick={(e) => { if (e.detail === 0 && !holding && !stored.current) onRecall(index) }}
    >
      <span className="setup-lamp" />
      <span className="setup-number">{index + 1}</span>
    </button>
  )
}

export function SetupRow({ count, activeIndex, onRecall, onStore }) {
  return (
    <div className="setups" role="group" aria-label="Setups">
      <p className="setups-print" aria-hidden="true"><span>Setups</span><span>Hold to store</span></p>
      <div className="setups-row">
        {Array.from({ length: count }, (_, i) => (
          <SetupButton key={i} index={i} active={i === activeIndex} onRecall={onRecall} onStore={onStore} />
        ))}
      </div>
    </div>
  )
}
