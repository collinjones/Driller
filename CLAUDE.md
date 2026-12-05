# Toolshed

Tools for shedding.

Browser-based jazz practice trainer. The player (a pianist, on a MIDI keyboard) plays exercises over
chord changes with a synthesized backing track; every note is graded in real time.
Chrome or Edge only: the app needs Web MIDI.

## Commands
- `npm run dev`: Vite dev server on http://127.0.0.1:8765 (reloads as files change)
- `npm test`: Vitest unit tests (Node; core + pure engine/ui helpers)
- `npm run typecheck`: `tsc --noEmit`, strict
- `npm run smoke`: headless-Chrome end-to-end check; needs `npm run dev` running. `SMOKE_SHOTS=dir` saves screenshots.
- `npm run build`: typecheck + production build to `dist/`

Before calling a change done: `npm test && npm run typecheck`, plus `npm run smoke` if the engine or UI changed.

## Architecture: three layers, dependencies point down only
```
src/ui/      DOM, settings, views, wording.   imports engine + core
src/engine/  Web Audio, Web MIDI, transport.  imports core
src/core/    pure TypeScript, no browser APIs, fully unit-tested
```
- **core/**: `notes` (spelling) · `chords` (parse symbols, describe pitches) · `chart` (Chart model + text importer)
  · `presets` · `tapTempo` · `progressions` (the player's saved charts: pure list ops; stored by `ui/settings`) · `tempoMap` · `exercises` · `grader` (line drills) · `voicingShapes` (each style's vocabulary: rootless,
  shells, 4ths, So What, drop 2/3, upper structures; colours by resolution) · `voicings` (drills, taste costs, movement,
  look-ahead plans) · `voicingGrader` (comping: chord capture, one voicing per change; every bar
  is a change, a repeated chord may be held or re-voiced freely) · `backing` (backing track as note events)
- **engine/**: `audio` (context, buses, synth voices, clock mapping) · `transport` (lookahead scheduler over a TempoMap)
  · `backingPlayer` (events -> sound) · `input` (MIDI + computer keys) · `session` (ties it all together) · `calibration`
- **ui/**: `app` (controller) · `chartView` · `keyboardView` · `messages` (GradeEvent -> text, pure) · `sections` (one-line summaries of the folded sidebar sections, pure) · `format` · `settings`

## Rules
- **Time is musical.** Store and compute in beats (beat 0 = first beat of the chart, count-in negative).
  Only a `TempoMap` converts to seconds. Never assume a fixed seconds-per-beat outside `ConstantTempoMap`;
  `AnchoredTempoMap` (piecewise, e.g. a chart aligned to a recording) must keep working.
- **One clock.** Grading compares times on the audio clock *as heard*: `AudioEngine.perfToHeard()` maps
  MIDI event timestamps onto it; the player's calibration offset is subtracted in `PracticeSession`.
- **Bars have their own length** (`Bar.beats`). Don't hard-code 4/4: use `chart.barAt()`.
- **Formats are importers.** New chart sources (MusicXML, iReal) produce a `Chart` via `buildChart()`.
- **Backing is data.** `core/backing` returns events; only `engine/backingPlayer` makes sound.
- New logic goes in `core/` with tests whenever it doesn't need the browser.
- `window.__toolshed` in `main.ts` is the smoke-test hook. Keep it working.

## Music conventions
- Spell notes from the chord root (Db7 has a 7th of Cb, not B). Use `spell()` / `describe()` / `spellIn()`.
- Guide tones = 3rd and 7th (6th on 6 chords, 4th on sus chords). "Nearest" = smallest semitone move from
  the previous target note; a common tone (0) counts as nearest; ties accept either note.
- Voicing movement = semitones moved, voices matched bottom to top. Never grade "strict minimum" alone: a
  voicing must first be valid and in range (low-interval limits), then within the drill's leeway of the
  smoothest move *or* of the best look-ahead plan. Keys held through a change are part of the voicing.
- Suggestions weigh *sound* as well as movement: each drill's `Taste` (register centre, top-note leap, roughness,
  colour fit) adds semitone-equivalent costs. Grading still accepts anything within leeway of the smoothest move,
  so taste only widens what counts. Plain dominants (nothing written) may be altered; `colourFit` prefers
  ♭9/♭13 into a minor chord. Stacked shapes on a dominant must hold the tritone.
- Comping has two sub-tabs, Left hand and Two hands (`settings.compHands`), each with its own drills and remembered
  drill. Drills with `reach: 'wide'` live under Two hands and are graded in `WIDE_RANGE`, not the left-hand range.
- Rule of the player's hand: the left-hand `Range` carries `reach` (the Hand span setting, default a 9th). No
  left-hand voicing wider than it is suggested, shown in a recipe, or accepted (`tooWide` grades as out of range).
- Labels use ASCII internally (`b9`, `#11`, `bb7`); `ui/format.pretty()` adds ♭ ♯ 𝄫 for display.
