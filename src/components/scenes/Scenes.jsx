// The small drawings beside each setting. Like the string, each one is driven by the audio clock
// and shows what the setting does, moving, rather than naming it.
import { useEffect, useRef } from 'react'
import {
  TONE_NOTES, centsFromNote, climbSteps, grouping, midiToHz, nearestNote, pocketStats, tickOffsets, tonePosition,
} from '../../engine/music'
import { HIT, beatClock, clamp01, lerp, smooth, spring, useFrame } from './frame'

// ── Climb: a staircase of tempos, and the ball that climbs it ────────────────
// Every tread is one tempo. The ball rolls along a tread as its bars go by, then hops to the next.
function stairGeometry(steps, w, h) {
  const rising = steps[steps.length - 1] >= steps[0]
  // Past a dozen steps the treads would be too small to read, so several tempos share a tread.
  const treads = Math.min(steps.length, 12)
  const tw = w / treads
  const rise = treads > 1 ? h / (treads - 1) : 0
  const yOf = (i) => (rising ? h - i * rise : i * rise)
  let d = ''
  for (let i = 0; i < treads; i++) d += `${i ? 'V' : 'M0 '}${yOf(i).toFixed(1)}H${((i + 1) * tw).toFixed(1)}`
  return { d, treads, tw, yOf, rising }
}

export function ClimbScene({ engine, from, climb, x, y, w, h, labels = false }) {
  const ballRef = useRef(null)
  const steps = climbSteps(from, climb)
  const geo = stairGeometry(steps, w, h)
  const preview = useRef(0)

  useFrame((t, dt) => {
    const pos = engine.position()
    let at // which tempo of the climb, with the fraction of its bars already played
    if (pos.running && pos.phase === 'play') {
      const index = Math.max(0, steps.indexOf(pos.bpm))
      const n = engine.cfg.meter.n
      const done = index >= steps.length - 1 ? 0.5 : (pos.climbBar + (pos.beat + pos.frac) / n) / pos.climbEvery
      at = index + clamp01(done)
    } else if (labels) {
      // Stopped, on its own page: walk the whole climb once every few seconds to show what it does.
      preview.current = (preview.current + dt * Math.max(1.2, steps.length / 3.5)) % (steps.length + 1.5)
      at = Math.min(steps.length - 0.5, preview.current)
    } else {
      at = 0.5
    }
    const scaled = (at / steps.length) * geo.treads
    const tread = Math.min(geo.treads - 1, Math.floor(scaled))
    const along = scaled - tread
    // The last tenth of a tread is the hop to the next one.
    const hop = tread < geo.treads - 1 ? smooth((along - 0.9) / 0.1) : 0
    const bx = (tread + Math.min(along, 0.9) / 0.9 * 0.82 + 0.09 + hop * 0.2) * geo.tw
    const by = lerp(geo.yOf(tread), geo.yOf(Math.min(geo.treads - 1, tread + 1)), hop) - 4.6 - Math.sin(Math.PI * hop) * 7
    ballRef.current?.setAttribute('transform', `translate(${Math.min(w - 3, bx).toFixed(2)} ${by.toFixed(2)})`)
  })

  return (
    <g className="climb-scene" transform={`translate(${x} ${y})`}>
      <path className="stair-line" d={geo.d} />
      {labels && (
        <>
          <text className="s-mini" x={0} y={geo.yOf(0) + (geo.rising ? 13 : -6)}>{steps[0]}</text>
          <text className="s-mini is-cool" x={w} y={geo.yOf(geo.treads - 1) + (geo.rising ? -7 : 13)} textAnchor="end">{steps[steps.length - 1]}</text>
        </>
      )}
      <circle ref={ballRef} className="stair-ball" r="3.4" />
    </g>
  )
}

// ── Level: a meter whose needle is kicked by every click ─────────────────────
const NEEDLE = { cx: 67, cy: 92, r: 70, from: -42, to: 42 }
const needleAngle = (v) => lerp(NEEDLE.from, NEEDLE.to, clamp01(v))
const onArc = (deg, r) => {
  const a = ((deg - 90) * Math.PI) / 180
  return [NEEDLE.cx + Math.cos(a) * r, NEEDLE.cy + Math.sin(a) * r]
}

export function LevelScene({ engine, level, x, y }) {
  const needleRef = useRef(null)
  const needle = useRef(spring(420, 16))
  const target = useRef(0)

  useEffect(() => engine.onTick((tick) => {
    if (!tick.silent) target.current = Math.max(target.current, (level / 100) * (0.55 + 0.45 * HIT[tick.kind]))
  }), [engine, level])

  useFrame((t, dt) => {
    const value = needle.current.step(target.current, dt)
    target.current *= Math.exp(-dt * 5) // the needle falls back more slowly than it jumps
    needleRef.current?.setAttribute('transform', `rotate(${needleAngle(value).toFixed(2)} ${NEEDLE.cx} ${NEEDLE.cy})`)
  })

  const ticks = Array.from({ length: 21 }, (_, i) => i / 20)
  const [mx, my] = onArc(needleAngle(level / 100), NEEDLE.r + 9)
  return (
    <svg className="level-scene" x={x} y={y} width="134" height="86" viewBox="0 0 134 86" aria-hidden="true">
      {ticks.map((v) => {
        const [x1, y1] = onArc(needleAngle(v), NEEDLE.r)
        const [x2, y2] = onArc(needleAngle(v), NEEDLE.r - (Math.round(v * 20) % 5 === 0 ? 8 : 4))
        return <line key={v} className={v > 0.8 ? 'is-hot' : undefined} x1={x1} y1={y1} x2={x2} y2={y2} />
      })}
      {/* where the level is set */}
      <circle className="level-mark" cx={mx} cy={my} r="2.2" />
      <g ref={needleRef}>
        <line className="needle" x1={NEEDLE.cx} y1={NEEDLE.cy - 14} x2={NEEDLE.cx} y2={NEEDLE.cy - NEEDLE.r + 3} />
      </g>
      <path className="needle-hub" d={`M${NEEDLE.cx - 16} 86A16 16 0 0 1 ${NEEDLE.cx + 16} 86`} />
    </svg>
  )
}

// ── Divide, swing and shift: one beat, enlarged ──────────────────────────────
// `follow` chooses what the ball does. Following the clicks, it steps through them, which shows how
// the beat is divided and swung. Following the beat, it hops from beat to beat while the clicks fall
// wherever Shift has put them, which is what the player has to do too.
export function BeatScene({ engine, bpm, per, swing, shift = 0, follow = 'clicks', x, y, w = 134 }) {
  const ballRef = useRef(null)
  const base = 58
  const clicks = tickOffsets(per, swing).map((at) => (at + shift) % 1).sort((a, b) => a - b)
  const stops = follow === 'beat' ? [0] : clicks

  useFrame(() => {
    const { frac } = beatClock(engine, bpm)
    // Find which pair of stops the ball is between, and hop between them.
    let i = stops.length - 1
    while (i > 0 && stops[i] > frac) i -= 1
    const start = frac >= stops[0] ? stops[i] : stops[stops.length - 1] - 1
    const end = frac >= stops[0] ? stops[i + 1] ?? stops[0] + 1 : stops[0]
    const f = (frac - start) / (end - start)
    const bx = (((lerp(start, end, f) % 1) + 1) % 1) * w
    const by = base - 5 - Math.sin(Math.PI * f) * (10 + (end - start) * 34) // longer gaps, higher hops
    ballRef.current?.setAttribute('transform', `translate(${bx.toFixed(2)} ${by.toFixed(2)})`)
  })

  return (
    <g className="beat-scene" transform={`translate(${x} ${y})`}>
      <path className="scene-line" d={`M0 ${base}H${w}`} />
      {clicks.map((at, i) => (at === 0
        ? null
        : <line key={`${i}-${at}`} className="scene-tick" data-main={shift > 0 && at === shift % 1} x1={at * w} x2={at * w} y1={base - 6} y2={base + 6} />))}
      <circle className="scene-dot" cx="0" cy={base} r="3.6" />
      <circle className="scene-dot" cx={w} cy={base} r="3.6" />
      <text className="s-mini" x="0" y={base + 20} textAnchor="middle">1</text>
      <text className="s-mini" x={w} y={base + 20} textAnchor="middle">2</text>
      {shift > 0 && <text className="s-mini" data-active="true" x={(shift % 1) * w} y={base - 12} textAnchor="middle">click</text>}
      <circle ref={ballRef} className="scene-ball" r="4" />
    </g>
  )
}

// ── Meter: how the bar is felt, drawn as slurs over its groups ───────────────
export function MeterScene({ accents, beat, x, y, w = 134 }) {
  const n = accents.length
  const groups = grouping(accents)
  const gap = w / n
  const base = 60
  let start = 0
  return (
    <g className="meter-scene" transform={`translate(${x} ${y})`}>
      {groups.map((size, g) => {
        const x0 = (start + 0.5) * gap
        const x1 = (start + size - 0.5) * gap
        start += size
        const lift = 10 + Math.min(18, (x1 - x0) * 0.22)
        return (
          <g key={`${g}-${size}`} className="meter-group">
            {size > 1 && <path className="scene-line" d={`M${x0} ${base - 9}Q${(x0 + x1) / 2} ${base - 9 - lift * 1.7} ${x1} ${base - 9}`} />}
            <text className="s-mini" x={(x0 + x1) / 2} y={base + 21} textAnchor="middle">{size}</text>
          </g>
        )
      })}
      {accents.map((level, i) => (
        <circle key={i} className="scene-dot" data-now={beat === i} cx={(i + 0.5) * gap} cy={base} r={level === 3 ? 3.8 : level === 0 ? 1.2 : 2.6} />
      ))}
    </g>
  )
}

// ── Count: the beats that are counted before the music starts ────────────────
export function CountScene({ n, bars, countBeat, x, y, w = 134 }) {
  const gap = Math.min(15, w / n)
  return (
    <g className="count-scene" transform={`translate(${x + w - gap * n} ${y})`}>
      {Array.from({ length: bars }, (_, bar) => Array.from({ length: n }, (_, i) => (
        <circle
          key={`${bar}-${i}`} className="scene-dot" data-now={countBeat === bar * n + i} data-first={i === 0}
          cx={(i + 0.5) * gap} cy={36 + bar * 18} r={i === 0 ? 3.6 : 2.4}
        />
      )))}
      <path className="scene-line" d={`M0 ${48 + bars * 18 - 6}H${gap * n}`} />
      <text className="s-mini" x={gap * n} y={48 + bars * 18 + 8} textAnchor="end">then play</text>
    </g>
  )
}

// ── Gap: the cycle of bars. Tap one to silence it ────────────────────────────
// A deterministic scatter, so the dropped beats in the preview stay put between frames.
const scatter = (i) => (((i * 2654435761) >>> 0) % 1000) / 1000

export function GapScene({ gap, n, bar, x, y, w = 150, onToggle }) {
  const count = gap.bars.length
  const cols = count <= 4 ? count : Math.ceil(count / 2)
  const rows = count <= 4 ? 1 : 2
  const space = 6
  const bw = (w - space * (cols - 1)) / cols
  const bh = rows === 1 ? 40 : 30
  const top = rows === 1 ? 26 : 12
  return (
    <g className="gap-scene" transform={`translate(${x} ${y})`}>
      {gap.bars.map((silent, i) => {
        const bx = (i % cols) * (bw + space)
        const by = top + Math.floor(i / cols) * (bh + space)
        const dots = Math.min(n, 6)
        return (
          <g key={i} className="gap-bar" data-silent={silent} data-now={bar !== null && bar % count === i}>
            <rect className="gap-box" x={bx} y={by} width={bw} height={bh} rx="4" />
            {Array.from({ length: dots }, (_, k) => (
              <circle
                key={k} className="gap-beat" data-dropped={!silent && scatter(i * 7 + k + 3) * 100 < gap.drop}
                cx={bx + ((k + 0.5) / dots) * bw} cy={by + bh / 2} r="1.7"
              />
            ))}
            <rect
              className="touch" x={bx - space / 2} y={by - space / 2} width={bw + space} height={bh + space}
              role="button" tabIndex={0} aria-label={`Bar ${i + 1} of the cycle: ${silent ? 'silent' : 'with click'}. Press to change.`}
              onClick={() => onToggle(i)} onPointerUp={(e) => e.currentTarget.blur()}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onToggle(i) } }}
            />
          </g>
        )
      })}
    </g>
  )
}

// ── Tone: where the note is on the neck, with that string ringing ────────────
const FRETS = 5
export function ToneScene({ note, on, x, y, w = 134 }) {
  const ringRef = useRef(null)
  const { stringIndex, fret } = tonePosition(note)
  const fretX = (f) => 10 + (f / FRETS) * (w - 14)
  // Strings from the top: G, D, A, E, as a player sees the neck in a diagram.
  const rowOf = (index) => 20 + (3 - index) * 15
  const fy = rowOf(stringIndex)
  const stop = fret === 0 ? 10 : fretX(fret) - (w - 14) / FRETS / 2

  useFrame((t) => {
    if (!ringRef.current) return
    // The sounding length of the string, from the finger to the end of the drawing, swings as a loop.
    const swing = on ? Math.sin(t * 46) * 3.2 : 0
    ringRef.current.setAttribute('d', `M${stop} ${fy}Q${(stop + w) / 2} ${fy + swing * 2} ${w} ${fy}`)
  })

  return (
    <g className="tone-scene" transform={`translate(${x} ${y})`}>
      <path className="nut" d={`M10 ${rowOf(3) - 3}V${rowOf(0) + 3}`} />
      {Array.from({ length: FRETS }, (_, f) => <path key={f} className="fret" d={`M${fretX(f + 1)} ${rowOf(3) - 3}V${rowOf(0) + 3}`} />)}
      {[0, 1, 2, 3].map((index) => (index === stringIndex
        ? <path key={index} className="scene-line" d={`M10 ${rowOf(index)}H${stop}`} />
        : <path key={index} className="scene-line is-faint" d={`M10 ${rowOf(index)}H${w}`} />))}
      <path ref={ringRef} className="string-ring" data-on={on} d={`M${stop} ${fy}H${w}`} />
      {fret === 0
        ? <circle className="open-mark" cx="3" cy={fy} r="2.6" />
        : <circle className="finger" cx={stop} cy={fy} r="4.2" />}
      {['E', 'A', 'D', 'G'].map((name, index) => (
        <text key={name} className="s-mini" data-active={index === stringIndex} x={w + 5} y={rowOf(index) + 3.5}>{name}</text>
      ))}
      <text className="s-mini" x={(fretX(2) + fretX(3)) / 2} y={rowOf(0) + 15} textAnchor="middle">3</text>
      <text className="s-mini" x={(fretX(4) + fretX(5)) / 2} y={rowOf(0) + 15} textAnchor="middle">5</text>
      <text className="sr-only">{TONE_NOTES[note]}</text>
    </g>
  )
}

// ── Pocket: where your notes land against the click ──────────────────────────
// The middle line is the click. Each note is a mark to its left (early) or right (late);
// older notes sink and fade. The amber bar is where you sit on average and how tight you are.
export const POCKET_RANGE_MS = 60

export function PocketLane({ notes, x, y, w, h, labels = false }) {
  const stats = pocketStats(notes.map((note) => note.offsetMs))
  const xOf = (ms) => w / 2 + (Math.max(-POCKET_RANGE_MS, Math.min(POCKET_RANGE_MS, ms)) / POCKET_RANGE_MS) * (w / 2 - 4)
  const rows = Math.max(1, notes.length)
  return (
    <g className="pocket-lane" transform={`translate(${x} ${y})`}>
      <path className="scene-line is-faint" d={`M0 ${h}H${w}`} />
      <path className="pocket-centre" d={`M${w / 2} 0V${h}`} />
      {[-30, 30].map((ms) => <path key={ms} className="scene-tick is-faint" d={`M${xOf(ms)} ${h - 4}V${h}`} />)}
      {notes.map((note, i) => {
        const age = (notes.length - 1 - i) / rows
        return (
          <circle
            key={note.id} className="pocket-note" cx={xOf(note.offsetMs)} cy={4 + age * (h - 10)}
            r={i === notes.length - 1 ? 3.2 : 2.2} style={{ opacity: 1 - age * 0.85 }}
          />
        )
      })}
      {stats && stats.count >= 3 && (
        <path className="pocket-spread" d={`M${xOf(stats.mean - stats.spread)} ${h + 5}H${xOf(stats.mean + stats.spread)}M${xOf(stats.mean)} ${h + 2}v6`} />
      )}
      {labels && (
        <>
          <text className="s-mini" x="0" y={h + 16}>early</text>
          <text className="s-mini" x={w} y={h + 16} textAnchor="end">late</text>
        </>
      )}
    </g>
  )
}

// The microphone's level as a row of ticks, so the player can see they are being heard.
export function InputMeter({ levelRef, x, y, w = 60 }) {
  const ref = useRef(null)
  const shown = useRef(0)
  useFrame((t, dt) => {
    shown.current = Math.max(levelRef.current, shown.current * Math.exp(-dt * 6))
    ref.current?.setAttribute('width', (clamp01(Math.sqrt(shown.current) * 1.4) * w).toFixed(1))
  })
  return (
    <g className="input-meter" transform={`translate(${x} ${y})`}>
      <rect className="meter-track" width={w} height="3" rx="1.5" />
      <rect ref={ref} className="meter-fill" width="0" height="3" rx="1.5" />
    </g>
  )
}

// ── Tuner ────────────────────────────────────────────────────────────────────
// Redrawn every frame from the latest reading. Two faces on the same measurement: a needle on a
// scale of cents, and a strobe, whose bands drift left when the note is flat and right when it is
// sharp, and stand still when it is in tune. Each band down runs twice as fast as the one above, so
// the bottom one shows a tenth of a cent that the needle cannot.
const SCALE = { x0: 116, x1: 330, y: 128 }
const SCALE_MID = (SCALE.x0 + SCALE.x1) / 2
const PER_CENT = (SCALE.x1 - SCALE.x0) / 100
const BANDS = [0, 1, 2, 3]
const SEGMENT = 26        // width of one light-and-dark pair of a strobe band
const IN_TUNE_CENTS = 1
const STALE_MS = 260      // a reading older than this means the note has stopped

// "+3.2", "−0.41", and a plain "0.00" when it rounds to nothing either way.
const signed = (value, digits) => {
  const text = Math.abs(value).toFixed(digits)
  return Number(text) === 0 ? text : `${value < 0 ? '−' : '+'}${text}`
}

export function TunerScene({ readingRef, mode, target, a4 }) {
  const root = useRef(null)
  const note = useRef(null)
  const sharp = useRef(null)
  const octave = useRef(null)
  const cents = useRef(null)
  const hertz = useRef(null)
  const needle = useRef(null)
  const bands = useRef([])
  const state = useRef({ shown: spring(190, 22), drift: [0, 0, 0, 0], name: '', fine: null })

  useFrame((t, dt) => {
    const s = state.current
    const latest = readingRef.current
    // A rough reading is the tracker finding its feet on a new note. If a fine one came just before
    // it, that is still the better number, so it is kept until the tracker has settled.
    if (latest.reading && !latest.reading.rough) s.fine = latest
    const useFine = latest.reading?.rough && s.fine && latest.at - s.fine.at < STALE_MS &&
      Math.abs(1200 * Math.log2(latest.reading.hz / s.fine.reading.hz)) < 30
    const reading = useFine ? s.fine.reading : latest.reading
    const live = reading && performance.now() - latest.at < STALE_MS
    if (root.current) root.current.dataset.live = live ? 'true' : 'false'
    if (!live) {
      // The note has stopped: the needle settles to the middle and the last note stays, dimmed.
      const rest = s.shown.step(0, dt)
      needle.current?.setAttribute('transform', `translate(${(rest * PER_CENT).toFixed(2)} 0)`)
      if (root.current) root.current.dataset.tuned = 'false'
      return
    }
    // `target` counts semitones from E; a pitch class counts from C.
    const info = target < 0 ? nearestNote(reading.hz, a4) : centsFromNote(reading.hz, (4 + target) % 12, a4)
    const off = info.cents
    const label = `${info.name}${info.octave}`
    if (label !== s.name) {
      s.name = label
      if (note.current) note.current.textContent = info.name[0]
      if (sharp.current) sharp.current.textContent = info.name.length > 1 ? '♯' : ''
      if (octave.current) octave.current.textContent = String(info.octave)
    }
    // Once the note has been held steady for a moment the reading is good to a hundredth of a cent.
    const fine = !reading.rough && reading.heldSec >= 0.6 && Math.abs(off) < 10
    if (cents.current) cents.current.textContent = signed(off, fine ? 2 : 1)
    if (hertz.current) hertz.current.textContent = `${reading.hz.toFixed(reading.hz < 100 ? 3 : 2)} Hz`
    if (root.current) root.current.dataset.tuned = Math.abs(off) <= IN_TUNE_CENTS ? 'true' : 'false'

    const shown = s.shown.step(Math.max(-50, Math.min(50, off)), dt)
    needle.current?.setAttribute('transform', `translate(${(shown * PER_CENT).toFixed(2)} 0)`)

    // The strobe: each band moves at the difference between what is played and what is wanted.
    const wrong = reading.hz - midiToHz(info.midi, a4)
    BANDS.forEach((b) => {
      s.drift[b] = (s.drift[b] + wrong * 2 ** b * dt * SEGMENT) % SEGMENT
      bands.current[b]?.setAttribute('patternTransform', `translate(${s.drift[b].toFixed(2)} 0)`)
    })
  })

  return (
    <g ref={root} className="tuner-scene" data-live="false" data-tuned="false" data-mode={mode}>
      <text ref={note} className="s-big tuner-note" x={23} y={140} style={{ fontSize: 80 }}>–</text>
      <text ref={sharp} className="tuner-sharp" x={64} y={100} />
      <text ref={octave} className="tuner-octave" x={66} y={140} />
      <text ref={cents} className="tuner-cents" x={SCALE.x0} y={100} />
      <text className="s-mini" x={SCALE.x0 + 66} y={100}>cents</text>
      <text ref={hertz} className="s-mini" x={SCALE.x1} y={100} textAnchor="end" />

      {mode === 'needle' ? (
        <g className="tuner-needle-view">
          <path className="tuner-zone" d={`M${SCALE_MID - IN_TUNE_CENTS * PER_CENT - 3} ${SCALE.y - 14}h${IN_TUNE_CENTS * 2 * PER_CENT + 6}v20h${-(IN_TUNE_CENTS * 2 * PER_CENT + 6)}z`} />
          <path className="scene-line is-faint" d={`M${SCALE.x0} ${SCALE.y}H${SCALE.x1}`} />
          {Array.from({ length: 21 }, (_, i) => {
            const x = SCALE.x0 + i * 5 * PER_CENT
            const tall = i % 2 === 0
            return <path key={i} className={i === 10 ? 'scene-line' : 'scene-tick'} d={`M${x} ${SCALE.y}v${i === 10 ? -12 : tall ? -7 : -4}`} />
          })}
          <text className="s-mini" x={SCALE.x0} y={SCALE.y + 15}>flat</text>
          <text className="s-mini" x={SCALE_MID} y={SCALE.y + 15} textAnchor="middle">0</text>
          <text className="s-mini" x={SCALE.x1} y={SCALE.y + 15} textAnchor="end">sharp</text>
          <g ref={needle}>
            <path className="tuner-needle" d={`M${SCALE_MID} ${SCALE.y + 4}V${SCALE.y - 22}`} />
            <circle className="tuner-needle-head" cx={SCALE_MID} cy={SCALE.y - 25} r="3.2" />
          </g>
        </g>
      ) : (
        <g className="tuner-strobe-view">
          <defs>
            {BANDS.map((b) => (
              <pattern key={b} id={`strobe-${b}`} ref={(el) => { bands.current[b] = el }} width={SEGMENT} height="12" patternUnits="userSpaceOnUse">
                <rect width={SEGMENT / 2} height="12" />
              </pattern>
            ))}
            <clipPath id="strobe-window"><rect x={SCALE.x0} y="107" width={SCALE.x1 - SCALE.x0} height="38" rx="4" /></clipPath>
          </defs>
          <g clipPath="url(#strobe-window)">
            {BANDS.map((b) => (
              <rect key={b} className="strobe-band" x={SCALE.x0 - SEGMENT} y={107 + b * 10} width={SCALE.x1 - SCALE.x0 + SEGMENT * 2} height="8" fill={`url(#strobe-${b})`} />
            ))}
          </g>
          <path className="strobe-mark" d={`M${SCALE_MID} 105v-3M${SCALE_MID} 147v2`} />
        </g>
      )}
    </g>
  )
}
