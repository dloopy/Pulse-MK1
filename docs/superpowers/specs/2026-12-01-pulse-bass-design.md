# Pulse for bass — design record

**Date:** 2026-12-01 · **Branch:** `redesign/visual-language`

## Brief
Replace the first Pulse, which read as machine-made, with something to show on danisosa.com and to
practise with: timeless in the way of Dieter Rams and Apple, with the character of Teenage
Engineering, and an idea of its own. The existing features are the base; the target is the best
metronome a bassist could have. Full creative licence, new features welcome where they earn their place.

## References inspected (`visual-references/`, kept local, not committed)
- `screens.jpg`, `screen.jpg`, `cassette.jpg` — line-drawn dark screens: one stroke weight, tall thin
  numerals, a small drawing per function that moves with the sound.
- `UI-experiment.webp`, `Bassmaker.webp`, `UI-components.webp` — a matte body around a dark screen,
  soft-touch controls, very large numerals.
- `KO.jpg` — flat grey, black and orange keys, colour used to group them.
- `UI.jpg` — a dial whose lit ticks mark positions on an arc.
- `toggle.jpg` — light glowing from under frosted glass.

**Carried over:** single-weight line drawing on black glass; a matte body with few, large controls;
keys grouped by tone; light from underneath as the "on" signal.
**Invented:** the bar as a bass string with a bouncing ball; numerals drawn as single lines; one wheel
that every key borrows.
**Not repeated:** tape reels, the four coloured encoders, the orange-on-grey key grid, a dial face.

## Approaches considered
1. **Reskin the pedal** (same knobs and modes, new paint). Cheapest, but keeps the layout that made
   the first one feel generic. Rejected.
2. **Screen-only app** (full-bleed animated display, touch gestures). Striking, but stops being an
   object and is hard to use with a bass on. Rejected.
3. **A new object built around one idea** (chosen): black glass, one wheel, eight keys, a tap pad,
   and a screen where the bar is a string.

## What changed
- **Engine rebuilt** as a plain class (`src/engine/`). Fixes found on the way: triplet and
  sixteenth-triplet divisions played the wrong number of clicks; the tempo trainer changed tempo from
  the render loop, so steps landed late; the scheduler stalled in background tabs; the trainer
  overwrote the player's set tempo.
- **Modes removed.** Play/Train became features that can be combined: Climb (tempo steps), Ghost
  (silent bars), Count (count-in of one or two bars), Drone.
- **New for bassists:** per-beat accent and mute (tap a beat), swing, ghost bars, a drone over one
  octave from low E, kick and cowbell voices, more meters (6/4, 7/4), an on-device tap pad, a
  screen wake lock while running.
- **Subdivisions redefined** as clicks per beat (1–6). "Half" and "whole" settings are now done by
  muting beats.
- Tailwind removed: it was installed but never configured, and nothing used it.

## Verified
- `npm test`: music rules, settings and migration, the control table, the engine against a fake
  audio clock, and the device rendered in jsdom.
- In headless Chrome: start/stop, wheel drag, tap tempo, beat accents, every settings page, count-in,
  climb, ghost, both finishes, 1280 × 900 and 390 × 700.
- **Not verified:** how it sounds (checked by reading the synthesis code, not by ear), and real
  phones (iOS Safari in particular).

## Second round (same day): sound, pages, gap, pocket

Feedback: the sound was poor (Wood nearly inaudible), page animations were mediocre next to the
string, "Ghost" was really "mute half the bars", it was unclear whether the climb step could be
changed, and a tool for the pocket was wanted.

**Sound.** Cause: clicks peaked near -25 dBFS and Wood was narrow-band noise at 400 Hz. The voices
were redone as recipes rendered to buffers (`voices.js`, `dsp.js`), matched by K-weighted energy,
limited to -1 dBFS, with five articulations each. Measured after the change: a normal beat peaks
between 0.2 and 0.79 depending on the voice, against about 0.03 before. Ten voices: Click, Tone,
Wood, Clave, Rim, Cowbell, Hi-hat, Shaker, Kick, Kit. Output now passes a soft limiter; the drone is
a detuned pair of harmonic oscillators.

**Ghost.** Renamed: to a bassist a ghost note is a soft note, so beats gained a fourth level (ghost,
drawn as a small note in brackets) and silent bars became **Gap**: a cycle of 2-8 bars with any of
them silenced by tapping, plus a chance for single beats to drop at random.

**Climb step** was already adjustable (1-20) but only by pressing the key again, which nobody would
find. Approaches considered for multi-setting keys: (a) repeated presses [as built, rejected],
(b) one key per setting [too many keys], (c) settings named on the glass and chosen by touch, with
dark keys acting as on/off switches [chosen]. Swing got its own key so no light key has two settings.

**Pocket.** Approaches: tap-along meter [not playing the bass], shifting the click to train feel
[useful but not feedback], microphone note detection [chosen]. The detector listens below 350 Hz,
subtracts the current voice's measured leak into that band, and dates each note from the raw peaks.

**Pages.** Each setting has a scene driven by the audio clock (`components/scenes/`).

**Verified this round**
- 149 tests, including rendered-voice levels and balance, the engine against a fake audio clock,
  and the note detector on synthesised bass (accurate to under 3 ms once the previous note has been
  damped for 30 ms; leaks from eight voices rejected; tightly legato notes skipped, not mis-timed).
- Headless Chrome: every page idle and running, both finishes, phone size, and Pocket end to end
  with a fake microphone playing bass every 500 ms (reported 500 ms apart to about 1 ms).
- **Still not verified:** how any of it sounds to a person; Pocket with a real bass, room and
  microphone; calibration through real speakers; iOS Safari.

## Third round (2026-12-02, branch `feature/tuner-grooves-input`): input, tuner, drummer

Feedback: Pocket cannot work on an electric bass through a microphone; what is Drone for; add a very
good tuner (0.01 cent, strobe, mic and line in); add drum beats like the Boss DB-90; quality first.

**Pocket.** The criticism was right: it was built on the wrong input. It now listens to any audio
input, with line in (an interface) as the main case. Down a cable there is no click in the signal,
so a second detector listens to the bite of each pluck above 700 Hz; that times notes played over a
ringing one, which the body of the note hides. The microphone path is kept for uprights and amps.

**Drone.** Its tuning-by-ear job is done better by a tuner. What is left is a root note to play
against, which is real but small. It lost its key and became the tuner's Tone view, gaining an
adjustable A4.

**Tuner.** Approaches: autocorrelation alone (about a cent, not enough); zero-crossing timing
(fragile on a bass's waveform); a coarse stage plus phase drift against a reference [chosen: it is
what a strobe measures, and phase can be read far more finely than a peak can be placed].
Measured on synthesised strings: under 0.001 cent on a steady note, 0.001 cent through hiss 20 dB
under the note, within 0.01 cent after 0.2 s. Honest limits, stated in the README: a plucked string
moves by more than that as it settles, and the interface's clock (typically within 0.1 cent) bounds
absolute accuracy.

**Drummer.** The Kit voice (accents mapped to drums) is replaced by Groove: 29 written grooves
across all ten meters plus Follow, which keeps the old behaviour. Synthesised, not sampled; samples
would sound more like a drummer but need files to be fetched and licensed, which is a decision for Dani.

**From the Boss DB-90** (checked against retailer and Boss pages, not the manual): rhythm patterns
[Groove]; note mixing, the level of each note value [Divide › Mix, one level for all clicks between
beats]; reference tone [Tune › Tone, with A4]; Rhythm Coach via microphone or trigger [Pocket, Gap,
Climb already cover it]; instrument input [line in for tuner and Pocket]. Not taken: 50 memories
and loop play (the best candidate for next), spoken count, MIDI sync, monitoring the input through
the headphones (an interface does that with no delay; a browser cannot).

**Keys.** Still ten: Meter, Divide (Clicks · Swing · Mix), Voice, Groove, Level / Count, Climb, Gap,
Pocket, Tune. Swing went back under Divide, and is also offered under Groove, where it applies.

**Verified this round**
- 232 tests: tuner accuracy on six strings and at five offsets, through noise, with a missing
  fundamental, through a break in the signal; both note detectors; every groove and drum; the engine
  playing grooves; the new settings and keys.
- Headless Chrome with a fake input: the tuner read a tone 7.851 cents sharp as +7.85, followed A4,
  switched inputs, and read an in-tune A as 0.00 with needle and strobe lit; Pocket on the line path
  reported notes 500 ms apart to within ±3 ms.
- **Not verified:** any sound by ear, drums included; a real bass through a real interface; real
  microphones; calibration by loopback; iOS Safari.

## Fourth round (2026-12-02, same branch): setups, shift, clock, listen back

Chosen after a survey of Soundbrenner, Pro Metronome, Tempo Advance, Time Guru, Metronomics,
PolyNome, TonalEnergy, SBL Groove Trainer, BassEducation, the Korg KDM-3, the Tama RW200 and the
Boss DB-90 (store listings, vendor pages and reviews; none of them used). The rule for choosing:
nothing that needs a page of its own to be found.

**Built**
- **Setups.** Nearly every tool has saved configurations and Pulse had none. Approaches: a list page
  with names [a menu, on a device with none]; a sixth row of keys [costly, and still needs a way to
  store]; five preset buttons, press to recall and hold to store [chosen: one gesture everybody knows
  from a car radio, no page, and one printed line explains it]. They ship filled with five starting
  points. A setup holds the music and leaves the room alone (level, input, tuner, finish).
- **Shift.** Moves the click off the beat. Before, this took muting every beat and living with quiet
  in-between clicks. The beat stays where it was for the ball, the count-in, the drummer and Pocket.
- **Clock.** Time since start, on the glass, with no control.
- **Listen back** in Pocket. Approaches: record the output with MediaRecorder [records a mix, cannot
  redraw the screen]; re-run the transport from the settings [not the same run once climb, drop or a
  change mid-run is involved]; tape what the engine scheduled and replay the tape [chosen: the
  playback is the run itself, and the screen replays for free through the same two calls it already
  reads]. The player's audio is a ring in the audio thread, never written anywhere.

**Decided against:** polyrhythm, a level per note value, practice log and streaks, song sections,
Link and MIDI sync, spoken count, temperaments, exercise libraries. **Left for later:** sampled drums.

**Verified this round**
- 263 tests, including the shifted click, cutting and replaying takes, where a recording is laid
  against the click, and the setup buttons by pointer, by hold and by keyboard.
- Headless Chrome with a fake bass input: a setup recalled and stored; the click reported on the
  "and" with the clock running; Listen back replayed a take, the 16 notes landed again in order as
  it played, and it stopped by itself with Listen offered again.
- **Not verified:** anything by ear, including whether a played-back take sounds aligned; a real
  bass and interface; holding a setup button on a real phone; iOS Safari.
