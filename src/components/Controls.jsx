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
      onPointerDown={(e) => { if (e.button === 0) onTap() }}
      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) onTap() }}
      onPointerUp={(e) => e.currentTarget.blur()}
    >
      <span className="tap-grip" aria-hidden="true" />
      <span className="tap-label">Tap</span>
    </button>
  )
}
