<p align="center">
  <a href="https://www.danisosa.com/project/pulse/">
    <img src="docs/screenshots/hero.png" alt="Pulse, a metronome drawn as a small device, in silver and in black. The silver one shows 120 BPM above a string with a ball bouncing along it; the black one shows the drone note A on a bass neck." width="100%">
  </a>
</p>

<h1 align="center">Pulse</h1>

<p align="center">
  A metronome for bass players, built like a piece of gear.<br>
  It runs in the browser: no account, no install, no samples.
</p>

<p align="center">
  <a href="https://www.danisosa.com/project/pulse/"><b>Open Pulse</b></a>
  &nbsp;·&nbsp; <a href="#the-bar-is-a-string">The idea</a>
  &nbsp;·&nbsp; <a href="#the-ten-keys">The keys</a>
  &nbsp;·&nbsp; <a href="#pocket">Pocket</a>
  &nbsp;·&nbsp; <a href="#how-it-keeps-time">How it keeps time</a>
  &nbsp;·&nbsp; <a href="#run-it">Run it</a>
</p>

<br>

## The bar is a string

<p align="center">
  <img src="docs/screenshots/screen.gif" alt="The display running at 120 BPM: a ball bounces from beat to beat along a string, which is plucked where the ball lands." width="640">
</p>

Pulse has one screen and one drawing on it. The bar is a bass string, each beat is a marker on that string, and a ball bounces from marker to marker in time with the click. Where it lands, the string is plucked.

You can follow a bouncing ball out of the corner of your eye, which is where a metronome sits when your hands are on a bass.

Tap a beat to change how it is played:

| On the string | The beat is |
| :-: | --- |
| `◉` | accented |
| `•` | normal |
| `(•)` | a ghost note: soft |
| `×` | silent |

Everything else you set shows on the same string. Divide adds small ticks between the beats, and swing pushes them late. A kick makes the string swell slowly where a click makes it snap. In a silent bar the string turns dotted and the ball goes hollow.

## The ten keys

There is one wheel. It sets the tempo, from 30 to 240, and its centre starts and stops the click. Press a key and the wheel sets that key's value instead.

<img src="docs/screenshots/pages.png" alt="Six of the settings pages: meter in 7/8 with its groups drawn as slurs, the kick voice with a drum being played, a staircase of tempos for climb, four bars for gap with one silent, a level meter, and swing." width="100%">

Each page has a drawing that moves with the click. The drumstick winds up before the beat and lands on it. The ball on the staircase rolls along a step for as many bars as you set, then hops up to the next tempo.

**Light keys choose a value.** Press again, or leave it for eight seconds, and the wheel goes back to tempo.

| Key | Sets |
| --- | --- |
| **Meter** | 2/4, 3/4, 4/4, 5/4, 6/4, 7/4, 6/8, 7/8, 9/8, 12/8 |
| **Divide** | 1 to 6 clicks per beat |
| **Swing** | 50% (straight) to 75%, when a beat has 2 or 4 clicks |
| **Voice** | Click, Tone, Wood, Clave, Rim, Cowbell, Hi-hat, Shaker, Kick, Kit |
| **Level** | Volume |

**Dark keys are practice aids, each with a lamp.** One press switches it on and shows its settings. Press again while they show to switch it off. Where a key has several settings, touch the one you want on the glass.

| Key | Does |
| --- | --- |
| **Count** | Counts you in for one or two bars |
| **Climb** | Steps the tempo towards a target. You set where to, how big a step (1 to 20 BPM) and how many bars at each tempo. When you stop, the tempo you set is still there |
| **Gap** | Plays some bars in silence so you have to keep time alone. Set a cycle of 2 to 8 bars and tap the ones to silence. *Drop* makes single beats vanish at random |
| **Drone** | Holds a note from low E to D♯, and shows where it sits on the neck |
| **Pocket** | Listens to you play and shows how early or late your notes land |

The **Kit** voice turns your accent pattern into a groove: a kick on an accented one, a snare on other accents, a ghost stroke on soft beats, and hi-hat on the rest and in between.

The **tap pad** sets the tempo from your taps.

### Keyboard

| Key | Does |
| --- | --- |
| `Space` | Start and stop |
| `T` | Tap tempo |
| `↑` `↓` | Turn the wheel. Hold `Shift` for bigger steps |
| `1` to `0` | The ten keys, left to right, top row first |
| `←` `→` | Next setting of the open key |
| `Esc` | Back to tempo |

Settings are saved in your browser, and the display stays awake while the click is running.

## Pocket

Pocket uses the microphone to find the start of each note you play and measures it against the click. Each note lands as a mark to the left (early) or right (late) of the click's line. Above it is your average in milliseconds, and how tightly your notes cluster around that.

It keeps measuring through Gap bars, so you can see whether you rush or drag when the click goes away.

- **Nothing is recorded or sent anywhere.** The audio is analysed in the page and thrown away.
- **Calibrate once.** The sound takes time to leave the speaker and come back through the microphone. Press *Calibrate* with the click coming from your speakers and Pulse measures that delay. On headphones, hold one up to the microphone.
- **Through speakers, avoid Kick and Kit.** They sound too much like a bass to tell apart. Any other voice is fine, and on headphones all of them are.
- **Notes need a little air.** A note plucked while the last one is still ringing at full level cannot be dated to the millisecond, so it is skipped instead of guessed.

## How it keeps time

**The sound.** There are no audio files. Each voice is a short synthesis recipe: ringing partials for the woodblock and claves, clashing square waves for the cowbell and hi-hat, a falling, overdriven note for the kick. When the audio starts, each is rendered once into a buffer at your device's sample rate and played back from there, so every click is identical. A voice has five strokes (downbeat, accent, normal, ghost, in between) that differ in tone as well as level. The voices are matched in loudness by measurement, so changing voice does not change the volume.

**The clock.** Clicks are handed to the Web Audio clock 120 ms before they sound, so their timing does not depend on how busy the page is. A timer in a worker wakes the scheduler every 25 ms, which keeps it running when the tab is in the background. If the browser stalls anyway, the scheduler steps over the beats it missed instead of firing them all at once.

**The screen.** The engine keeps a record of what it scheduled. On every frame the screen asks where the music is now, less the time the sound takes to reach the speaker, and draws that. Nothing on the glass keeps its own time.

**The numbers** on the display are not a font. Each digit is one drawn line.

## Run it

Pulse is React 18 and Vite 6 with plain CSS. It uses no audio or interface libraries, and needs Node 18 or later.

```bash
npm install
npm run dev      # start the dev server
npm test         # run the tests
npm run build    # production build in dist/
```

```
src/
├── engine/                  no React in here
│   ├── music.js             the rules: meters, beat levels, swing, climb, gap, tap, pocket maths
│   ├── dsp.js               filters, partials, loudness measurement
│   ├── voices.js            the ten voices, as recipes rendered to buffers
│   ├── MetronomeEngine.js   scheduler, transport, output
│   ├── clock.worker.js      the timer that survives background tabs
│   └── pocket/              note detector, audio worklet, microphone
├── state/
│   ├── settings.js          defaults, validation, storage
│   └── params.js            every key, and everything the wheel can edit
├── hooks/                   useEngine, usePocket, useRotary, useStageScale
├── components/
│   ├── Pulse.jsx            the device
│   ├── Screen.jsx           the glass
│   ├── StringScene.jsx      the bar as a string
│   ├── StrokeNumber.jsx     the numerals
│   ├── scenes/              the drawing beside each setting
│   ├── Wheel.jsx
│   └── Controls.jsx         keys and tap pad
├── styles/                  tokens.css, device.css, screen.css, index.css
└── test/
```

The tests cover the music rules, saved settings, the level and balance of every rendered voice, the scheduler against a fake audio clock, and the note detector against synthesised bass. The design brief is in [`docs/design-context.md`](docs/design-context.md).

<br>

<p align="center">
  Designed and built by <a href="https://www.danisosa.com">Daniel Sosa</a>.
</p>
