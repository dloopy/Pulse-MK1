// The bar, drawn as a bass string. Each beat is a marker on the string; a ball bounces from one to the
// next in time with the click, and every click that sounds plucks the string where the ball lands.
// The string is simulated as a sum of standing waves, so a sharp click and a soft kick ring differently.
import { useEffect, useRef } from 'react'
import { ACCENT, SILENT, SOFT, clamp, tickOffsets } from '../engine/music'
import { getVoice } from '../engine/voices'

export const STRING = { x0: 26, x1: 330, y: 202 }
const WIDTH = STRING.x1 - STRING.x0
const POINTS = 97
const MAX_MODES = 9
const BALL_R = 4.6
const BOUNCE = 28
const KIND_AMP = { down: 13, accent: 11, beat: 8, soft: 3, sub: 3.5 }
const TWO_PI = Math.PI * 2

// sin(mode · π · x) for every point along the string, computed once.
const SHAPES = Array.from({ length: MAX_MODES }, (_, m) =>
  Float32Array.from({ length: POINTS }, (_, j) => Math.sin(((m + 1) * Math.PI * j) / (POINTS - 1))))

export const beatX = (beat, n) => STRING.x0 + ((beat + 0.5) / n) * WIDTH
// Position after `beats` beats of the bar, running off the right end and back in on the left.
const travelX = (beats, n) => STRING.x0 + (((beats + 0.5) / n) % 1) * WIDTH

function makePluck(x, amp, feel, born) {
  const at = clamp((x - STRING.x0) / WIDTH, 0.06, 0.94)
  const weights = new Float32Array(feel.modes)
  for (let m = 0; m < feel.modes; m++) weights[m] = Math.sin((m + 1) * Math.PI * at) / (m + 1) ** feel.sharp
  // Normalise so `amp` is the real height of the pluck, whatever the mix of overtones.
  let peak = 0
  for (let j = 0; j < POINTS; j++) {
    let sum = 0
    for (let m = 0; m < feel.modes; m++) sum += weights[m] * SHAPES[m][j]
    peak = Math.max(peak, Math.abs(sum))
  }
  for (let m = 0; m < feel.modes; m++) weights[m] /= peak || 1
  return { born, amp, weights, freq: feel.freq, damp: feel.damp }
}

const LEVEL_NAMES = ['silent', 'a ghost note', 'normal', 'accented']

export function StringScene({ engine, n, accents, per, swing, shift = 0, voice, level, drone, running, rest, gap, bar, onBeatTap }) {
  const pathRef = useRef(null)
  const ballRef = useRef(null)
  const haloRef = useRef(null)
  const flashRefs = useRef([])
  const live = useRef({})
  live.current = { n, voice, level, drone }
  const wakeRef = useRef(() => {})

  useEffect(() => {
    const disp = new Float32Array(POINTS)
    let plucks = []
    let raf = 0
    let awake = false

    const dispAt = (x) => disp[Math.round(((x - STRING.x0) / WIDTH) * (POINTS - 1))] ?? 0

    const frame = (ms) => {
      const t = ms / 1000
      const now = live.current
      disp.fill(0)
      plucks = plucks.filter((p) => (t - p.born) * p.damp < 5.5)
      for (const p of plucks) {
        const age = Math.max(0, t - p.born)
        for (let m = 0; m < p.weights.length; m++) {
          const k = p.amp * p.weights[m] * Math.exp(-p.damp * (1 + 0.25 * m) * age) * Math.cos(TWO_PI * p.freq * (m + 1) * age)
          const shape = SHAPES[m]
          for (let j = 0; j < POINTS; j++) disp[j] += k * shape[j]
        }
      }
      if (now.drone) {
        // A held note: the whole string swings as one loop.
        const k = 4.5 * Math.sin(TWO_PI * 7 * t)
        for (let j = 0; j < POINTS; j++) disp[j] += k * SHAPES[0][j]
      }

      let d = ''
      for (let j = 0; j < POINTS; j++) {
        const x = STRING.x0 + (j / (POINTS - 1)) * WIDTH
        d += `${j ? 'L' : 'M'}${x.toFixed(1)} ${(STRING.y + disp[j]).toFixed(2)}`
      }
      pathRef.current?.setAttribute('d', d)

      const pos = engine.position()
      let x = beatX(0, now.n)
      let lift = 0
      let opacity = 1
      if (pos.running) {
        x = travelX(pos.beat + pos.frac, now.n)
        lift = BOUNCE * 4 * pos.frac * (1 - pos.frac)
        opacity = clamp(Math.min(x - STRING.x0, STRING.x1 - x) / 9, 0, 1)
      }
      // The ball lands centred on the string, and rides it only while it is touching.
      const y = STRING.y - lift + dispAt(x) * Math.max(0, 1 - lift / 8)
      for (const el of [ballRef.current, haloRef.current]) {
        if (!el) continue
        el.setAttribute('cx', x.toFixed(2))
        el.setAttribute('cy', y.toFixed(2))
        el.style.opacity = opacity
      }

      if (pos.running || plucks.length > 0 || now.drone) raf = requestAnimationFrame(frame)
      else awake = false
    }

    const wake = () => {
      if (awake) return
      awake = true
      raf = requestAnimationFrame(frame)
    }
    wakeRef.current = wake

    const off = engine.onTick((tick) => {
      const now = live.current
      // The marker lights when its own click sounds. A click moved off the beat lights nothing:
      // the pluck beside the marker shows where it fell.
      if (tick.sub === 0 && !tick.shifted) {
        flashRefs.current[tick.beat]?.animate?.(
          [{ opacity: tick.silent ? 0.22 : tick.kind === 'soft' ? 0.5 : 1 }, { opacity: 0 }],
          { duration: 420, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
        )
      }
      if (!tick.silent) {
        const loudness = 0.35 + 0.65 * (now.level / 100)
        const feel = getVoice(now.voice).feel
        plucks.push(makePluck(travelX(tick.beat + tick.at, now.n), KIND_AMP[tick.kind] * feel.amp * loudness, feel, performance.now() / 1000))
        if (plucks.length > 8) plucks.shift()
      }
      wake()
    })

    wake()
    return () => {
      off()
      cancelAnimationFrame(raf)
    }
  }, [engine])

  // Anything that changes what the resting string looks like needs one fresh frame.
  useEffect(() => { wakeRef.current() }, [running, drone, n])

  // Where the clicks fall when they are not on the beat: between beats, or all of them when shifted.
  const offsets = tickOffsets(per, swing).map((at) => at + shift).filter((at) => at > 0)
  const span = WIDTH / n
  const restX = beatX(0, n)

  return (
    <g className="string-scene" data-running={running} data-rest={rest}>
      {/* Where the clicks between beats fall */}
      {Array.from({ length: n }, (_, i) => offsets.map((at, k) => {
        const x = travelX(i + at, n)
        // With the click shifted, its own mark is the taller one.
        const main = shift > 0 && k === 0
        return <line key={`${i}-${at}`} className="sub-mark" data-main={main} x1={x} x2={x} y1={STRING.y + (main ? 4 : 5)} y2={STRING.y + (main ? 12 : 9)} />
      }))}

      <line className="string-end" x1={STRING.x0} x2={STRING.x0} y1={STRING.y - 7} y2={STRING.y + 7} />
      <line className="string-end" x1={STRING.x1} x2={STRING.x1} y1={STRING.y - 7} y2={STRING.y + 7} />
      {drone && (
        <path
          className="drone-envelope"
          d={`M${STRING.x0} ${STRING.y}Q${STRING.x0 + WIDTH / 2} ${STRING.y - 18} ${STRING.x1} ${STRING.y}Q${STRING.x0 + WIDTH / 2} ${STRING.y + 18} ${STRING.x0} ${STRING.y}`}
        />
      )}
      <path ref={pathRef} className="string" pathLength="1" d={`M${STRING.x0} ${STRING.y}H${STRING.x1}`} />

      {/* Each beat slides to its place when the meter changes */}
      {accents.map((lvl, i) => (
        <g key={i} className="beat" data-level={lvl} style={{ transform: `translate(${beatX(i, n)}px, ${STRING.y}px)` }}>
          <circle ref={(el) => { flashRefs.current[i] = el }} className="beat-flash" r="11" />
          {lvl === SILENT && <path className="beat-mute" d="M-3.5 -3.5l7 7m0 -7l-7 7" />}
          {/* A ghost note is written the way players read it: a small note in brackets */}
          {lvl === SOFT && <path className="beat-ghost" d="M-5.5 -5.5Q-9 0 -5.5 5.5M5.5 -5.5Q9 0 5.5 5.5" />}
          {lvl === ACCENT && <circle className="beat-ring" r="7.5" />}
          {lvl !== SILENT && <circle className="beat-dot" r={lvl === SOFT ? 2.1 : 3.4} />}
          <text className="beat-number" y="30" textAnchor="middle">{i + 1}</text>
        </g>
      ))}

      {/* The bars of the gap cycle, under the beats: dashed ones are silent */}
      {gap.on && gap.bars.map((silent, i) => {
        const w = WIDTH / gap.bars.length
        return (
          <path
            key={i} className="gap-strip" data-silent={silent} data-now={bar !== null && bar % gap.bars.length === i}
            d={`M${STRING.x0 + i * w + 2} ${STRING.y + 42}h${w - 4}`}
          />
        )
      })}

      <circle ref={haloRef} className="ball-halo" cx={restX} cy={STRING.y} r="11" />
      <circle ref={ballRef} className="ball" cx={restX} cy={STRING.y} r={BALL_R} />

      {/* One tall touch target per beat, so a thumb can find it */}
      {accents.map((lvl, i) => (
        <rect
          key={i}
          className="beat-target"
          x={beatX(i, n) - span / 2} y={STRING.y - 34} width={span} height="70"
          role="button" tabIndex={0}
          aria-label={`Beat ${i + 1}, ${LEVEL_NAMES[lvl]}. Press to change.`}
          onClick={() => onBeatTap(i)}
          onPointerUp={(e) => e.currentTarget.blur()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.stopPropagation()
              onBeatTap(i)
            }
          }}
        />
      ))}
    </g>
  )
}
