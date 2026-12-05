# Toolshed

**Tools for shedding.** A browser-based jazz practice trainer. You play exercises on a MIDI keyboard over
chord changes and a backing track, and Toolshed grades every note as you play: whether it's the right
note, whether you took the closest move at each chord change, and how early or late you were. In the
comping drills it grades your left-hand voicings instead: the right notes, and how smoothly your hand
moves from chord to chord.

## What it does

- **Line drills** (one note at a time)
  - Guide tones (3rds and 7ths) in half notes, moving to the nearest guide tone at each chord change
  - Guide tones in quarter notes
  - Chord tones only (R, 3, 5, 7) in quarter notes
- **Left-hand comping drills** (voicings, in any rhythm: one voicing per chord change, anticipations allowed)
  - Guide-tone pairs: the 3rd and 7th, no root
  - Rootless A/B voicings, 4 notes: A = 3 · 5/13 · 7 · 9, B = 7 · 9 · 3 · 5/13
- **Changes:** ii–V–I major and minor, an I–vi–ii–V turnaround, jazz blues and Rhythm changes A section,
  in one key or through all 12 keys in fourths. Autumn Leaves is included in its original key (G minor).
  You can also type your own chart.
- **Backing track:** bass (two-feel or walking), comping, a swing ride pattern, and a one-bar count-in.
- **Live feedback:** each note is named by its function over the chord ("B, the maj7 of Cmaj7").
  A wrong note shows what was expected. A correct note that wasn't the closest move shows which note was.
  Each note also gets an early/late reading in milliseconds.
- **Session summary:** accuracy, how often you took the nearest move at chord changes, whether you rush or
  drag, and which chords gave you the most trouble.

### How voicings are graded

Strictly minimum movement doesn't always sound best, so a voicing has to be right before it's smooth:

1. **Right notes, right shape:** the chord's 3rd and 7th, the allowed colour tones, and (for A/B) one of the
   two shapes in close position.
2. **In range:** inside your chosen left-hand range (B♭2–C5 by default), and not muddy at the bottom. Close intervals have low-interval limits:
   a 2nd at the bottom needs to start at E♭3 or higher, a minor 3rd at C3, a major 3rd at B♭2.
3. **Smooth:** the movement (semitones, voice by voice) is compared with the smoothest valid voicing from
   what you last played. Within 2 semitones counts (guide-tone pairs are strict). A bigger move also counts
   when it sets up the next few changes better, for example resetting up an octave before the smooth path
   would hit the bottom of the range.

The session summary for comping drills is a graphic report: a bar per chord change showing how far your hand
moved (blue up to the smoothest possible move, amber for anything extra). Click a bar to see that change on two
small keyboards, what you played next to the smoothest voicing, with each voice's move (for example "A3→G3 −2"
or "B3 held").

Keys you keep holding through a change count, so holding a common tone is rewarded. Every voicing also shows
the top note's movement, the line a listener hears on top. With **Show targets** on, the keyboard shows the
suggested next voicing. **Suggest** picks which: **Smoothest move** shows exactly the voicing your move is
graded against, and **Plan a few chords ahead** may move a little more now so you don't run out of room later
(graded as planning ahead, not as a less smooth move).

## Requirements

- **Chrome or Edge.** Toolshed uses Web MIDI, which Safari doesn't support.
- **A MIDI keyboard** (USB or Bluetooth MIDI). Without one you can still try it with the computer keys:
  `A W S E D F T G Y H U J K` play a chromatic scale from C, and `Z` / `X` change octave.
- **Node.js 22 or newer** to run it locally.

## Getting started

```sh
npm install
npm run dev
```

This opens http://127.0.0.1:8765. Allow MIDI access when Chrome asks; your keyboard's name then shows in
the top bar.

**Calibrate first.** Open **⚙ Settings**, click **Calibrate** and play any key exactly on each of the 12 clicks. This measures the
delay in your keyboard, computer and audio, so you aren't marked late for it. You only need to redo it if
your setup changes.

Then pick a tab, **Lines** (one note at a time) or **Comping** (voicings), choose a drill and a progression,
and press **Start** (or Space). Each tab remembers its own drill and split point.

### Tips

- **Grade notes from** (Lines): only notes from this split point up are graded, so you can comp with your
  left hand underneath.
- **Range** (Comping): your left-hand comping range. Pick a common one (B♭2–C5, C3–C5, C3–G4, D3–A4) or
  set your own (at least 14 semitones wide). Voicings are suggested and graded inside it; notes above it are
  your right hand and aren't graded. Keys outside it are dimmed on the on-screen keyboard. In Comping the
  backing track drops its own piano.
- **Show targets:** highlights the guide tones on the on-screen keyboard and marks the nearest one more
  strongly. Turn it off once you don't need it.
- **Mix** (top bar): levels for bass, comping, drums and **My notes**, a built-in synth for your playing. Turn it up if your keyboard has no sound of its own.
- **Timing window:** how far from the beat a note can land and still count. Tighten it as you improve.

## Writing your own chart

Pick **Custom** or just edit the chart box:

```
| Dm7 G7 | Cmaj7 | % |
3/4 | Cm7 | F7 | Bbmaj7 |
```

- `|` separates bars. Chords in a bar share it evenly: one chord fills the bar, two get two beats each in 4/4.
- `%` repeats the previous bar.
- A time signature such as `3/4` applies to the bars after it.
- Chord symbols: `maj7` `m7` `7` `m7b5` / `ø` `dim7` / `o7` `6` `m6` `mMaj7` `7sus4` `7b9` `7#9` `7alt` `13`, and more.

## Development

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 8765; reloads as you edit |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run smoke` | End-to-end check in headless Chrome (needs `npm run dev` running) |
| `npm run build` | Production build to `dist/` |

The code is in three layers, each depending only on the ones below it:

```
src/ui/      the page: controller, views, feedback wording, settings
src/engine/  Web Audio, Web MIDI, the transport clock, practice sessions
src/core/    pure TypeScript: chords, charts, tempo maps, exercises, grading, backing patterns
```

All musical time is stored in beats, and a tempo map converts beats to seconds. That keeps the grader and
backing track independent of tempo, which syncing to recordings will rely on. See [CLAUDE.md](CLAUDE.md)
for the full conventions.

## Roadmap

- **More comping drills:** 3-note rootless voicings, shells (root plus 3rd or 7th), free voicing (any
  voicing with the 3rd and 7th, graded on smoothness), then root + right-hand voicings and two-handed comping
- **Voicing under a melody:** the app gives a top note per chord and you voice underneath it

- **Phrase-based grading,** needed for approach tones and enclosures, plus a swung eighth-note grid
- **Practice history:** stored sessions, progress per chord and key, and a "flag that" button that saves
  the last few bars when the grading seems wrong
- **Chart import** from MusicXML, then lining a chart up with a specific recording to play along with it
- **Better sound:** sampled instruments, or MIDI out to a DAW
