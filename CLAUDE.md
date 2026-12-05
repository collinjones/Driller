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
  · `presets` · `tempoMap` · `exercises` · `grader` · `backing` (backing track as note events)
- **engine/**: `audio` (context, buses, synth voices, clock mapping) · `transport` (lookahead scheduler over a TempoMap)
  · `backingPlayer` (events -> sound) · `input` (MIDI + computer keys) · `session` (ties it all together) · `calibration`
- **ui/**: `app` (controller) · `chartView` · `keyboardView` · `messages` (GradeEvent -> text, pure) · `format` · `settings`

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
- Labels use ASCII internally (`b9`, `#11`, `bb7`); `ui/format.pretty()` adds ♭ ♯ 𝄫 for display.
