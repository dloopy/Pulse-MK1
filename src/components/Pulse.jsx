import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DRONE_NOTES, getMeter, nextLevel, tapTempo } from '../engine/music'
import { getVoice } from '../engine/voices'
import { useEngine } from '../hooks/useEngine'
import { usePocket } from '../hooks/usePocket'
import { useStageScale } from '../hooks/useStageScale'
import { KEYS, TEMPO, getKey, stepField } from '../state/params'
import { FINISHES, accentsFor, loadSettings, saveSettings, setAccent, toggleGapBar } from '../state/settings'
import { KeyCap, TapPad } from './Controls'
import { Screen } from './Screen'
import { Wheel } from './Wheel'

const SIZE = { width: 400, height: 698 }
const RETURN_MS = 8000   // an untouched setting hands the wheel back to tempo
const MESSAGE_MS = 5000  // how long the result of a calibration stays on the glass

export function Pulse() {
  const [settings, setSettings] = useState(loadSettings)
  const [focus, setFocus] = useState(null) // null = tempo, else { key, field }
  const [pocketMessage, setPocketMessage] = useState(null)
  const scale = useStageScale(SIZE)
  const wheelRef = useRef(null)
  const taps = useRef([])
  const returnTimer = useRef(0)

  const config = useMemo(
    () => ({ ...settings, meter: getMeter(settings.meter), accents: accentsFor(settings) }),
    [settings],
  )
  const { engine, transport, toggle } = useEngine(config)

  const pocketMeter = usePocket(engine, {
    on: settings.pocket.on,
    voice: settings.voice,
    latencyMs: settings.pocket.latency,
    // Until it has been measured, start from what the browser says the delay is.
    onEstimate: (ms) => setSettings((s) => (s.pocket.latency === null ? { ...s, pocket: { ...s.pocket, latency: ms } } : s)),
  })
  const pocket = { ...pocketMeter, message: pocketMessage }
  // The Pocket lamp is only lit while the microphone is really open.
  const listening = ['starting', 'listening', 'calibrating'].includes(pocketMeter.status)

  useEffect(() => { saveSettings(settings) }, [settings])
  useEffect(() => { document.documentElement.dataset.finish = settings.finish }, [settings.finish])

  const field = focus ? getKey(focus.key).fields[focus.field] : TEMPO
  // The handlers below are stable; they read whatever is current through this.
  const now = useRef({})
  now.current = { settings, focus, field, running: transport.running }

  // ── The wheel goes back to tempo when a setting is left alone ──────────────
  const armReturn = useCallback(() => {
    clearTimeout(returnTimer.current)
    returnTimer.current = setTimeout(() => setFocus(null), RETURN_MS)
  }, [])
  useEffect(() => {
    if (focus) armReturn()
    else clearTimeout(returnTimer.current)
    return () => clearTimeout(returnTimer.current)
  }, [focus, armReturn])

  const turn = useCallback((steps) => {
    armReturn()
    setSettings((s) => stepField(s, now.current.field, steps))
  }, [armReturn])

  // A light key opens its setting, and closes it when pressed again. A dark key switches its feature
  // on and opens its settings; pressed again while they show, it switches the feature off.
  const pressKey = useCallback((id) => {
    engine.unlock()
    const key = getKey(id)
    const open = now.current.focus?.key === id
    if (!key.isOn) {
      setFocus(open ? null : { key: id, field: 0 })
    } else if (!key.isOn(now.current.settings)) {
      setSettings((s) => key.setOn(s, true))
      setFocus({ key: id, field: 0 })
    } else if (open) {
      setSettings((s) => key.setOn(s, false))
      setFocus(null)
    } else {
      setFocus({ key: id, field: 0 })
    }
  }, [engine])

  const selectField = useCallback((index) => {
    armReturn()
    setFocus((f) => (f ? { ...f, field: index } : f))
  }, [armReturn])

  const tap = useCallback(() => {
    engine.unlock()
    taps.current = [...taps.current, performance.now()].slice(-8)
    const bpm = tapTempo(taps.current)
    setFocus(null)
    if (bpm) setSettings((s) => ({ ...s, bpm }))
  }, [engine])

  const tapBeat = useCallback((beat) => {
    armReturn()
    setSettings((s) => setAccent(s, beat, nextLevel(accentsFor(s)[beat])))
  }, [armReturn])

  const tapGapBar = useCallback((index) => {
    armReturn()
    setSettings((s) => toggleGapBar(s, index))
  }, [armReturn])

  const calibrate = useCallback(async () => {
    clearTimeout(returnTimer.current) // the page stays up while the clicks play
    const ms = await pocketMeter.calibrate()
    if (ms !== null) setSettings((s) => ({ ...s, pocket: { ...s.pocket, latency: Math.min(400, Math.max(0, ms)) } }))
    setPocketMessage(ms !== null
      ? { word: 'Set', note: `Measured a delay of ${ms} ms. Calibrate again if you change speakers` }
      : { word: 'Again', note: 'Could not hear the clicks: turn up, or hold a headphone to the microphone' })
    armReturn()
  }, [pocketMeter.calibrate, armReturn])
  useEffect(() => {
    if (!pocketMessage) return undefined
    const id = setTimeout(() => setPocketMessage(null), MESSAGE_MS)
    return () => clearTimeout(id)
  }, [pocketMessage])

  // A fresh run starts with a clean pocket meter.
  const clearPocket = pocketMeter.clear
  useEffect(() => { if (transport.running) clearPocket() }, [transport.running, clearPocket])

  // Hear a voice as soon as it is chosen, and the level as it is set.
  const heard = useRef({ voice: settings.voice, level: settings.level })
  useEffect(() => {
    const before = heard.current
    heard.current = { voice: settings.voice, level: settings.level }
    if (before.voice !== settings.voice) {
      engine.audition('down')
      return undefined
    }
    if (before.level === settings.level) return undefined
    const id = setTimeout(() => engine.audition('beat'), 90) // once the wheel pauses, not on every step
    return () => clearTimeout(id)
  }, [engine, settings.voice, settings.level])

  // ── Keyboard: the same controls, without reaching for the mouse ────────────
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const onControl = e.target instanceof Element && e.target.closest('button, [role="button"], [role="tab"], a')
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (k === ' ') {
        if (onControl) return // a focused control takes its own Space
        e.preventDefault()
        if (!e.repeat) toggle()
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault()
        const steps = (k === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? now.current.field.coarse ?? 1 : 1)
        wheelRef.current?.nudge(steps)
        turn(steps)
      } else if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const { focus: f } = now.current
        if (!f) return
        e.preventDefault()
        const count = getKey(f.key).fields.length
        selectField((f.field + (k === 'ArrowRight' ? 1 : count - 1)) % count)
      } else if (k === 'Escape') {
        setFocus(null)
      } else if (k === 't' && !e.repeat) {
        tap()
      } else if (!e.repeat) {
        const key = KEYS.find((item) => item.shortcut === k)
        if (key) pressKey(key.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle, turn, tap, pressKey, selectField])

  const shown = focus ? field.show(settings) : null
  const valueText = shown ? [shown.value, shown.unit].filter(Boolean).join(' ') : `${settings.bpm} beats per minute`
  const summary = [
    `${settings.bpm} beats per minute`, settings.meter, getVoice(settings.voice).label,
    transport.running ? 'running' : 'stopped',
    settings.drone.on && `drone ${DRONE_NOTES[settings.drone.note]}`,
  ].filter(Boolean).join(', ')

  return (
    <main className="stage">
      <div className="fit" style={{ width: SIZE.width * scale, height: SIZE.height * scale }}>
        <div className="device" style={{ transform: `scale(${scale})` }}>
          <header className="brand">
            <h1 className="wordmark">pulse</h1>
            <span className="pilot" data-on={transport.running} aria-hidden="true" />
            <p className="model">Bass metronome</p>
          </header>

          <Screen
            settings={settings} transport={transport} focus={focus} engine={engine} pocket={pocket}
            onBeatTap={tapBeat} onField={selectField} onGapBar={tapGapBar} onCalibrate={calibrate}
          />
          <p className="sr-only" role="status">{summary}</p>

          <div className="keys" role="group" aria-label="Settings">
            {KEYS.map((key) => (
              <KeyCap
                key={key.id} label={key.label} selected={focus?.key === key.id}
                tone={key.isOn ? 'dark' : 'light'} hasLamp={Boolean(key.isOn)}
                lit={(key.isOn?.(settings) ?? false) && !(key.id === 'pocket' && !listening)}
                onPress={() => pressKey(key.id)}
              />
            ))}
          </div>

          <Wheel
            ref={wheelRef} engine={engine} field={field} value={field.read(settings)} valueText={valueText}
            label={focus ? getKey(focus.key).label : 'Tempo'} running={transport.running}
            onStep={turn} onToggle={toggle}
          />
          <TapPad onTap={tap} />
        </div>
      </div>

      <footer className="caption">
        <p className="caption-keys" aria-label="Keyboard shortcuts">
          <kbd>space</kbd> start <kbd>T</kbd> tap <kbd>↑ ↓</kbd> wheel <kbd>1 – 0</kbd> keys <kbd>← →</kbd> next setting
        </p>
        <div className="finishes" role="group" aria-label="Finish">
          {FINISHES.map((finish) => (
            <button
              key={finish} type="button" className="finish" data-finish-swatch={finish}
              aria-label={`${finish} finish`} aria-pressed={settings.finish === finish}
              onClick={() => setSettings((s) => ({ ...s, finish }))}
              onPointerUp={(e) => e.currentTarget.blur()}
            />
          ))}
        </div>
      </footer>
    </main>
  )
}
