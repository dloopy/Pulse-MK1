# Pulse — Claude Code Memory

> Browser metronome, drum grooves and tuner for bass players, drawn as one piece of hardware. React 18 + Vite 6 + Web Audio API.

## Build & Test

```bash
npm install            # Install deps (Node 18+)
npm run dev            # Vite dev server
npm run build          # Production build -> dist/
npm run preview        # Preview production build
npm test               # Vitest (jsdom env)
npm run test:ui        # Vitest UI
```

## Architecture

- Entry: `index.html` -> `src/main.jsx` -> `src/App.jsx` -> `src/components/Pulse.jsx`
- `src/engine/` — no React
  - `music.js` pure rules: meters, beat levels, divisions, swing, mix, climb, gap, tap, notes, pocket maths
  - `dsp.js` filters, partials, noise, loudness measurement (plain Float32Arrays)
  - `voices.js` the nine click voices as synthesis recipes, rendered to buffers and loudness-matched
  - `drums.js` the twelve drums of the kit (three strokes each); `grooves.js` the patterns, as step strings
  - `MetronomeEngine.js` scheduler, transport, output chain, reference tone
  - `clock.worker.js` background-safe timer
  - `input/` `AudioInput.js` (one shared input for tuner and Pocket), `channel.js` (picks the live channel)
  - `tuner/` `pitch.js` (pitch tracker), `tuner.worklet.js`, `TunerListener.js`
  - `pocket/` `onset.js` (note detectors for mic and line), `pocket.worklet.js`, `PocketListener.js`
- `src/state/` — `settings.js` (defaults, validation, storage, migration from the first Pulse),
  `setups.js` (the five stored setups and their factory contents),
  `params.js` (the table of every key and everything the wheel can edit)
- `src/hooks/` — `useEngine`, `useInput`, `useTuner`, `usePocket`, `useRotary` (wheel drag/scroll), `useStageScale`
- `src/components/` — `Pulse` (the device), `Screen`, `StringScene`, `StrokeNumber`, `Wheel`,
  `Controls` (keys, setup buttons and tap pad), `scenes/` (`VoiceScene`, `Scenes`, `frame.js` timing helpers)
- `src/styles/` — `tokens.css` (colours per finish), `device.css` (body), `screen.css` (glass)
- `src/test/` — Vitest tests

## Design Principles

See `docs/design-context.md` for the full brief. Non-negotiables:

1. It is one object — no cards, modals, toasts or anything a real device would not have
2. The bar is a bass string — every setting shows on that one drawing
3. Amber is light — amber only where something is on (ball, lamps, running start button)
4. The screen tells the truth — animation is driven by the audio clock, never decorative
5. Plain words on the glass — players may not read notation

## Audio / Timing

- All sound synthesised via Web Audio API — zero assets. Voices are rendered once into
  `AudioBuffer`s at the context's sample rate (3–35 ms each) and played back sample-accurately
- Every voice has five articulations (`down`, `accent`, `beat`, `soft`, `sub`), matched by K-weighted
  energy in `renderVoice`, peak-limited to -1 dBFS. `voices.test.js` guards levels and balance.
  To retune by ear change a recipe or a voice's `trim`; don't add gain in the engine
- Slow-attack voices (shaker) carry a `lead`: the engine starts them that much early
- Output: voices, drums and reference tone → level → soft limiter (`WaveShaper`) → destination
- BPM range: 30–240
- Clicks are scheduled on `AudioContext.currentTime` with a 120 ms lookahead; a worker timer wakes
  the scheduler so it keeps time in a background tab. Never use `setInterval` for beat playback
- Tempo steps (climb), silent bars and random drops (gap) are decided in the scheduler, on the beat
- After a stall the scheduler steps over missed beats instead of firing them in a burst
- The screen reads `engine.position()` and `engine.onTick()`; it never keeps its own clock.
  Scenes use `beatClock()` from `scenes/frame.js`
- Shift moves the click by a fraction of the beat (`shiftOffset`); the beat itself is unmoved, so
  `engine.position()`, the count-in and the drummer stay on it, and `engine.grid` holds both
- The engine tapes every sound, beat and tick of a run. `stop()` cuts the last bars into
  `engine.take`; `engine.replay(recording)` plays that record back shifted in time, through the same
  `position()`/`onTick()` the screen already reads. The player's audio comes from a 45 s ring in
  `pocket.worklet.js`, in memory only
- Grooves: a groove only plays in its own meter (`activeGroove`); `FOLLOW` is generated from the
  player's accents and fits any. Add a groove by adding rows to `GROOVES`; `grooves.test.js`
  checks every row fills whole bars and names real drums
- Tuner (`tuner/pitch.js`): a coarse stage (NSDF) names the note, a fine stage reads the drift of
  the phase against a reference. Steady notes are held to 0.01 cent in `pitch.test.js`. Readings
  marked `rough` are the coarse stage alone; the display holds the last fine one over them
- Pocket has two detectors (`createDetector`): `mic` listens below 350 Hz and subtracts the
  current voice's known leak (`leakOf`); `line` also listens to the bite of the pluck above 700 Hz,
  so it times notes played over a ringing one. Through a microphone, Kick cannot be told from a bass

## Conventions

- JSX over TSX (current codebase is JS). Don't introduce TS without reason.
- Plain CSS with custom properties. No Tailwind, no CSS-in-JS. Colours come from `tokens.css`
- The device is laid out at a fixed 400 × 740 and scaled as a whole (`useStageScale`); position its
  parts in px, not in responsive units
- Fonts: Barlow (body print), Barlow Condensed (glass). Big numbers use `StrokeNumber`, not a font
- A new setting is a new entry in `src/state/params.js` plus its default and validation in `settings.js`
- A key with several settings gives each a `tab` name; they are chosen on the glass, never by
  pressing the key repeatedly
- A setting that describes the music belongs in a setup: add it to `FIELDS` in `setups.js`.
  One that describes the room or the instrument (level, input, tuner, finish) does not
- A new scene goes in `components/scenes/` and is drawn from `beatClock()` / `engine.onTick()`
- Component files are PascalCase, hooks are `useSomething.js`
- Tests live in `src/test/` with a `.test.js` / `.test.jsx` suffix

## Known Traps

- Vitest config is inside `vite.config.js` (not a separate `vitest.config`). Don't duplicate.
- `private: true` in package.json — do not `npm publish`
- Setups are stored under `pulse-setups-v1`, apart from the settings. Slots never stored fall back
  to `FACTORY`
- Pointer handlers test `!(e.button > 0)`, not `e.button === 0`: jsdom's pointer events carry no button
- Settings are stored under `pulse-state-v3`. The first Pulse used `pulse-mk1-state`; `settings.js`
  still reads it once to carry old settings over. Don't remove that without a reason
- Tune and Pocket always load switched off, on purpose: sound and the input must not start
  by themselves on page load
- A tuner left listening is switched off when its page is left (`Pulse.jsx`); set to Tone it stays on
- Pocket and Tune are `sticky` keys: their pages do not return to tempo by themselves
- A field's `min`/`max` in `params.js` may be a function of (settings, runtime); always go through
  `fieldRange()`. `runtime.inputs` is the browser's input list, empty until an input has been allowed
- jsdom has no Web Audio, Worker or Web Animations: the engine and scenes guard for that, and
  `engine.test.js` supplies a fake audio clock
- The worklets are imported as `./x.worklet.js?worker&url` so Vite bundles their imports;
  a plain `new URL()` would ship them unbundled and break in production
- To test the tuner or Pocket without an instrument, start Chrome with `--use-fake-ui-for-media-stream
  --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>` (headless also needs
  `--disable-features=AudioServiceSandbox,AudioServiceOutOfProcess` to read the file)
- CSS rules on `.voice-scene path` beat SVG presentation attributes: set per-part stroke width
  with `style`, not `strokeWidth`
- Large critique PNGs live in `docs/critiques/` — don't re-add them at project root
- The README's images are in `docs/screenshots/` (hero, screen loop, pages). Retake them when the
  look changes; the link preview image lives in the danisosa.com repo (`public/og/pulse.png`)

## Docs

- `docs/design-context.md` — design brief (source of truth for aesthetic decisions)
- `docs/superpowers/specs/2026-12-01-pulse-bass-design.md` — record of this redesign
- `docs/pulse-mk1-spec.html`, `docs/pulse-mk1-prototype.html` — the first Pulse (historical)
- `docs/animation-idea.txt` — loose animation notes from the first Pulse
