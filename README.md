# PULSE

> A metronome for bass players, drawn as one piece of hardware.

---

```
┌──────────────────────────────────────┐
│ pulse ·               BASS METRONOME │
│ ┌──────────────────────────────────┐ │
│ │ 4/4  1/8  WOOD                   │ │
│ │  ╷ ╭─╮ ╭─╮                  BPM  │ │
│ │  │ ╭─╯ │ │              ALLEGRO  │ │
│ │  ╵ ╰── ╰─╯        ●              │ │
│ │ ├──◉───────•───────•───────•───┤ │ │
│ │    1       2       3       4     │ │
│ └──────────────────────────────────┘ │
│ [METER ] [DIVIDE] [VOICE ] [LEVEL ]  │
│ [COUNT·] [CLIMB·] [GHOST·] [DRONE·]  │
│      ╭───────╮         ┌─────────┐   │
│     │  ( ▶ )  │        │ ::::::: │   │
│      ╰───────╯         │ TAP     │   │
│                        └─────────┘   │
└──────────────────────────────────────┘
```

---

## What it is

Pulse runs in the browser and behaves like a small instrument: black glass, one wheel, eight keys and a tap pad. The bar is drawn as a bass string. Each beat is a marker on it, a ball bounces from marker to marker in time, and every click plucks the string where the ball lands.

No accounts, no backend, no samples. Every sound is synthesised with the Web Audio API.

---

## Using it

- **Wheel:** turn it to set the tempo (30–240). Its centre starts and stops the click.
- **Light keys** choose a value: press one and the wheel sets it. Press again, or leave it for eight seconds, and the wheel goes back to tempo.
- **Dark keys** switch a practice aid on and show its settings. Press again while they show to switch it off. Where a key has several settings, touch the one you want on the glass.
- **Beats:** tap a beat on the string to step it through normal, accent, silent and ghost (a soft note).
- **Tap pad:** tap the tempo in.

| Key | Sets |
| --- | --- |
| Meter | 2/4, 3/4, 4/4, 5/4, 6/4, 7/4, 6/8, 7/8, 9/8, 12/8 |
| Divide | 1 to 6 clicks per beat |
| Swing | 50% (straight) to 75%, for 2 or 4 clicks per beat |
| Voice | Click, Tone, Wood, Clave, Rim, Cowbell, Hi-hat, Shaker, Kick, Kit |
| Level | Volume |
| Count | A count-in of one or two bars |
| Climb | The tempo steps towards a target: where to, how big a step (1–20), every how many bars |
| Gap | A cycle of 2–8 bars; tap the ones to play in silence. Plus a chance for any beat to drop out |
| Drone | A held note, low E to D♯, shown on the neck |
| Pocket | Listens through the microphone and shows how early or late your notes land |

**Kit** turns the accent pattern into a groove: kick on an accented one, snare on other accents, a ghost stroke on soft beats, hi-hat on the rest and in between.

**Pocket** needs the microphone. Nothing is recorded or sent anywhere. Press *Calibrate* once with the click coming from your speakers, so it can measure the delay between the two; on headphones, hold one to the microphone. Through speakers, use any voice except Kick or Kit, which sound too much like a bass to tell apart. Notes played while the last one is still ringing are skipped.

Keyboard: `Space` start/stop · `T` tap · `↑ ↓` turn the wheel (`Shift` for bigger steps) · `1`–`0` the ten keys · `← →` next setting · `Esc` back to tempo.

Settings are saved in the browser. The display stays awake while the click is running.

---

## Tech

| | |
|---|---|
| Framework | React 18 |
| Build | Vite 6 |
| Audio | Web Audio API (no dependencies) |
| Styling | Plain CSS + custom properties |
| Tests | Vitest + Testing Library |
| Fonts | Barlow, Barlow Condensed |

No audio or UI libraries. The numerals on the display are drawn by Pulse itself, one line per digit.

---

## Audio architecture

- **Voices** are synthesis recipes (`src/engine/voices.js`) rendered once into buffers when the audio starts: modal partials for wood and claves, band-limited squares for cowbell and hi-hat, a driven pitch sweep for the kick. Each has five articulations, matched in loudness by measurement and limited to −1 dBFS.
- **Scheduling:** `MetronomeEngine.js` hands clicks to the audio clock 120 ms ahead. A worker timer wakes it every 25 ms, so it keeps time in a background tab, and after a stall it steps over missed beats instead of firing them at once.
- **What you see is what you hear:** the engine keeps a record of what it scheduled. The screen asks "where is the music now?" on every frame, offset by the output latency.
- **Pocket:** a detector in an audio worklet finds note onsets below 350 Hz and time-stamps them on the same clock as the clicks.

---

## Getting started

```bash
npm install
npm run dev
```

```bash
npm test          # run tests
npm run test:ui   # Vitest UI
npm run build     # production build
```

---

## Project structure

```
src/
├── engine/
│   ├── music.js             # pure rules: meters, levels, swing, climb, gap, tap, pocket
│   ├── dsp.js               # filters, partials, loudness
│   ├── voices.js            # the ten voices, rendered to buffers
│   ├── MetronomeEngine.js   # scheduler, transport, output
│   ├── clock.worker.js      # background-safe timer
│   └── pocket/              # note detector, worklet, microphone
├── state/
│   ├── settings.js          # defaults, validation, storage
│   └── params.js            # everything the wheel can edit
├── hooks/                   # useEngine, usePocket, useRotary, useStageScale
├── components/
│   ├── Pulse.jsx            # the device
│   ├── Screen.jsx           # the glass
│   ├── StringScene.jsx      # the bar as a string
│   ├── StrokeNumber.jsx     # Pulse's numerals
│   ├── scenes/              # the drawing beside each setting
│   ├── Wheel.jsx
│   └── Controls.jsx         # keys and tap pad
├── styles/                  # tokens.css, device.css, screen.css, index.css
└── test/
```


---

*Built with care. Use it daily.*
