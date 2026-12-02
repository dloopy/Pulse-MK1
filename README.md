<p align="center">
  <a href="https://www.danisosa.com/project/pulse/">
    <img src="docs/screenshots/hero.png" alt="Pulse, a metronome drawn as a small device, in silver and in black. The silver one shows 120 BPM and a funk groove above a string with a ball bouncing along it; the black one shows its tuner reading an A exactly in tune." width="100%">
  </a>
</p>

<h1 align="center">Pulse</h1>

<p align="center">
  A metronome, drummer and tuner for bass players, built like a piece of gear.<br>
  It runs in the browser: no account, no install, no samples.
</p>

<p align="center">
  <a href="https://www.danisosa.com/project/pulse/"><b>Open Pulse</b></a>
  &nbsp;·&nbsp; <a href="#the-bar-is-a-string">The idea</a>
  &nbsp;·&nbsp; <a href="#the-ten-keys">The keys</a>
  &nbsp;·&nbsp; <a href="#the-drummer">The drummer</a>
  &nbsp;·&nbsp; <a href="#the-tuner">The tuner</a>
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

<img src="docs/screenshots/pages.png" alt="Six of the pages: the funk groove with a drum kit being played, the tuner's needle and its strobe both showing an A in tune, a staircase of tempos for climb, four bars for gap with one silent, and the click moved onto the and." width="100%">

Each page has a drawing that moves with the click. The drumstick winds up before the beat and lands on it. The ball on the staircase rolls along a step for as many bars as you set, then hops up to the next tempo.

**Light keys choose what is played.** Press again, or leave it for eight seconds, and the wheel goes back to tempo. Where a key has several settings, touch the one you want on the glass.

| Key | Sets |
| --- | --- |
| **Meter** | 2/4, 3/4, 4/4, 5/4, 6/4, 7/4, 6/8, 7/8, 9/8, 12/8 |
| **Divide** | *Clicks*: 1 to 6 per beat. *Swing*: 50% (straight) to 75%. *Mix*: how loud the clicks between beats are, from silent to as loud as the beat. *Shift*: moves the click off the beat |
| **Voice** | Click, Tone, Wood, Clave, Rim, Cowbell, Hi-hat, Shaker, Kick |
| **Groove** | A drummer in place of the click: see below |
| **Level** | Volume |

**Dark keys are practice aids, each with a lamp.** One press switches it on and shows its settings. Press again while they show to switch it off.

| Key | Does |
| --- | --- |
| **Count** | Counts you in for one or two bars. With a groove on, the drummer counts in on the sticks |
| **Climb** | Steps the tempo towards a target. You set where to, how big a step (1 to 20 BPM) and how many bars at each tempo. When you stop, the tempo you set is still there |
| **Gap** | Plays some bars in silence so you have to keep time alone. Set a cycle of 2 to 8 bars and tap the ones to silence. *Drop* makes single beats vanish at random |
| **Pocket** | Listens to you play and shows how early or late your notes land |
| **Tune** | A tuner with a needle and a strobe, and a reference tone to tune or play against |

The **tap pad** sets the tempo from your taps.

### Setups

Under the glass are five numbered buttons, like the presets on a car radio. **Press one to recall a setup. Hold one to store what you have now.** A bar fills along the button while you hold, and the glass says when it is stored.

A setup holds what is played and how it is practised: tempo, meter, accents, clicks, swing, shift, voice, groove, count, climb and gap. It leaves the volume, the tuner and the input alone. A button's lamp is lit while the settings are exactly its setup.

They come filled, as places to start: a rock groove, funk, jazz, a click on two and four only, and two bars of click followed by two of silence. Hold any of them to replace it with your own.

### Shift

*Shift*, under Divide, moves the click off the beat: onto the "e", the "and", the "a", or the second or third triplet. The ball still bounces on the beat, and the string shows the click falling between the markers. You supply the beat; the click only confirms it. With swing on, the "and" is the swung one. A count-in still falls on the beat, so you know where the beat is before the click moves. Shift moves the click, not the drummer.

### Keyboard

| Key | Does |
| --- | --- |
| `Space` | Start and stop |
| `T` | Tap tempo |
| `↑` `↓` | Turn the wheel. Hold `Shift` for bigger steps |
| `1` to `0` | The ten keys, left to right, top row first |
| `←` `→` | Next setting of the open key |
| `Shift` + `1` to `5` | Recall a setup. Hold the number to store |
| `Esc` | Back to tempo |

Settings and setups are saved in your browser. While the click runs, the display stays awake and a small clock on the glass counts how long you have been playing.

## The drummer

**Groove** replaces the click with a drum kit playing a pattern, so you practise against a kick and a snare instead of a beep. Turn the wheel and each groove plays one bar as you pass it.

| Meter | Grooves |
| --- | --- |
| 4/4 | Rock, 16 Beat, Funk, Disco, Motown, Hip-hop, Half-time, Ballad, Reggae, Shuffle, Slow blues, Jazz, Bossa nova, Samba, Son clave |
| 3/4 | Waltz, Jazz waltz |
| 2/4 | Two-beat, March |
| 5/4 | Five, Jazz five |
| 6/4, 7/4 | Six, Seven |
| 6/8 | 6/8 ballad, Afro 6/8 |
| 7/8, 9/8 | 7/8, 9/8 |
| 12/8 | 12/8 blues, Afro 12/8 |

Every meter also has **Follow**, which plays whatever accents you have set on the string: a kick on an accented one, a snare on other accents, a ghost stroke on soft beats and hi-hat on the rest.

*Swing* works on the grooves too, and *Click* keeps your click sounding on top of the drums. Gap and Climb apply to the drummer as they do to the click: in a silent bar the band stops with it.

The kit is twelve synthesised instruments in the manner of the classic drum machines, each with three strokes. It is a drum machine, not a recording of a drummer.

## The tuner

**Tune** listens to your bass and shows the nearest note and how far off it is.

- **Needle** shows cents on a scale. It turns amber within one cent of the note.
- **Strobe** shows four bands that drift left when you are flat and right when you are sharp, and stand still when you are in tune. Each band runs twice as fast as the one above, so the bottom one shows a tenth of a cent that a needle cannot.
- **Tone** plays a note instead of listening, from low E up to D♯, to tune by ear or to play scales against. It keeps sounding under the click when you go back to the tempo.

*Note* aims the tuner at one note instead of following whatever you play. *A4* moves concert pitch between 430 and 450 Hz, for the tuner and the tone alike. *Input* chooses what it listens to.

**How accurate it is.** On a steady note the measurement is good to better than a hundredth of a cent, and the tests hold it to that on every string from a low B up. Two things are worth knowing. A plucked string is not steady: it starts sharp and settles, by far more than a hundredth of a cent, so the second decimal only appears once a note has been held for a moment. And no tuner is more exact than the clock it counts with: an audio interface's clock is typically within about a tenth of a cent of true.

## Inputs

The tuner and Pocket listen to an audio input, chosen under *Input* on either page.

- **Line in** is the one to use with an electric bass: plug it into an audio interface and pick the interface from the list. Pulse hears the bass and nothing else.
- **A microphone** works for an upright, or an electric bass through an amp. An unplugged electric bass is too quiet for one.

Nothing is recorded or sent anywhere. The audio is analysed in the page and thrown away. Inputs are listed by name once you have allowed the page to use one.

## Pocket

Pocket finds the start of each note you play and measures it against the click. Each note lands as a mark to the left (early) or right (late) of the click's line. Above it is your average in milliseconds, and how tightly your notes cluster around that.

It keeps measuring through Gap bars, so you can see whether you rush or drag when the click goes away. With a groove on, your notes are measured against the groove's own sixteenths or triplets.

**Listen back.** When you stop, *Listen* appears on the Pocket page. It plays the last eight bars again (fewer at slow tempos): the same clicks or drums at the same moments, with your own playing laid over them where you really were. The ball, the string and your marks in the lane all happen again as you hear them. What you played is kept in memory only, for the last 45 seconds, and is gone when you close the page.

- **Set the delay once.** Sound takes time to leave Pulse and come back in. Pulse starts from what the browser reports; *Calibrate* measures it properly by playing a run of clicks and listening for them. For that the clicks have to reach the input: through the air to a microphone, or with a cable from your interface's output to its input. You can also set *Delay* by hand.
- **Source** tells Pulse whether the input is a cable or a microphone. It guesses from the input's name; change it if the guess is wrong.
- **Down a cable**, every note is timed, including ones played over a ringing note and dead notes.
- **Through a microphone**, the click leaks in with the bass. Pulse discounts it, but Kick sounds too much like a bass to tell apart, and a note plucked while the last one is still ringing at full level is skipped instead of guessed.

## How it keeps time

**The sound.** There are no audio files. Each voice and each drum is a short synthesis recipe: ringing partials for the woodblock and claves, clashing square waves for the cowbell and cymbals, a falling, overdriven note for the kick. When the audio starts, each is rendered once into a buffer at your device's sample rate and played back from there, so every hit is identical. A voice has five strokes (downbeat, accent, normal, ghost, in between) that differ in tone as well as level. The voices are matched in loudness by measurement, so changing voice does not change the volume.

**The tuner.** A coarse stage finds which note is sounding. A fine stage then compares the note with a steady reference at that pitch and watches the phase between the two drift: the drift per second is the difference in hertz. That is what a strobe tuner shows, done in arithmetic.

**The clock.** Clicks are handed to the Web Audio clock 120 ms before they sound, so their timing does not depend on how busy the page is. A timer in a worker wakes the scheduler every 25 ms, which keeps it running when the tab is in the background. If the browser stalls anyway, the scheduler steps over the beats it missed instead of firing them all at once.

**The tape.** The engine remembers every sound, beat and click of the current run. Listening back replays that record, moved later in time, so a playback is the run itself and not a re-creation of it.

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
│   ├── music.js             the rules: meters, beat levels, swing, climb, gap, tap, notes
│   ├── dsp.js               filters, partials, loudness measurement
│   ├── voices.js            the nine click voices, as recipes rendered to buffers
│   ├── drums.js             the twelve drums of the kit
│   ├── grooves.js           what the drummer plays, written as step patterns
│   ├── MetronomeEngine.js   scheduler, transport, output
│   ├── clock.worker.js      the timer that survives background tabs
│   ├── input/               the shared audio input
│   ├── tuner/               pitch tracker and its audio worklet
│   └── pocket/              note detectors and their audio worklet
├── state/
│   ├── settings.js          defaults, validation, storage
│   ├── setups.js            the five stored setups
│   └── params.js            every key, and everything the wheel can edit
├── hooks/                   useEngine, useInput, useTuner, usePocket, useRotary, useStageScale
├── components/
│   ├── Pulse.jsx            the device
│   ├── Screen.jsx           the glass
│   ├── StringScene.jsx      the bar as a string
│   ├── StrokeNumber.jsx     the numerals
│   ├── scenes/              the drawing beside each setting
│   ├── Wheel.jsx
│   └── Controls.jsx         keys, setup buttons and tap pad
├── styles/                  tokens.css, device.css, screen.css, index.css
└── test/
```

The tests cover the music rules, saved settings, the level and balance of every rendered voice and drum, every groove, the scheduler against a fake audio clock, the tuner's accuracy on synthesised strings, and the note detectors on synthesised bass. The design brief is in [`docs/design-context.md`](docs/design-context.md).

<br>

<p align="center">
  Designed and built by <a href="https://www.danisosa.com">Daniel Sosa</a>.
</p>
