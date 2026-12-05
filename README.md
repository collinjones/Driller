# Toolshed

**Tools for shedding.** A browser-based jazz practice trainer. You play exercises on a MIDI keyboard over
chord changes and a backing track, and Toolshed grades every note as you play: whether it's the right
note, whether you took the closest move at each chord change, and how early or late you were.

## What it does

- **Drills**
  - Guide tones (3rds and 7ths) in half notes, moving to the nearest guide tone at each chord change
  - Guide tones in quarter notes
  - Chord tones only (R, 3, 5, 7) in quarter notes
- **Changes:** ii–V–I major and minor, an I–vi–ii–V turnaround, jazz blues and Rhythm changes A section,
  in one key or through all 12 keys in fourths. Autumn Leaves is included in its original key (G minor).
  You can also type your own chart.
- **Backing track:** bass (two-feel or walking), comping, a swing ride pattern, and a one-bar count-in.
- **Live feedback:** each note is named by its function over the chord ("B, the maj7 of Cmaj7").
  A wrong note shows what was expected. A correct note that wasn't the closest move shows which note was.
  Each note also gets an early/late reading in milliseconds.
- **Session summary:** accuracy, how often you took the nearest move at chord changes, whether you rush or
  drag, and which chords gave you the most trouble.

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

**Calibrate first.** Click **Calibrate** and play any key exactly on each of the 12 clicks. This measures the
delay in your keyboard, computer and audio, so you aren't marked late for it. You only need to redo it if
your setup changes.

Then pick a drill and a progression and press **Start** (or Space).

### Tips

- **Ignore notes below (LH):** comp with your left hand while only your right-hand line is graded.
- **Show targets:** highlights the guide tones on the on-screen keyboard and marks the nearest one more
  strongly. Turn it off once you don't need it.
- **My notes:** a built-in synth for your playing. Turn it up if your keyboard has no sound of its own.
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

- **Phrase-based grading,** needed for approach tones and enclosures, plus a swung eighth-note grid
- **Practice history:** stored sessions, progress per chord and key, and a "flag that" button that saves
  the last few bars when the grading seems wrong
- **Chart import** from MusicXML, then lining a chart up with a specific recording to play along with it
- **Better sound:** sampled instruments, or MIDI out to a DAW
