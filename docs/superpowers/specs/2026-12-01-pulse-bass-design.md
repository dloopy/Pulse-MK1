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
