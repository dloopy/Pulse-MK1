// Pulse's own numerals: each digit is a single line, drawn on a 60 × 100 grid, so the tempo reads
// like the rest of the screen's line drawing rather than like a font placed on top of it.
export const GLYPHS = {
  '0': { w: 60, d: 'M0 30A30 30 0 0 1 60 30V70A30 30 0 0 1 0 70Z' },
  '1': { w: 24, d: 'M2 20L22 2V100' },
  '2': { w: 60, d: 'M0 30A30 30 0 1 1 51.2 51.2L2 100H60' },
  '3': { w: 60, d: 'M10 12.7A22 22 0 1 1 30 44A28 28 0 1 1 3.7 81.6' },
  '4': { w: 60, d: 'M46 100V0L0 70H60' },
  '5': { w: 60, d: 'M54 0H12L8.8 46.8A30 30 0 1 1 3.2 81.5' },
  '6': { w: 60, d: 'M46 0L6.2 51.6A30 30 0 1 0 53.8 88.4A30 30 0 1 0 6.2 51.6' },
  '7': { w: 60, d: 'M2 0H60L24 100' },
  '8': { w: 60, d: 'M30 46A23 23 0 1 1 30 0A23 23 0 1 1 30 46A27 27 0 1 0 30 100A27 27 0 1 0 30 46' },
  '9': { w: 60, d: 'M14 100L53.8 48.4A30 30 0 1 0 6.2 11.6A30 30 0 1 0 53.8 48.4' },
  '/': { w: 44, d: 'M40 0L4 100' },
}

const GAP = 13 // space between glyphs, in grid units

export const canStroke = (value) => [...String(value)].every((ch) => ch in GLYPHS)

// Drawn width of a value at a given height, in screen units.
export function strokeWidthOf(value, height) {
  const chars = [...String(value)]
  const units = chars.reduce((sum, ch) => sum + GLYPHS[ch].w, 0) + GAP * (chars.length - 1)
  return (units * height) / 100
}

export function StrokeNumber({ value, x = 0, y = 0, height = 92, weight = 4.6, className = '' }) {
  const scale = height / 100
  let cursor = 0
  return (
    <g
      className={`stroke-number ${className}`}
      transform={`translate(${x} ${y}) scale(${scale})`}
      strokeWidth={weight / scale}
      aria-hidden="true"
    >
      {[...String(value)].map((ch, i) => {
        const glyph = GLYPHS[ch]
        const at = cursor
        cursor += glyph.w + GAP
        // Keyed by the character as well as its place, so a digit that changes is drawn afresh.
        return <path key={`${i}${ch}`} d={glyph.d} pathLength="1" transform={`translate(${at} 0)`} />
      })}
    </g>
  )
}
