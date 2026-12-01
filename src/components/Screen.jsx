// The glass. One drawing, three bands: what is set (top), the number that matters now (middle),
// and the bar as a string (bottom). Opening a key swaps only the middle band.
import { useEffect, useState } from 'react'
import { DRONE_NOTES, divisionLabel, getMeter, pocketStats, tempoMarking } from '../engine/music'
import { getVoice } from '../engine/voices'
import { getKey } from '../state/params'
import { accentsFor } from '../state/settings'
import { StringScene, STRING } from './StringScene'
import { StrokeNumber, canStroke, strokeWidthOf } from './StrokeNumber'
import {
  BeatScene, ClimbScene, CountScene, DroneScene, GapScene, InputMeter, LevelScene, MeterScene, PocketLane,
} from './scenes/Scenes'
import { VoiceScene } from './scenes/VoiceScene'

const LEFT = STRING.x0
const RIGHT = STRING.x1
const ART = { x: 196, y: 66 } // where a page's drawing sits

// A word on the glass that can be pressed.
function Press({ label, x, y, anchor = 'start', active, role = 'button', onPress, width }) {
  const w = width ?? label.length * 7.4 + 12
  const left = anchor === 'end' ? x - w + 6 : x - 6
  const act = (e) => { e.preventDefault(); e.stopPropagation(); onPress() }
  return (
    <g
      className="press" data-active={active} role={role} tabIndex={0} aria-selected={role === 'tab' ? active : undefined}
      onClick={onPress} onPointerUp={(e) => e.currentTarget.blur()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') act(e) }}
    >
      <rect className="touch" x={left} y={y - 17} width={w} height="26" rx="6" />
      <text className="s-tab" x={x} y={y} textAnchor={anchor}>{label}</text>
      {active && <path className="tab-mark" d={anchor === 'end' ? `M${x - w + 13} ${y + 5}H${x}` : `M${x} ${y + 5}h${w - 13}`} />}
    </g>
  )
}

// What the pocket meter has to say, in the player's words.
function describePocket(pocket, running) {
  const stats = pocketStats(pocket.notes.map((note) => note.offsetMs))
  if (pocket.status === 'unsupported') return { word: 'No mic', note: 'This browser cannot listen to an instrument' }
  if (pocket.status === 'blocked') return { word: 'No mic', note: 'Microphone blocked: allow it for this page and try again' }
  if (pocket.status === 'starting') return { word: 'Wait', note: 'Asking for the microphone' }
  if (pocket.status === 'calibrating') return { word: 'Quiet', note: 'Measuring: let the clicks reach the microphone' }
  if (pocket.message) return { word: pocket.message.word, note: pocket.message.note }
  if (!stats || stats.count < 3) {
    return { word: 'Play', note: running ? 'Listening for your notes' : 'Start the click and play along' }
  }
  const mean = Math.round(stats.mean)
  const spread = Math.round(stats.spread)
  const feel = spread <= 8 ? 'Tight' : spread <= 16 ? 'Steady' : 'Loose'
  return {
    value: String(Math.abs(mean)),
    unit: mean === 0 ? 'ms · on the click' : mean > 0 ? 'ms late' : 'ms early',
    short: mean === 0 ? 'On the click' : `${Math.abs(mean)} ms ${mean > 0 ? 'late' : 'early'}`,
    note: `${feel}: your notes fall within ±${spread} ms of that`,
  }
}

function Home({ settings, transport, meter, engine, pocket }) {
  const counting = transport.phase === 'count'
  const bpm = transport.running && transport.bpm ? transport.bpm : settings.bpm
  const heard = settings.pocket.on ? describePocket(pocket, transport.running) : null
  const second = counting ? `Bar ${Math.floor(transport.countBeat / meter.n) + 1} of ${settings.count.bars}`
    : transport.rest ? 'On your own'
    : heard?.short ? heard.short
    : settings.climb.on ? `To ${settings.climb.target}`
    : tempoMarking(bpm)
  return (
    <g className="readout">
      <StrokeNumber value={counting ? transport.beat + 1 : bpm} x={LEFT} y={52} height={92} className={counting ? 'is-live' : ''} />
      <text className="s-label" x={RIGHT} y={62} textAnchor="end">{counting ? 'Count in' : 'BPM'}</text>
      <text className="s-dim" x={RIGHT} y={78} textAnchor="end">{second}</text>
      {settings.climb.on && <ClimbScene engine={engine} from={settings.bpm} climb={settings.climb} x={RIGHT - 92} y={94} w={92} h={22} />}
      {settings.pocket.on && <PocketLane notes={pocket.notes} x={RIGHT - 92} y={settings.climb.on ? 128 : 112} w={92} h={18} />}
    </g>
  )
}

function PageArt({ id, settings, transport, engine, onGapBar }) {
  const meter = getMeter(settings.meter)
  const playing = transport.running && transport.phase === 'play'
  switch (id) {
    case 'meter': return <MeterScene accents={accentsFor(settings)} beat={playing ? transport.beat : null} x={ART.x} y={ART.y} />
    case 'divide':
    case 'swing': return <BeatScene engine={engine} bpm={settings.bpm} per={settings.per} swing={settings.swing} x={ART.x} y={ART.y} />
    case 'voice': return <VoiceScene engine={engine} voice={settings.voice} bpm={settings.bpm} x={ART.x} y={ART.y - 2} />
    case 'level': return <LevelScene engine={engine} level={settings.level} x={ART.x} y={ART.y - 4} />
    case 'count': return <CountScene n={meter.n} bars={settings.count.bars} countBeat={transport.phase === 'count' ? transport.countBeat : null} x={ART.x} y={ART.y} />
    case 'climb': return <ClimbScene engine={engine} from={settings.bpm} climb={settings.climb} x={ART.x + 8} y={ART.y + 26} w={126} h={42} labels />
    case 'gap': return <GapScene gap={settings.gap} n={meter.n} bar={playing ? transport.bar : null} x={ART.x - 16} y={ART.y - 4} onToggle={onGapBar} />
    case 'drone': return <DroneScene note={settings.drone.note} on={settings.drone.on} x={ART.x - 8} y={ART.y + 4} w={126} />
    default: return null
  }
}

function Page({ settings, transport, focus, engine, onField, onGapBar }) {
  const key = getKey(focus.key)
  const field = key.fields[focus.field]
  const { value, unit, note } = field.show(settings)
  const stroked = canStroke(value)
  const height = 64
  const unitX = LEFT + (stroked ? strokeWidthOf(value, height) + 12 : 0)
  let tabX = RIGHT
  return (
    <g className="readout">
      <text className="s-label" x={LEFT} y={62}>{key.label}</text>
      {key.fields.length > 1 && [...key.fields].reverse().map((f) => {
        const i = key.fields.indexOf(f)
        const at = tabX
        tabX -= f.tab.length * 7.4 + 20
        return <Press key={f.id} role="tab" label={f.tab} x={at} y={62} anchor="end" active={i === focus.field} onPress={() => onField(i)} />
      })}
      {stroked
        ? <StrokeNumber value={value} x={LEFT} y={76} height={height} weight={4} />
        : <text className="s-big" x={LEFT - 3} y={140} style={{ fontSize: value.length > 5 ? 56 : 80 }}>{value}</text>}
      {unit && stroked && <text className="s-dim" x={unitX} y={140}>{unit}</text>}
      {note && <text className="s-note" x={LEFT} y={160}>{note}</text>}
      <PageArt id={key.id} settings={settings} transport={transport} engine={engine} onGapBar={onGapBar} />
    </g>
  )
}

function PocketPage({ settings, transport, pocket, onCalibrate }) {
  const heard = describePocket(pocket, transport.running)
  const listening = pocket.status === 'listening'
  return (
    <g className="readout">
      <text className="s-label" x={LEFT} y={62}>Pocket</text>
      {listening && !transport.running && <Press label="Calibrate" x={RIGHT} y={62} anchor="end" onPress={onCalibrate} />}
      {heard.value
        ? <StrokeNumber value={heard.value} x={LEFT} y={76} height={64} weight={4} />
        : <text className="s-big" x={LEFT - 3} y={140} style={{ fontSize: 62 }}>{heard.word}</text>}
      {heard.value && <text className="s-dim" x={LEFT + strokeWidthOf(heard.value, 64) + 12} y={140}>{heard.unit}</text>}
      <text className="s-note" x={LEFT} y={160}>{heard.note}</text>
      <PocketLane notes={pocket.notes} x={ART.x + 4} y={ART.y + 28} w={130} h={36} labels />
      {(listening || pocket.status === 'calibrating') && (
        <>
          <InputMeter levelRef={pocket.levelRef} x={ART.x + 4} y={ART.y + 15} w={56} />
          <text className="s-mini" x={RIGHT} y={ART.y + 19} textAnchor="end">delay {settings.pocket.latency ?? 0} ms</text>
        </>
      )}
    </g>
  )
}

export function Screen({ settings, transport, focus, engine, pocket, onBeatTap, onField, onGapBar, onCalibrate }) {
  // True for the first second, while the display draws itself on.
  const [boot, setBoot] = useState(true)
  useEffect(() => {
    const id = setTimeout(() => setBoot(false), 1400)
    return () => clearTimeout(id)
  }, [])

  const meter = getMeter(settings.meter)
  const accents = accentsFor(settings)
  // Climb, gap and pocket draw themselves; these two have nowhere else to show.
  const flags = [
    settings.count.on && `Count ${settings.count.bars}`,
    settings.drone.on && `Drone ${DRONE_NOTES[settings.drone.note]}`,
  ].filter(Boolean)
  const playing = transport.running && transport.phase === 'play'

  return (
    <div className="screen" data-running={transport.running} data-boot={boot}>
      <svg viewBox="0 0 356 252" role="group" aria-label="Display">
        <defs>
          <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="4.5" />
          </filter>
        </defs>

        <text className="s-status" x={LEFT} y={27}>
          <tspan>{meter.id}</tspan>
          <tspan dx="14">{divisionLabel(settings.per, meter.d)}</tspan>
          <tspan dx="14">{getVoice(settings.voice).label}</tspan>
        </text>
        <text className="s-status is-on" x={RIGHT} y={27} textAnchor="end">
          {flags.map((flag, i) => <tspan key={flag} dx={i ? 12 : 0}>{flag}</tspan>)}
        </text>

        <g key={focus ? focus.key : 'home'} className="readout-swap">
          {!focus && <Home settings={settings} transport={transport} meter={meter} engine={engine} pocket={pocket} />}
          {focus && focus.key === 'pocket' && <PocketPage settings={settings} transport={transport} pocket={pocket} onCalibrate={onCalibrate} />}
          {focus && focus.key !== 'pocket' && (
            <Page settings={settings} transport={transport} focus={focus} engine={engine} onField={onField} onGapBar={onGapBar} />
          )}
        </g>

        <StringScene
          engine={engine} n={meter.n} accents={accents} per={settings.per} swing={settings.swing}
          voice={settings.voice} level={settings.level} drone={settings.drone.on}
          running={transport.running} rest={transport.rest} gap={settings.gap} bar={playing ? transport.bar : null}
          onBeatTap={onBeatTap}
        />
      </svg>
    </div>
  )
}
