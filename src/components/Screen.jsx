// The glass. One drawing, three bands: what is set (top), the number that matters now (middle),
// and the bar as a string (bottom). Opening a key swaps only the middle band.
import { useEffect, useState } from 'react'
import { activeGroove } from '../engine/grooves'
import { TONE_NOTES, divisionLabel, getMeter, pocketStats, tempoMarking } from '../engine/music'
import { getVoice } from '../engine/voices'
import { getKey, inputLabel, pocketSource } from '../state/params'
import { accentsFor } from '../state/settings'
import { StringScene, STRING } from './StringScene'
import { StrokeNumber, canStroke, strokeWidthOf } from './StrokeNumber'
import {
  BeatScene, ClimbScene, CountScene, GapScene, InputMeter, LevelScene, MeterScene, PocketLane, ToneScene, TunerScene,
} from './scenes/Scenes'
import { KitScene, VoiceScene } from './scenes/VoiceScene'

const LEFT = STRING.x0
const RIGHT = STRING.x1
const ART = { x: 196, y: 66 } // where a page's drawing sits
const TEXT_ROOM = ART.x - LEFT - 6 // how wide a page's big word may be before it meets the drawing

// The largest size at which a word in the display face fits a width (capitals run about 0.4 em each).
const fitSize = (text, width, max = 80) => Math.min(max, Math.floor(width / (Math.max(1, text.length) * 0.4)))

// A word on the glass that can be pressed.
function Press({ label, x, y, anchor = 'start', active, role = 'button', onPress }) {
  const w = label.length * 7.4 + 12
  const left = anchor === 'end' ? x - w + 6 : x - 6
  return (
    <g
      className="press" data-active={active} role={role} tabIndex={0} aria-selected={role === 'tab' ? active : undefined}
      onClick={onPress} onPointerUp={(e) => e.currentTarget.blur()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onPress() } }}
    >
      <rect className="touch" x={left} y={y - 17} width={w} height="26" rx="6" />
      <text className="s-tab" x={x} y={y} textAnchor={anchor}>{label}</text>
      {active && <path className="tab-mark" d={anchor === 'end' ? `M${x - w + 13} ${y + 5}H${x}` : `M${x} ${y + 5}h${w - 13}`} />}
    </g>
  )
}

// The settings behind a key, named along the top of its page. Touch one to give it the wheel.
function Tabs({ fields, active, onField }) {
  if (fields.length < 2) return null
  // Laid out from the right edge, but kept in reading order for the keyboard and for screen readers.
  let x = RIGHT
  const at = []
  for (let i = fields.length - 1; i >= 0; i--) {
    at[i] = x
    x -= fields[i].tab.length * 7.4 + 20
  }
  return fields.map((field, i) => (
    <Press key={field.id} role="tab" label={field.tab} x={at[i]} y={62} anchor="end" active={i === active} onPress={() => onField(i)} />
  ))
}

// What the pocket meter has to say, in the player's words.
function describePocket(pocket, running, source) {
  const stats = pocketStats(pocket.notes.map((note) => note.offsetMs))
  if (pocket.status === 'unsupported') return { word: 'No input', note: 'This browser cannot listen to an instrument' }
  if (pocket.status === 'blocked') return { word: 'No input', note: 'Input blocked: allow it for this page and try again' }
  if (pocket.status === 'starting') return { word: 'Wait', note: 'Opening the input' }
  if (pocket.status === 'calibrating') return { word: 'Quiet', note: 'Measuring: the clicks have to reach the input' }
  if (pocket.message) return { word: pocket.message.word, note: pocket.message.note }
  if (!stats || stats.count < 3) {
    return {
      word: 'Play',
      note: running ? 'Listening for your notes'
        : source === 'line' ? 'Plug in, start the click and play along' : 'Start the click and play along, through an amp',
    }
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

function Home({ settings, transport, meter, engine, pocket, runtime }) {
  const counting = transport.phase === 'count'
  const bpm = transport.running && transport.bpm ? transport.bpm : settings.bpm
  const heard = settings.pocket.on ? describePocket(pocket, transport.running, pocketSource(settings, runtime)) : null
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

function PageArt({ id, field, settings, transport, engine, onGapBar }) {
  const meter = getMeter(settings.meter)
  const playing = transport.running && transport.phase === 'play'
  switch (id) {
    case 'meter': return <MeterScene accents={accentsFor(settings)} beat={playing ? transport.beat : null} x={ART.x} y={ART.y} />
    case 'divide': return <BeatScene engine={engine} bpm={settings.bpm} per={settings.per} swing={settings.swing} x={ART.x} y={ART.y} />
    case 'voice': return <VoiceScene engine={engine} voice={settings.voice} bpm={settings.bpm} x={ART.x} y={ART.y - 2} />
    case 'groove': return field === 'swing'
      ? <BeatScene engine={engine} bpm={settings.bpm} per={2} swing={settings.swing} x={ART.x} y={ART.y} />
      : <KitScene engine={engine} x={ART.x + 10} y={ART.y + 2} scale={0.92} />
    case 'level': return <LevelScene engine={engine} level={settings.level} x={ART.x} y={ART.y - 4} />
    case 'count': return <CountScene n={meter.n} bars={settings.count.bars} countBeat={transport.phase === 'count' ? transport.countBeat : null} x={ART.x} y={ART.y} />
    case 'climb': return <ClimbScene engine={engine} from={settings.bpm} climb={settings.climb} x={ART.x + 8} y={ART.y + 26} w={126} h={42} labels />
    case 'gap': return <GapScene gap={settings.gap} n={meter.n} bar={playing ? transport.bar : null} x={ART.x - 16} y={ART.y - 4} onToggle={onGapBar} />
    default: return null
  }
}

function Page({ settings, transport, focus, engine, runtime, onField, onGapBar }) {
  const key = getKey(focus.key)
  const field = key.fields[focus.field]
  const { value, unit, note } = field.show(settings, runtime)
  const stroked = canStroke(value)
  const height = 64
  const unitX = LEFT + (stroked ? strokeWidthOf(value, height) + 12 : 0)
  return (
    <g className="readout">
      <text className="s-label" x={LEFT} y={62}>{key.label}</text>
      <Tabs fields={key.fields} active={focus.field} onField={onField} />
      {stroked
        ? <StrokeNumber value={value} x={LEFT} y={76} height={height} weight={4} />
        : <text className="s-big" x={LEFT - 3} y={140} style={{ fontSize: fitSize(value, TEXT_ROOM) }}>{value}</text>}
      {unit && stroked && <text className="s-dim" x={unitX} y={140}>{unit}</text>}
      {note && <text className="s-note" x={LEFT} y={160}>{note}</text>}
      <PageArt id={key.id} field={field.id} settings={settings} transport={transport} engine={engine} onGapBar={onGapBar} />
    </g>
  )
}

// On Pocket and Tune the big number is what is heard, not the setting under the wheel,
// so the setting being turned is written small under its name.
function WheelValue({ field, settings, runtime }) {
  const { value, unit } = field.show(settings, runtime)
  const text = [value, unit].filter(Boolean).join(' ')
  return <text className="s-mini is-wheel" x={RIGHT} y={81} textAnchor="end">{text.length > 34 ? `${text.slice(0, 33)}…` : text}</text>
}

function PocketPage({ settings, transport, focus, runtime, pocket, onField, onCalibrate }) {
  const key = getKey('pocket')
  const field = key.fields[focus.field]
  const source = pocketSource(settings, runtime)
  const heard = describePocket(pocket, transport.running, source)
  const listening = pocket.status === 'listening'
  return (
    <g className="readout">
      <text className="s-label" x={LEFT} y={62}>Pocket</text>
      {listening && !transport.running && <Press label="Calibrate" x={LEFT + 64} y={62} onPress={onCalibrate} />}
      <Tabs fields={key.fields} active={focus.field} onField={onField} />
      <WheelValue field={field} settings={settings} runtime={runtime} />
      {heard.value
        ? <StrokeNumber value={heard.value} x={LEFT} y={80} height={60} weight={4} />
        : <text className="s-big" x={LEFT - 3} y={140} style={{ fontSize: fitSize(heard.word, TEXT_ROOM, 62) }}>{heard.word}</text>}
      {heard.value && <text className="s-dim" x={LEFT + strokeWidthOf(heard.value, 60) + 12} y={140}>{heard.unit}</text>}
      <text className="s-note" x={LEFT} y={160}>{heard.note}</text>
      <PocketLane notes={pocket.notes} x={ART.x + 4} y={ART.y + 32} w={130} h={32} labels />
      {(listening || pocket.status === 'calibrating') && <InputMeter levelRef={pocket.levelRef} x={ART.x + 4} y={ART.y + 22} w={130} />}
    </g>
  )
}

function TunePage({ settings, focus, runtime, tuner, onField }) {
  const key = getKey('tune')
  const field = key.fields[focus.field]
  const { tune } = settings
  const playing = tune.mode === 'tone'
  const note = playing ? key.fields[1].show(settings, runtime).note
    : tuner.status === 'listening' ? `Listening on ${inputLabel(settings, runtime)}`
    : tuner.status === 'starting' ? 'Opening the input'
    : tuner.status === 'unsupported' ? 'This browser cannot listen to an instrument'
    : tuner.status === 'blocked' ? 'Input blocked: allow it for this page and try again'
    : ''
  return (
    <g className="readout">
      <text className="s-label" x={LEFT} y={62}>Tune</text>
      <Tabs fields={key.fields} active={focus.field} onField={onField} />
      {field.id !== 'mode' && !(playing && field.id === 'note') && <WheelValue field={field} settings={settings} runtime={runtime} />}
      {playing ? (
        <>
          <text className="s-big" x={LEFT - 3} y={140} style={{ fontSize: 80 }}>{TONE_NOTES[tune.tone]}</text>
          <ToneScene note={tune.tone} on={tune.on} x={ART.x - 8} y={ART.y + 14} w={126} />
        </>
      ) : (
        <TunerScene readingRef={tuner.readingRef} mode={tune.mode} target={tune.target} a4={tune.a4} />
      )}
      <text className="s-note" x={LEFT} y={160}>{note}</text>
    </g>
  )
}

export function Screen({ settings, transport, focus, engine, runtime, pocket, tuner, onBeatTap, onField, onGapBar, onCalibrate }) {
  // True for the first second, while the display draws itself on.
  const [boot, setBoot] = useState(true)
  useEffect(() => {
    const id = setTimeout(() => setBoot(false), 1400)
    return () => clearTimeout(id)
  }, [])

  const meter = getMeter(settings.meter)
  const accents = accentsFor(settings)
  const groove = activeGroove(settings.groove.id, settings.meter)
  const sounding = settings.tune.on && settings.tune.mode === 'tone'
  // Climb, gap and pocket draw themselves; these two have nowhere else to show.
  const flags = [
    settings.count.on && `Count ${settings.count.bars}`,
    sounding && `Tone ${TONE_NOTES[settings.tune.tone]}`,
  ].filter(Boolean)
  const playing = transport.running && transport.phase === 'play'
  const page = focus?.key

  return (
    <div className="screen" data-running={transport.running} data-boot={boot}>
      <svg viewBox="0 0 356 252" role="group" aria-label="Display">
        <defs>
          <filter id="glow" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="4.5" />
          </filter>
        </defs>

        {/* What is playing: the meter, then the drummer's groove, or how the click is divided and voiced */}
        <text className="s-status" x={LEFT} y={27}>
          <tspan>{meter.id}</tspan>
          {groove
            ? <tspan dx="14" className="is-on">{groove.label}</tspan>
            : <><tspan dx="14">{divisionLabel(settings.per, meter.d)}</tspan><tspan dx="14">{getVoice(settings.voice).label}</tspan></>}
        </text>
        <text className="s-status is-on" x={RIGHT} y={27} textAnchor="end">
          {flags.map((flag, i) => <tspan key={flag} dx={i ? 12 : 0}>{flag}</tspan>)}
        </text>

        <g key={page ?? 'home'} className="readout-swap">
          {!focus && <Home settings={settings} transport={transport} meter={meter} engine={engine} pocket={pocket} runtime={runtime} />}
          {page === 'pocket' && (
            <PocketPage settings={settings} transport={transport} focus={focus} runtime={runtime} pocket={pocket} onField={onField} onCalibrate={onCalibrate} />
          )}
          {page === 'tune' && <TunePage settings={settings} focus={focus} runtime={runtime} tuner={tuner} onField={onField} />}
          {focus && page !== 'pocket' && page !== 'tune' && (
            <Page settings={settings} transport={transport} focus={focus} engine={engine} runtime={runtime} onField={onField} onGapBar={onGapBar} />
          )}
        </g>

        <StringScene
          engine={engine} n={meter.n} accents={accents} per={groove ? 1 : settings.per} swing={settings.swing}
          voice={settings.voice} level={settings.level} drone={sounding}
          running={transport.running} rest={transport.rest} gap={settings.gap} bar={playing ? transport.bar : null}
          onBeatTap={onBeatTap}
        />
      </svg>
    </div>
  )
}
