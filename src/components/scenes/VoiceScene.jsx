// A line drawing of each click voice, played in time. The stick does not twitch when the click
// sounds: it winds up before the beat and lands on it, the way a hand does, because the drawing is
// driven by the same clock as the sound.
import { useEffect, useRef } from 'react'
import { HIT, REST, beatClock, spring, strike, useFrame } from './frame'

export const VOICE_BOX = { w: 134, h: 86 }

const rot = (deg, x, y) => `rotate(${deg.toFixed(2)} ${x} ${y})`
const move = (x, y) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`

// Each drawing is a list of parts on a 134 × 86 grid. A part may have `at(s)`, which returns its
// transform for the moment `s`: { lift: 0 at contact … 1 raised, hit: 1 at impact fading to 0,
// swing: -1…1 for things that rock from side to side }.
// `live` parts are drawn in amber; `burst` parts flash with the impact.
const DRAWINGS = {
  // A pendulum metronome. The rod reaches the end of its swing exactly on each click.
  click: [
    { d: 'M44 82L57 8H77L90 82Z' },
    { d: 'M51 56H83M67 56V82' },
    { d: 'M67 72V18M61 34H73', live: true, at: (s) => rot(s.swing * 19, 67, 72) },
    { d: 'M92 66h7M99 62v8', at: (s) => move(0, s.hit * 1.2) },
  ],
  wood: [
    { d: 'M34 52H100A5 5 0 0 1 105 57V71A5 5 0 0 1 100 76H34A5 5 0 0 1 29 71V57A5 5 0 0 1 34 52ZM40 64H94', at: (s) => move(0, s.hit * 2.2) },
    { d: 'M124 8L88 41M84 45m-5.5 0a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0', live: true, at: (s) => rot(s.lift * 26, 124, 8) },
    { d: 'M66 47l-6-8M72 43l-2-9M102 47l6-8', burst: true },
  ],
  clave: [
    { d: 'M22 68L98 54', stick: 9, at: (s) => move(0, s.hit * 1.6) },
    { d: 'M64 46L124 20', stick: 9, live: true, at: (s) => rot(s.lift * 20, 124, 20) },
    { d: 'M52 44l-7-6M58 38l-3-9M80 60l4 9', burst: true },
  ],
  rim: [
    { d: 'M18 46A42 11 0 0 1 102 46A42 11 0 0 1 18 46V66A42 11 0 0 0 102 66V46M38 56v20M60 58v20M82 56v20', at: (s) => move(0, s.hit * 1.8) },
    { d: 'M128 26L50 43', live: true, at: (s) => rot(s.lift * 13, 128, 26) },
    { d: 'M104 34l8-6M108 42h9M96 30l3-8', burst: true },
  ],
  bell: [
    { d: 'M58 20V11H74V19M48 24L80 18L96 72L40 78Z', at: (s) => rot(-s.hit * 6, 66, 12) },
    { d: 'M130 30L100 48', live: true, at: (s) => rot(-s.lift * 22, 130, 30) },
    { d: 'M30 60l-9 3M32 70l-8 7M100 34l4-9', burst: true },
  ],
  hat: [
    { d: 'M62 50V82M46 82H78M22 54Q62 68 102 54' },
    { d: 'M22 47Q62 31 102 47M62 39V24', at: (s) => move(0, -s.lift * 7 + s.hit * 1.2) },
    { d: 'M128 14L96 40', live: true, at: (s) => rot(s.lift * 22, 128, 14) },
    { d: 'M14 44l-8-4M14 56l-8 4M110 56l8 4', burst: true },
  ],
  // The whole shaker is thrown forward onto the beat and drawn back between beats.
  shaker: [
    { d: 'M46 62L92 34', stick: 24, live: true, at: (s) => `${move((0.5 - s.lift) * 16, (s.lift - 0.5) * 10)} ${rot((s.lift - 0.5) * 8, 69, 48)}` },
    { d: 'M24 70l-10 6M30 80l-8 5M108 22l8-6', burst: true },
  ],
  kick: [
    { d: 'M52 18A9 30 0 0 0 52 78A9 30 0 0 0 52 18H98A9 30 0 0 1 98 78H52M62 77L56 85M92 77L98 85', at: (s) => move(s.hit * 2, 0) },
    { d: 'M6 85H34' },
    { d: 'M22 84L34 50M35.5 46m-5.5 0a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0', live: true, at: (s) => rot(-s.lift * 30, 22, 84) },
    { d: 'M114 34Q121 48 114 62M122 26Q133 48 122 70', burst: true },
  ],
}

// The drum kit, for the grooves: each drum moves when the drummer hits it.
const KIT = [
  { d: 'M64 58m-22 0a22 22 0 1 0 44 0a22 22 0 1 0 -44 0M64 58m-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M48 74L42 85M80 74L86 85', at: (s) => `translate(64 58) scale(${(1 + s.hits.kick * 0.07).toFixed(3)}) translate(-64 -58)` },
  { d: 'M90 44A16 5 0 0 1 122 44A16 5 0 0 1 90 44V54A16 5 0 0 0 122 54V44M106 59V85', at: (s) => move(0, s.hits.snare * 2.4) },
  { d: 'M112 20L102 41', live: true, at: (s) => rot(-s.hits.snare * 15 + 8, 112, 20) },
  { d: 'M18 38V85M4 41Q18 46 32 41' },
  { d: 'M4 36Q18 29 32 36', live: true, at: (s) => move(0, -3 + s.hits.hat * 4) },
  { d: 'M74 16L122 10M98 13V30', at: (s) => rot(s.hits.ride * 5, 98, 13) },
  { d: 'M130 30L117 14', live: true, at: (s) => rot(s.hits.ride * 12 - 6, 130, 30) },
]
const KIT_PART = {
  kick: 'kick', snare: 'snare', clap: 'snare', rim: 'snare', hat: 'hat', open: 'hat', pedal: 'hat', shaker: 'hat',
  ride: 'ride', bell: 'ride', cow: 'ride', clave: 'ride',
}

export function KitScene({ engine, x, y, scale = 1 }) {
  const refs = useRef([])
  const hits = useRef({ kick: 0, snare: 0, hat: 0, ride: 0 })

  useEffect(() => engine.onTick((tick) => {
    if (tick.silent) return
    for (const { drum, stroke } of tick.drums ?? []) {
      const part = KIT_PART[drum]
      hits.current[part] = Math.max(hits.current[part], stroke === 'soft' ? 0.45 : stroke === 'medium' ? 0.8 : 1.2)
    }
  }), [engine])

  useFrame((t, dt) => {
    const fade = Math.exp(-dt * 10)
    for (const k in hits.current) hits.current[k] *= fade
    KIT.forEach((part, i) => { if (part.at) refs.current[i]?.setAttribute('transform', part.at({ hits: hits.current })) })
  })

  return (
    <svg className="voice-scene" x={x} y={y} width={VOICE_BOX.w * scale} height={VOICE_BOX.h * scale} viewBox={`0 0 ${VOICE_BOX.w} ${VOICE_BOX.h}`} overflow="visible" aria-hidden="true">
      {KIT.map((part, i) => (
        <path key={i} ref={(el) => { refs.current[i] = el }} className={part.live ? 'is-live' : undefined} d={part.d} />
      ))}
    </svg>
  )
}

// A sine tone is drawn as what it is: a wave that rings and dies away after each click.
function tonePath(t, level) {
  let d = ''
  for (let i = 0; i <= 48; i++) {
    const x = 12 + (i / 48) * 110
    const y = 46 + Math.sin(i * 0.52 - t * 14) * (3 + 24 * level) * Math.sin((Math.PI * i) / 48)
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  return d
}

export function VoiceScene({ engine, voice, bpm, x, y }) {
  const refs = useRef([])
  const burstRef = useRef(null)
  const toneRef = useRef(null)
  const state = useRef({ hit: 0, lift: spring(260, 22), sway: spring(60, 5) })
  const parts = DRAWINGS[voice]

  useEffect(() => engine.onTick((tick) => {
    const s = state.current
    if (tick.silent || tick.drums) return // the drummer's hits belong to the kit, not to the click
    s.hit = Math.max(s.hit, HIT[tick.kind])
    // Stopped, a click is an audition: the stick is already down and springs back up.
    if (!engine.running) s.lift.set(0)
  }), [engine])

  useFrame((t, dt) => {
    const s = state.current
    const clock = beatClock(engine, bpm)
    const fade = Math.exp(-dt * 9)
    s.hit *= fade
    const lift = clock.live ? strike(clock.frac, clock.sounds !== false, clock.nextSounds !== false) : s.lift.step(REST, dt)
    if (clock.live) s.lift.set(lift)
    // A pendulum is at one end of its swing on every click, alternating sides; stopped, it settles upright.
    const n = engine.cfg?.meter.n ?? 4
    const count = clock.phase === 'count' ? clock.countBeat : clock.bar * n + clock.beat
    const swing = clock.live ? Math.cos(Math.PI * (count + clock.frac)) : s.sway.step(0, dt)
    if (clock.live) s.sway.set(swing)
    const now = { lift, hit: s.hit, swing }
    parts?.forEach((part, i) => { if (part.at) refs.current[i]?.setAttribute('transform', part.at(now)) })
    if (burstRef.current) burstRef.current.style.opacity = Math.min(1, s.hit * 1.4).toFixed(3)
    toneRef.current?.setAttribute('d', tonePath(t, s.hit))
  })

  return (
    <svg className="voice-scene" x={x} y={y} width={VOICE_BOX.w} height={VOICE_BOX.h} viewBox={`0 0 ${VOICE_BOX.w} ${VOICE_BOX.h}`} overflow="visible" aria-hidden="true">
      {voice === 'tone' && <path ref={toneRef} className="is-live" d={tonePath(0, 0)} />}
      {parts?.map((part, i) => {
        if (part.burst) return <path key={i} ref={burstRef} className="is-burst" d={part.d} style={{ opacity: 0 }} />
        // A stick is drawn as a thick line with its middle cut out, which leaves a rounded outline.
        if (part.stick) {
          return (
            <g key={i} ref={(el) => { refs.current[i] = el }} className={part.live ? 'is-live' : undefined}>
              <path d={part.d} style={{ strokeWidth: part.stick }} />
              <path d={part.d} style={{ strokeWidth: part.stick - 3 }} className="is-cut" />
            </g>
          )
        }
        return <path key={i} ref={(el) => { refs.current[i] = el }} className={part.live ? 'is-live' : undefined} d={part.d} />
      })}
    </svg>
  )
}
