## Design Context

This is the brief for the second Pulse, built on the `redesign/visual-language` branch in December 2026.
The first Pulse (a cream guitar pedal with a dot-matrix display) is on `main` and in
`docs/pulse-mk1-spec.html`.

### Users
Bass players practising at home, and visitors to danisosa.com seeing Pulse as a piece of work. Players
have a bass in their hands: they glance at the screen and reach for a control with one finger. Many
do not read notation, so nothing may depend on knowing what "1/8T" means.

### Personality
A small, quiet instrument that takes time seriously: the restraint of a Braun pocket radio, the
living screen of a Teenage Engineering synth, and one idea of its own. Three words: **calm, exact, alive**.

### The idea
**The bar is a bass string.** Each beat is a marker on the string. A ball bounces from marker to
marker in time with the click, and every click that sounds plucks the string where the ball lands.
Everything the player sets shows up on that one drawing:

| Setting | On the string |
| --- | --- |
| Meter | how many markers; they slide to their places when it changes |
| Accent / normal / ghost / silent | ringed dot / dot / small dot in brackets / × (both as bassists already read them) |
| Divide, swing | small ticks between markers, shifted by swing |
| Voice | how the string rings: a click is sharp, a kick is one slow swell |
| Level | how hard it is plucked |
| Gap (silent bars) | the string turns dotted, the ball goes hollow, and a strip under the beats shows the cycle of bars |
| Shift | the click's mark moves off the beat markers, and the pluck with it; the ball stays on the beat |
| Groove | the same ball and string, plucked by the drummer: hardest by the kick, barely by a cymbal |
| Tone | the whole string swings as one loop |

### Every page moves, and moves in time
Opening a key puts a small drawing beside its number. Each is driven by the audio clock, like the
string, and shows what the setting does instead of naming it:

- **Voice:** the instrument, played. The stick winds up before the beat and lands on it; it does not
  twitch when the sound fires. The metronome's pendulum reaches the end of its swing on each click.
- **Climb:** a staircase of tempos. The ball rolls along a tread as its bars go by, then hops up.
- **Level:** a meter whose needle is kicked by every click.
- **Divide, Swing:** one beat enlarged, a ball stepping through its clicks. Stopped, it previews silently.
- **Meter:** slurs over the groups the bar is felt in (2 + 2 + 3).
- **Gap:** the cycle of bars; tap one to silence it. Hollow dots are beats that may drop at random.
- **Groove:** a drum kit, each drum moving when the drummer hits it.
- **Tune:** a needle on a scale of cents, or a strobe whose bands stand still when the note is in
  tune. Both turn amber within a cent: amber is light, and in tune is the one moment a tuner lights up.
  Set to Tone, it shows the note on a four-string neck with that string ringing.
- **Pocket:** each note you play lands left (early) or right (late) of the click's line. Listening
  back, the whole screen happens again: the run is replayed, not summarised.

### The object
- **Body:** one matte slab, 400 × 740, light from above. Two finishes, silver and black. Labels are
  printed small, in capitals.
- **Glass:** black, the same on both finishes. Thin single-weight lines. The tempo is drawn in
  Pulse's own numerals (`StrokeNumber.jsx`), one line per digit.
- **One wheel:** it sets the tempo. Press a key and the wheel sets that key's value instead; the key
  stays down while it has the wheel, and lets go by itself after eight seconds.
- **Two rows of five keys.** Light keys choose what is played (meter, divide, voice, groove, level).
  Dark keys are practice aids with a lamp (count, climb, gap, pocket, tune): one press switches the
  feature on and shows its settings; pressed again while they show, it switches off.
- **Pocket and Tune are instruments to watch**, so their pages stay up until closed. On them the big
  number is what is heard; the setting under the wheel is written small beneath its name.
- **Several settings behind one key** are named on the glass (To · Step · Every) and chosen by
  touching the name. Nothing is reached by pressing a key a certain number of times.
- **Five setup buttons** under the glass, like the presets on a car radio: a press recalls, a hold
  stores. The only instruction on the whole body is printed beside them: "hold to store". They come
  filled, so a first press does something, and so a visitor can hear five sides of the device in
  five presses.
- **Tap pad:** big and dark, with dimples, so a thumb finds it without looking.

### Principles
1. **It is one object.** Nothing floats, scrolls or pops over. If a control would not exist on a
   real device, it does not exist here.
2. **Read it from across the room.** The tempo is 92 px tall. The beat is a moving ball, which can
   be followed out of the corner of the eye.
3. **Amber is light.** Amber appears only where something is on: the ball, the lamp under the start
   button, the pilot lamp, a key's lamp. It is never decoration.
4. **The screen tells the truth.** Every animation is driven by the audio clock and shows what is
   being heard. No decorative motion.
5. **Plain words, and the player's words.** "Divide · 3 per beat · Eighth triplets", not
   "subdivision". A ghost note means what it means to a bassist: a soft note. Silent bars are a gap.
6. **It has to sound like an instrument.** Every voice is designed, matched in loudness to the
   others, and loud. A metronome that cannot be heard over the bass has failed.

### Listening
An electric bass makes almost no sound in the room, so a microphone is the wrong way to hear one.
The input that matters is a cable from an audio interface. A microphone is kept for uprights and amps.
The same input serves the tuner and Pocket and is chosen in either. Nothing listened to is kept.

### Avoid
Glows and gradients that mean nothing. More than one accent colour on the body. Cards, modals,
toasts. Motion that is not tied to the click. Wood, leather, screws or any other costume. A second typeface on the glass.

### Type and colour
- Barlow (body print) and Barlow Condensed (glass), from Google Fonts.
- Glass ink `#f1eee4`, amber `#ffab2e`, climb blue `#86a8ff`. Body colours are in
  `src/styles/tokens.css`, one block per finish.
