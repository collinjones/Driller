# Driller

**Drills on music theory.** A browser-based jazz practice trainer for pianists. You play exercises on a MIDI
keyboard over chord changes and a synthesized backing track, and Driller grades every note as you play:
the right note, the closest move at each chord change, and how early or late you were. In the comping
drills it grades your voicings instead: the right notes, the right shape, and how smoothly your hands
move from chord to chord.

## What it does

The app has four tabs.

### Lines: one note at a time

- **Targets**
  - Guide tones (3rds and 7ths) in half notes or quarter notes, moving to the nearest guide tone at each change
  - Chord tones (R, 3, 5, 7) in quarter notes
  - **Invented solo:** a bebop line written for the changes, to read and learn note for note. Each chord change
    lands on a chord tone, with approach cells (enclosures, chromatic) and flow figures (scale, bebop scale,
    arpeggios, 1-2-3-5, ♭9 on dominants, blues, pentatonic, 4ths) between them, plus rhythm devices (triplets,
    grace notes, space, syncopation) and octave leaps. A **Style** gives it a player's manner (Charlie Parker,
    Bud Powell, Wynton Kelly, John Coltrane, McCoy Tyner, Barry Harris), or set your own **Vocabulary mix**.
    **Same solo** repeats it every chorus so you can learn it; **New solo** writes another. The **AI** button
    builds a stitched solo from real bars of jazz solos instead (it needs the local model server running:
    `python -m src.server` in the JazzSoloGenerator project).
- **Runs:** the right hand through each chord's scale, in steps, 3rds, triads or 7ths, as 8ths or quarters,
  up or down. The run turns around at the top and bottom of your range, and optionally at each chord. You
  choose each chord's scale (the suggested mode is picked from its quality and where it resolves).

### Comping: voicings

One voicing per chord change, in any rhythm, anticipations allowed. Two sub-tabs:

- **Left hand:** guide-tone pairs, shells (2 and 3 notes), rootless A/B (plain and with altered dominants),
  4ths, So What, Herbie Hancock 4ths & sus, Chick Corea 2nds & 4ths, neo-soul 11ths & 13ths, drop 2,
  Basie stabs, bossa guitar voicings.
- **Two hands:** 5-note spreads, shell + 4ths, six-note Kenny Barron voicings, upper-structure triads,
  neo-soul two hands. Graded in your two-hand range (A2–C6 by default).

Drills are grouped as **Fundamentals**, **Beyond the basics** and **Mine** (see below). **Root OK** lets a
voicing give up one free colour tone for the root. Written colours are always played: B7♯9 keeps its ♯9.

The **rules chips** under the drill list show what the drill asks for (hands, notes, root, required tones,
colours, width, range). Click one for real examples on mini keyboards, on your chart's own chords, marked ✓ or ✗
as the grader would mark them.

**Practice chords** reharmonize the chart for comping: **13 → alt** splits each dominant into a natural half and
an altered half (you pick the colours, or let it choose by where the dominant resolves), and **Approach** puts an
approach chord on the last beat before each change. Added chords are drawn apart on the chart.

**Stop & go:** the band holds each chord until you play a valid voicing.

### Together: both hands

The right hand plays a run through each chord's scale while the left hand voices a left-hand comping drill.
Notes below the split are the left hand's. Both hands are graded in one session.

### Monitor: what chord is that?

No band, no Start. Play anything and the Monitor names it the jazz way (Cmaj9, G7♭9♭13, F6/9, C/E), with its
other readings, its notes over the root and a history. Set a **Key** and **Mode** to get Roman numerals
(secondary dominants as V7/x) and the key's scale dotted on the piano. **Rootless** reads rootless voicings by
the root they imply.

### On every tab

- **Auto-play:** the app plays the drill for you (voicings in a comping rhythm, the line, the run or the solo),
  so you can hear how it should go. Its notes are graded as they sound, so the hints and messages carry on.
  **Up an octave** plays it 12 higher. With **MIDI out** set, it plays your keyboard.
- **Comping rhythms** for Auto-play: Charleston, reverse Charleston, the push, 2 and 4, quarter notes, bossa,
  held, mixed, or a rhythm of your own on an eighth-note grid.
- **Shapes:** each chord's suggested voicing drawn on a small keyboard under its name on the chart, guide
  tones in gold, an upper structure's triad bracketed.
- **Step through the chords** with ← and →: each one is shown, sounded and lit on the keyboard.
- **Pause** stops the band; Resume counts you in again.
- **Quick setup** picks a drill, the changes and the options in three steps.

### Changes and backing

- ii–V–I major (2 or 4 bars) and minor, an I–vi–ii–V turnaround, jazz blues, Rhythm changes A section, in one
  key or through all 12. Autumn Leaves in its original key (G minor). Type or build your own, transpose any
  chart to another key, and save it as one of your progressions.
- Backing: bass (two-feel or walking), comping piano, drums, a one-bar count-in. Feels: **Swing** or
  **Brazilian**. **Tap** sets the tempo.
- **Live feedback:** each note is named by its function over the chord ("B, the maj7 of Cmaj7"). A wrong note
  shows what was expected; a right note that wasn't the closest move shows which one was. Each note gets an
  early/late reading in milliseconds.
- **Session summary:** accuracy, how often you took the nearest move, whether you rush or drag, and which chords
  gave you the most trouble. For comping, a bar per change shows how far your hand moved (blue up to the
  smoothest possible move, amber for anything extra); click a bar to see what you played next to the smoothest
  voicing, voice by voice.

## How voicings are graded

Strictly minimum movement doesn't always sound best, so a voicing has to be right before it's smooth:

1. **Right notes, right shape:** the chord's 3rd and 7th, the colours the drill allows, any written colour,
   and one of the drill's shapes.
2. **In range:** inside your range (left hand B♭2–C5 by default; pick a preset or set your own), no wider than
   your **Hand span** (a 9th by default), and not muddy at the bottom. Close intervals have low-interval limits:
   a 2nd at the bottom needs to start at E♭3 or higher, a minor 3rd at C3, a major 3rd at B♭2.
3. **Smooth:** the movement (semitones, voice by voice) is compared with the smoothest valid voicing from what
   you last played. Within the drill's leeway counts (2 semitones for most drills; guide-tone pairs are strict).
   A bigger move also counts when it sets up the next few changes better, for example resetting up an octave
   before the smooth path would hit the bottom of the range.

Keys you keep holding through a change count, so holding a common tone is rewarded. When no voicing keeping
every rule fits your range, the drill stretches the range by as little as works, and says so.

With **Show targets** on, the keyboard shows the suggested next voicing: **Smoothest** is exactly the one your
move is graded against; **Best voicing** may move a little more now so you don't run out of room later, and
weighs how it sounds (register, top-note line, colour).

### Your own voicings

**Mine** holds voicings you build in the **voicing builder** (+ next to the drill list, or the pencil to edit).
Set the rules as buttons: hands, 2 to 6 notes, where the root goes, which tones are a must, a maybe or never,
the bottom and top notes, the width (drag a band on the keyboard), the intervals allowed between neighbours,
which tones each hand plays, B forms, and how dominants are treated. Start from a template; a live preview plans
the chart's first changes. The builder never lets two rules contradict each other: it moves the others to make
room and tells you. Grading accepts any voicing that keeps your rules, not only the suggested ones.

## Requirements

- **Chrome or Edge.** Driller uses Web MIDI, which Safari doesn't support.
- **A MIDI keyboard** (USB or Bluetooth MIDI). Without one you can still try it with the computer keys:
  `A W S E D F T G Y H U J K` play a chromatic scale from C, and `Z` / `X` change octave.
- **Node.js 22 or newer** to run it locally.

## Getting started

```sh
npm install
npm run dev
```

This opens http://127.0.0.1:8765. Allow MIDI access when Chrome asks; your keyboard's name then shows in the
top bar.

**Calibrate first.** Open **Settings**, click **Calibrate** and play any key exactly on each of the 12 clicks.
This measures the delay in your keyboard, computer and audio, so you aren't marked late for it. Redo it only if
your setup changes.

Then pick a tab, choose a drill and a progression (or use **Quick setup**), and press **Start** (or Space). Each
tab remembers its own drill.

### Tips

- **Split at** (Lines): only notes from the split up are graded, so you can comp underneath with your left hand.
- **Range** (Comping): your comping range, a preset or your own. Voicings are suggested and graded inside it;
  keys outside it are dimmed on the on-screen keyboard. In Comping the backing track drops its own piano.
- **Show targets:** lights the next target or voicing on the on-screen keyboard. Turn it off once you don't need it.
- **Mix** (top bar): levels for bass, comping, drums and **My notes**, a built-in synth for your playing. Turn it
  up if your keyboard has no sound of its own.
- **Timing window:** how far from the beat a note can land and still count. Tighten it as you improve.
- Hover a row's picture or icon in the sidebar for what it does.

## Lessons and your practice routine

The **Lessons** button in the top bar opens two views:

- **Lessons:** a course from simple to harder in five levels: first steps (guide tones), chord tones and all 12
  keys, left-hand shells, rootless voicings, then hands together and whole tunes. **Practice** sets everything up
  for the lesson (tab, drill, changes, key, tempo); press Start. Play to the end and your score counts: reach the
  pass mark and the lesson is passed. You can also mark a lesson passed by hand.
- **Routine:** your week as a calendar: what to study each day, when, and for how long. Each day has a start time
  and blocks that run back to back. A block is **Next lesson** (the first one you haven't passed), **Review** (a
  passed one you haven't played for longest), **Free practice** with your own note, or a lesson you pick.
  **Edit routine** changes it; **Copy to…** copies a day onto others. ▶ on a block sets up its lesson and starts a
  countdown in a strip under the top bar; tick blocks off as you finish them. The time you spend playing is logged
  per day, with the week's total and your streak.

Progress, the routine and the log are kept in the browser, apart from the settings.

## Writing your own chart

Pick **Custom** or just edit the chart box:

```
| Dm7 G7 | Cmaj7 | % |
3/4 | Cm7 | F7 | Bbmaj7 |
```

- `|` separates bars. Chords in a bar share it evenly: one chord fills the bar, two get two beats each in 4/4,
  three get 2 + 1 + 1, four get a beat each.
- `/` (or `.`) holds the chord before it for a beat, so you can place chords on any beat: `| C / F G |` is
  2 + 1 + 1, `| C F G / |` is 1 + 1 + 2, `| Dm7 / / G7 |` is 3 + 1. A bar that starts with `/` carries on the
  chord from the bar before.
- `,` holds the chord before it for half a beat, which puts a chord on an "and": `3/4 | Cmaj7 , G7 |` plays
  Cmaj7 on 1 and G7 on the 2& (1.5 beats each), `| C / , D |` puts D on the 3&. A chord that starts on a half
  beat fills out its beat; the last chord takes whatever is left.
- `%` repeats the previous bar.
- `|: … :|` repeats a section: it plays twice, or `:| x3` three times, then the chart moves on. A `:|` with no
  `|:` goes back to the start (or to the bar after the last `:|`). Numbered endings: `[1` starts the first
  ending, played the first time through; `[2` after the `:|` is played the last time, and runs to `]` or `||`
  (else as long as the first ending): `|: C | A7 | [1 Dm7 | G7 :| [2 Dm7 G7 | C ] | F |`. The chart draws each
  bar once, with its repeat signs and endings, and counts the time through (`2/3`) while you play.
- A time signature such as `3/4` or `5/4` applies to its bar and the bars after it, so a tune can change meter
  as often as it likes (`| C | 3/4 F | % | 4/4 G |`). Meters are counted in quarter notes, from 1/4 to 12/4.
- Chord symbols: `maj7` `m7` `7` `m7b5` / `ø` `dim7` / `o7` `6` `m6` `mMaj7` `7sus4` `7b9` `7#9` `7alt` `13`, and more.

### Chart builder

The grid button next to the progression picker opens the **chart builder**: one box per beat, a meter per bar,
and a palette of roots and chord qualities. Click a beat and type a chord, or pick a root and then a quality. An
empty beat holds the chord before it. <kbd>Space</kbd> or <kbd>Enter</kbd> moves to the next beat, <kbd>/</kbd>
holds, <kbd>|</kbd> jumps to the next bar, <kbd>,</kbd> (or ½) splits a held beat so its "and" gets a cell of its
own. Each bar can be inserted, duplicated or deleted, and has a ‖: / :‖ toggle, a ×n count and an ending number.
**Use these changes** writes the chart text, so you can still edit it by hand.

### Looping a section

**Time › Loop** picks a run of bars to practise over and over. You can also shift-click a bar on the chart, then
shift-click another. Choruses counts the times round the loop (a new loop is set to ∞). **Whole chart** in the
chart's header goes back to the full chart. Each progression remembers its own loop.

## Development

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 8765; reloads as you edit |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | Strict TypeScript check |
| `npm run smoke` | End-to-end check in headless Chrome (needs `npm run dev` running); `SMOKE_ONLY=a,b` runs only those sections |
| `npm run build` | Production build to `dist/` |

The code is in three layers, each depending only on the ones below it:

```
src/ui/      the page: controller, views, dialogs, feedback wording, settings
src/engine/  Web Audio, Web MIDI in and out, the transport clock, practice sessions
src/core/    pure TypeScript: chords, charts, tempo maps, exercises, voicings, solos, graders, backing, lessons
```

All musical time is stored in beats, and a tempo map converts beats to seconds. That keeps the graders and
backing track independent of tempo, which syncing to recordings will rely on. See [CLAUDE.md](CLAUDE.md) for the
full conventions.

## Roadmap

- **Voicing under a melody:** the app gives a top note per chord and you voice underneath it
- **Practice history:** stored sessions, progress per chord and key, and a "flag that" button that saves the
  last few bars when the grading seems wrong
- **Chart import** from MusicXML (iReal Pro playlists already open: the book button in Changes), then lining a chart up with a specific recording to play along with it
- **Better sound:** sampled instruments
