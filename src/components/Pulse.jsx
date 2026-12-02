import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { activeGroove } from '../engine/grooves'
import { SHIFTS, TONE_NOTES, getMeter, nextLevel, tapTempo } from '../engine/music'
import { getVoice } from '../engine/voices'
import { useEngine } from '../hooks/useEngine'
import { useInput } from '../hooks/useInput'
import { usePocket } from '../hooks/usePocket'
import { useStageScale } from '../hooks/useStageScale'
import { useTuner } from '../hooks/useTuner'
import { KEYS, TEMPO, fieldRange, getKey, pocketSource, stepField } from '../state/params'
import { FINISHES, accentsFor, loadSettings, saveSettings, setAccent, toggleGapBar } from '../state/settings'
import { SETUP_COUNT, applySetup, describeSetup, loadSetups, matchesSetup, saveSetups, toSetup } from '../state/setups'
import { KeyCap, SetupRow, TapPad } from './Controls'
import { Screen } from './Screen'
import { Wheel } from './Wheel'

const SIZE = { width: 400, height: 740 }
const RETURN_MS = 8000   // an untouched setting hands the wheel back to tempo
const MESSAGE_MS = 5000  // how long the result of a calibration stays on the glass
const NOTICE_MS = 2400   // how long a word about a setup stays on the glass
const HOLD_MS = 600      // how long a setup's key is held to store

export function Pulse() {
  const [settings, setSettings] = useState(loadSettings)
  const [focus, setFocus] = useState(null) // null = tempo, else { key, field }
  const [pocketMessage, setPocketMessage] = useState(null)
  const [setups, setSetups] = useState(loadSetups)
  const [notice, setNotice] = useState(null) // a passing word on the glass, e.g. "Setup 2 · Funk · 96"
  const scale = useStageScale(SIZE)
  const wheelRef = useRef(null)
  const taps = useRef([])
  const returnTimer = useRef(0)

  const config = useMemo(
    () => ({ ...settings, meter: getMeter(settings.meter), accents: accentsFor(settings) }),
    [settings],
  )
  const { engine, transport, toggle, follow, hasTake } = useEngine(config)

  // The audio input is shared by Pocket and the tuner. `runtime` is what the settings table needs
  // to know that is not a setting: which inputs exist right now.
  const { input, inputs, refresh: refreshInputs } = useInput(engine)
  const runtime = useMemo(() => ({ inputs }), [inputs])

  const pocketMeter = usePocket(engine, input, {
    on: settings.pocket.on,
    deviceId: settings.input.deviceId,
    source: pocketSource(settings, runtime),
    voice: settings.voice,
    latencyMs: settings.pocket.latency,
    // Until it has been measured, start from what the browser says the delay is.
    onEstimate: (ms) => setSettings((s) => (s.pocket.latency === null ? { ...s, pocket: { ...s.pocket, latency: ms } } : s)),
    onOpen: refreshInputs, // the browser only names its inputs once one has been allowed
  })
  const pocket = { ...pocketMeter, message: pocketMessage }
  // The Pocket lamp is only lit while the input is really open.
  const pocketOpen = ['starting', 'listening', 'calibrating'].includes(pocketMeter.status)

  // The tuner listens only while its page shows a needle or a strobe; set to play a tone, it sounds instead.
  const tuner = useTuner(engine, input, {
    on: settings.tune.on && settings.tune.mode !== 'tone',
    deviceId: settings.input.deviceId,
    onOpen: refreshInputs,
  })

  useEffect(() => { saveSettings(settings) }, [settings])
  useEffect(() => { saveSetups(setups) }, [setups])
  useEffect(() => {
    if (!notice) return undefined
    const id = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(() => { document.documentElement.dataset.finish = settings.finish }, [settings.finish])

  const field = focus ? getKey(focus.key).fields[focus.field] : TEMPO
  // The handlers below are stable; they read whatever is current through this.
  const now = useRef({})
  now.current = { settings, setups, focus, field, runtime, running: transport.running }

  // ── The wheel goes back to tempo when a setting is left alone ──────────────
  // Pocket and the tuner are watched, not set, so their pages stay until they are closed.
  const armReturn = useCallback(() => {
    clearTimeout(returnTimer.current)
    const open = now.current.focus
    if (open && getKey(open.key).sticky) return
    returnTimer.current = setTimeout(() => setFocus(null), RETURN_MS)
  }, [])
  useEffect(() => {
    if (focus) armReturn()
    else clearTimeout(returnTimer.current)
    return () => clearTimeout(returnTimer.current)
  }, [focus, armReturn])

  const turn = useCallback((steps) => {
    armReturn()
    setSettings((s) => stepField(s, now.current.field, steps, now.current.runtime))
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

  // ── Setups: a press recalls, a hold stores ─────────────────────────────────
  const recallSetup = useCallback((index) => {
    const setup = now.current.setups[index]
    setSettings((s) => applySetup(s, setup))
    setFocus(null)
    setNotice(`Setup ${index + 1} · ${describeSetup(setup)}`)
  }, [])

  const storeSetup = useCallback((index) => {
    const setup = toSetup(now.current.settings)
    setSetups((list) => list.map((old, i) => (i === index ? setup : old)))
    setNotice(`Stored in ${index + 1}`)
    navigator.vibrate?.(12)
  }, [])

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

  // A tuner left listening while its page is away would hold the input open for nothing, so leaving
  // the page switches it off. Playing a tone is different: that is meant to go on under the click.
  useEffect(() => {
    if (focus?.key === 'tune') return
    setSettings((s) => (s.tune.on && s.tune.mode !== 'tone' ? { ...s, tune: { ...s.tune, on: false } } : s))
  }, [focus])

  // A fresh run starts with a clean pocket meter. Playing a take back is not a fresh run.
  const clearPocket = pocketMeter.clear
  useEffect(() => {
    if (transport.running && !transport.replaying) clearPocket()
  }, [transport.running, transport.replaying, clearPocket])

  // Listen back: the last bars again, the player's own playing laid over the click.
  const listenBack = useCallback(async () => {
    clearTimeout(returnTimer.current)
    if (await pocketMeter.listen()) follow()
  }, [pocketMeter.listen, follow])

  // Hear a voice as soon as it is chosen, a groove once the wheel pauses on it, and the level as it is set.
  const grooveId = activeGroove(settings.groove.id, settings.meter)?.id ?? null
  const heard = useRef({ voice: settings.voice, level: settings.level, mix: settings.mix, groove: grooveId })
  useEffect(() => {
    const before = heard.current
    heard.current = { voice: settings.voice, level: settings.level, mix: settings.mix, groove: grooveId }
    if (before.voice !== settings.voice) {
      engine.audition('down')
      return undefined
    }
    let play = null
    if (before.groove !== grooveId) play = grooveId ? () => engine.auditionGroove() : () => engine.stopAudition()
    else if (before.level !== settings.level) play = () => (grooveId ? engine.auditionGroove() : engine.audition('beat'))
    else if (before.mix !== settings.mix) play = () => engine.audition('sub')
    if (!play) return undefined
    const id = setTimeout(play, 110) // once the wheel pauses, not on every step
    return () => clearTimeout(id)
  }, [engine, settings.voice, settings.level, settings.mix, grooveId])

  // ── Keyboard: the same controls, without reaching for the mouse ────────────
  useEffect(() => {
    // Shift and a number is a setup: a tap recalls it, holding the number stores, like the buttons.
    const held = new Map() // key code → { timer, stored }
    const setupOf = (e) => (/^Digit[1-5]$/.test(e.code) ? Number(e.code.slice(5)) - 1 : -1)
    const onKeyUp = (e) => {
      const press = held.get(e.code)
      if (!press) return
      clearTimeout(press.timer)
      held.delete(e.code)
      if (!press.stored) recallSetup(setupOf(e))
    }
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.shiftKey && setupOf(e) >= 0) {
        e.preventDefault()
        if (e.repeat || held.has(e.code)) return
        const press = { stored: false, timer: 0 }
        press.timer = setTimeout(() => { press.stored = true; storeSetup(setupOf(e)) }, HOLD_MS)
        held.set(e.code, press)
        return
      }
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
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKeyUp)
      held.forEach((press) => clearTimeout(press.timer))
    }
  }, [toggle, turn, tap, pressKey, selectField, recallSetup, storeSetup])

  const shown = focus ? field.show(settings, runtime) : null
  const valueText = shown ? [shown.value, shown.unit].filter(Boolean).join(' ') : `${settings.bpm} beats per minute`
  const range = fieldRange(field, settings, runtime)
  const groove = activeGroove(settings.groove.id, settings.meter)
  const summary = [
    `${settings.bpm} beats per minute`, settings.meter, groove ? `${groove.label} groove` : getVoice(settings.voice).label,
    settings.shift > 0 && !groove && `click on ${SHIFTS[settings.shift].name.toLowerCase()}`,
    transport.replaying ? 'playing back' : transport.running ? 'running' : 'stopped',
    settings.tune.on && settings.tune.mode === 'tone' && `tone ${TONE_NOTES[settings.tune.tone]}`,
    notice,
  ].filter(Boolean).join(', ')
  const activeSetup = setups.findIndex((setup) => matchesSetup(settings, setup))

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
            settings={settings} transport={transport} focus={focus} engine={engine} runtime={runtime}
            pocket={pocket} tuner={tuner} notice={notice} hasTake={hasTake}
            onBeatTap={tapBeat} onField={selectField} onGapBar={tapGapBar} onCalibrate={calibrate}
            onListen={listenBack} onStop={toggle}
          />
          <p className="sr-only" role="status">{summary}</p>

          <SetupRow count={SETUP_COUNT} activeIndex={activeSetup} onRecall={recallSetup} onStore={storeSetup} />

          <div className="keys" role="group" aria-label="Settings">
            {KEYS.map((key) => (
              <KeyCap
                key={key.id} label={key.label} selected={focus?.key === key.id}
                tone={key.isOn ? 'dark' : 'light'} hasLamp={Boolean(key.isOn)}
                lit={(key.isOn?.(settings) ?? false) && !(key.id === 'pocket' && !pocketOpen)}
                onPress={() => pressKey(key.id)}
              />
            ))}
          </div>

          <Wheel
            ref={wheelRef} engine={engine} field={field} range={range} value={field.read(settings, runtime)} valueText={valueText}
            label={focus ? getKey(focus.key).label : 'Tempo'} running={transport.running}
            onStep={turn} onToggle={toggle}
          />
          <TapPad onTap={tap} />
        </div>
      </div>

      <footer className="caption">
        <p className="caption-keys" aria-label="Keyboard shortcuts">
          <kbd>space</kbd> start <kbd>T</kbd> tap <kbd>↑ ↓</kbd> wheel <kbd>1 – 0</kbd> keys <kbd>← →</kbd> next setting <kbd>⇧ 1 – 5</kbd> setups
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
