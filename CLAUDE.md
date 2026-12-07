# Toolshed

Tools for shedding.

Browser-based jazz practice trainer. The player (a pianist, on a MIDI keyboard) plays exercises over
chord changes with a synthesized backing track; every note is graded in real time.
Chrome or Edge only: the app needs Web MIDI.

## Commands
- `npm run dev`: Vite dev server on http://127.0.0.1:8765 (reloads as files change)
- `npm test`: Vitest unit tests (Node; core + pure engine/ui helpers)
- `npm run typecheck`: `tsc --noEmit`, strict
- `npm run smoke`: headless-Chrome end-to-end check (muted); needs `npm run dev` running. Prints failures and a
  one-line total. `SMOKE_ONLY=wizard,ui` runs only those sections (lines, ui, header, range, sections, sidefold, repeats, layout, feel, tap,
  progressions, keys, comping, report, stopgo, pause, hover, touch, autoplay, octave, rhythms, midiout, bridge, tips, practice, tension, together, lineruns, autolines, solo, startat, stepper, charts, halfbeat, form, levels, rules, graded, strictness, rootok, voicings, shapes, forms, why, upper, monitor, monscale, wizard, lessons); `SMOKE_VERBOSE=1` prints every check; `SMOKE_SHOTS=dir` saves screenshots. `SMOKE_PORT=9447` uses another Chrome debug port, so two runs at once don't drive each other's page.
- `npm run smoke:webkit`: the same smoke sections in WebKit (Safari's engine, as on the iPad) through Playwright
  (`npx playwright install webkit` once). Run it too when a change could behave differently in Safari (audio, CSS, dialogs, events).
- `npm run build`: typecheck + production build to `dist/`
- `npm run test:swift`: the iPad app's pure Swift (`ios/App/App/MidiCodec.swift`), compiled and tested on the Mac (`ios/tests/`)
- iPad app (Capacitor, `ios/`): `npm run dev:lan` (dev server on the network), then `npm run ios:dev` (the app loads it, so edits
  reload on the iPad; Xcode opens: pick the iPad, Run). `npm run ios:build` bundles `dist/` for a standalone build. Signed with the
  player's free Apple ID, an install lasts 7 days. Build check without a device:
  `xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build`

## Testing: targeted while working, full once at the end
- While iterating, run only what the change touches: `npx vitest run <file>` and `SMOKE_ONLY=<section>`.
- Before calling a change done, once: `npm test && npm run typecheck`, plus the full `npm run smoke` if the engine
  or UI changed. Don't re-run a suite that just passed to re-read its output.
- Screenshots only when a layout or visual changed, and look only at the ones that matter.
- A new UI feature gets its own smoke section, self-contained (each section starts from `__smokeBase()`: ii–V–I in C,
  120 bpm, swing, Lines), so it can run alone.

## Architecture: three layers, dependencies point down only
```
src/ui/        DOM, settings, views, wording.   imports engine + core
src/engine/    Web Audio, Web MIDI, transport.  imports core
src/core/      pure TypeScript, no browser APIs, fully unit-tested
src/platform/  beside the layers, run first by main.ts: fills in what a platform lacks, so the app never branches on it
```
- **One codebase, web and iPad.** The iPad app (Capacitor, `ios/`) has no Web MIDI, so its native side owns CoreMIDI
  (`MidiBridgePlugin.swift`: sources and destinations as ports, MIDI 1.0 event lists, host-time stamps, scheduled sends, Network MIDI
  on; registered in `CapacitorView.swift`; the audio session plays through the silent switch) and `platform/` puts a Web MIDI shim
  on `navigator.requestMIDIAccess` (`bootPlatform`, the `ios-app` class on <html>); `engine/input` and `midiOut` stay as they are.
  `capacitorBridge` (the plugin as transport: JSON strings both ways; posts wait until the listener is registered).
  `midiBridge` (the messages: ports, midi with native-clock times, send, clear, ping/pong) · `webMidiShim` (Web MIDI as Chrome
  behaves: one message per event, a parser per input that keeps running status across packets, `ClockSync` lines the native clock
  up with performance.now() by the shortest-round-trip ping, an event is never stamped later than now) · `fakeNative` (the native
  side in JS, its clock skewed: tests, `?midibridge=fake`, the smoke's `__toolshed.fakeMidiBridge()`) · `webMidi.contract`
  (what the app needs from Web MIDI, run against every provider; a new native side gets a harness, not new tests).
- **core/**: `notes` (spelling) · `chords` (parse symbols, describe pitches) · `chart` (Chart model + text importer: `/` beat holds, `,` half-beat holds (chords on an "and"; `segAt` is exact, not per whole beat),
  x/4 meters 1–12, `%`; repeats `|: :| x3` and endings `[1 [2 ]` expand into the bars as played, `chart.form` maps them back to the page (`pageBars`, `pageBeat`) for the chart view, builder and scale picks, and a drawn beat to the time through in view (`passBeat`: a repeat's shapes, hover and A/B picks read as the pass being played or stepped); `sliceChart` cuts out a section to loop) · `chartGrid` (the chart builder's model: a cell per beat, "" holds, a split beat's `ands` for chords on an "and" (after a held beat only); round-trips chart text)
  · `presets` · `keys` (a chart's written key, guessed from its last chord; transposing by scale degree; play key) · `formPicks` (the player's A/B pick per bar of a progression (a chord repeated over bars is picked bar by bar; a held voicing carries into a repeat only if it's in that bar's picked form, `holdsOver`), by whole-chart segment index with its symbol; `applyFormPicks` marks `Chord.form` on the chart as played (loop, 13 → alt halves; approach chords none); candidates keep only the picked form where the drill has it (`formAvailable`), `checkVoicing` sets `wrongForm`; stored in `settings.formPicks`, picked from the A/B badge on the chart's shapes) · `tapTempo` · `stepper` (the chord stepper: one stop per new chord, wrapping; a line drill's target note per stop) · `progressions` (the player's saved charts: pure list ops; stored by `ui/settings`) · `tempoMap` · `exercises` · `grader` (line drills) · `voicingShapes` (each style's vocabulary: rootless,
  shells, 4ths, So What, drop 2/3, upper structures, 5- and 6-note spreads, shell + 4ths (3·7 below, a 4ths triad close above); colours by resolution) · `voicings` (drills, taste costs, movement,
  look-ahead plans, the exception ladder; `explainVoicing`: every voicing keeping the rules, costed part by part (`soundParts`, which `soundCost` sums) and ranked exactly as the suggestion ranks them (start, smoothest, plan); the player's own drills, registered at runtime by `setCustomDrills`, level `mine`) · `customVoicings` (the player's own voicings: a `VoicingSpec` of rules (hands, 2–6 notes, root none/optional/inside/bottom/top, each tone must/may/never, bottom and top note roles, min–max width, allowed neighbour intervals, the left hand's notes and the gap between hands, which tones each hand plays (`lh`/`rh`: the left hand's always under the right hand's; L 3 7 = guide tones in the left hand, either order), forms (`forms`: A only (default for a blank voicing), B only, A & B (templates); A = the 3rd under the 7th, B = the 7th under the 3rd (`formOf`); `turnForm` moves the notes from the lower guide tone up to the other one an octave up, in the hand holding both; one form turns every voicing into it, A & B adds each one's other form; a turned voicing counts even where it breaks a spacing rule, but only if it's exactly the turn of one that keeps them), no half step on top, no minor 9ths, dominants natural/free/alter V→I, leeway) made a `VoicingDrill` by `specDrill`; ids `my:<id>`; `setsAt` (the notes) and `spacingFault` (the stacking) decide everything; suggestions come from a capped, varied vocabulary, while `drill.match` accepts any voicing that keeps the rules and `drill.whyNot` names the rule a right-notes voicing breaks) · `voicingRules` (a drill's rules, read off the data the grader enforces: hands,
  note counts, root, tones it must hold, colours, dominants, shapes, width, register, mud, moves; the chart's chords that need an exception; `ruleExamples`: each rule as real voicings on the chart's chords, ✓ or ✗ as the grader sees them; an upper structure's triad is named and bracketed: `upperTriad` in voicingShapes turns "II triad" on G7 into A; the live verdict names it too) · `voicingGrader` (comping: chord capture, one voicing per change; every bar
  is a change, a repeated chord may be held or re-voiced freely) · `autoComp` (`explainSuggestion`: `explainVoicing` in the same context `suggestedVoicings` uses; Auto-play: the suggested voicings chained
  change by change, as the hints would show them, struck in a `compRhythms` rhythm: Charleston, reverse, push…, or one of the player's `customRhythms`: an eighth-note grid, stored by `ui/settings`) · `autoLine` (Auto-play for single-note lines: Lines' guide-tone/chord-tone line, as the targets point; Hands
  together's run, exactly as `runGrader` expects it from the suggested start; an invented solo as written, swung, with bebop articulation: accents, ghost notes, phrase dynamics, laid back) · `reharm` (Comping's practice chords, a chart transform: 13 → alt splits each resolving plain dominant (options: the altered half's colours (or Auto, by where it resolves), whether it overrides written colours, where it starts, resolving or every dominant; `tensionReport` says what happened to each dominant and why, listed in the 13 → alt card), approach chords take the last beat before each change; added segments carry `added` and the chart draws them apart) · `backing` (backing track as note events; feels: swing, Brazilian)
  · `scales` (chord scales/modes: which fit a chord, the one suggested from its quality, where it resolves and the
  local key; the player's picks per chart position, kept with the chord's quality) · `runs` (right-hand run patterns:
  scale, 3rds, triads, 7ths, as groups on scale steps; the line generator) · `runGrader` (Hands together's right hand:
  one expected note per eighth/quarter slot, anchored on the first scale tone played) · `licks` (the invented solo's vocabulary, all
  relative to the chord, its scale and the target: approach cells into a target (enclosures, chromatic) and flow figures between
  targets (scale, bebop scale, arpeggio, 1-2-3-5, dominant ♭9, blues, pentatonic, stacked 4ths), octave leaps (displacement), and rhythm devices (triplets, grace notes,
  space, syncopation); the player's `Mix` gives each a strength 0-1, 0 = off) · `solo` (Lines' invented solo: target first, a chord tone on the beat at every
  chord change and bar line, then an approach cell and a flow figure before each, chosen by cost; phrases with pickups, held
  ends and rests; then each phrase reshaped by the rhythm devices (triplet turns, grace notes, quarter notes, anticipated
  ends, breaths, syncopated bar cells) and octave displacement (a chord tone or 9th in a stepwise flow leaps an octave, the line
  steps on; its own dice, so switching it on leaves the rest of the solo as it was), never breaking an approach cell; strength weights figure choice and how often each
  rhythm device fires; seeded, made chorus by chorus) · `soloStyles` (players' manners: Parker, Powell, Kelly, Coltrane,
  McCoy Tyner, Barry Harris: a full mix, phrase lengths, "bop" endings; idioms, not transcriptions)
  · `lessons` (the course: lessons simple → harder in 5 levels, each a ready setup with a goal and a pass mark; progress, next and review picks) · `routine` (the weekly practice routine: days Monday first, a start time, blocks back to back (next lesson, review, free, or a set lesson); the practice log of minutes and ticked blocks per date)
  · `keyScales` (the Monitor's key scales, picked family then scale: the four 7-note parent families (major, melodic minor, harmonic minor, harmonic major), each mode the parent rotated, with its 7th chord; then sets: pentatonic, blues & gospel, bebop, symmetric (5–9 notes); each scale is degree labels against the major scale (`b3`, `#4`, `bb7`) giving semitones and the letter degree it's spelled on; the old Monitor ids (`major`, `minor`, `dorian`, `harmonic`, `melodic`…) are kept) · `chordId` (the Monitor's chord naming: every reading of the notes held, each pitch class and, under a rootless voicing, an unplayed root tried as root; named the jazz way (Cmaj9, G7b9b13, F6/9, C/E), scored (root in the bass, plain tensions, a real 3rd), likeliest first; a key and mode (`KeyCtx`) spell it, favour readings in the key and give Roman numerals, secondary dominants as V7/x; `rootless`: a voicing with a 3rd and a 7th (or 6th), and a colour if only three notes, is named for the root it implies first, never a triad or sus triad; `root`: a given root (the Monitor's key, when Rootless is on) is read first whatever the notes, two are enough, no slash bass)
  · `soloGrader` (the solo played back note for note: right, other octave, wrong; misses; notes in its rests; grace notes
  welcome, not graded; `swingFor(bpm)`: lines swing straighter as the tempo rises)
- **engine/**: `audio` (context, buses, synth voices, clock mapping) · `transport` (lookahead scheduler over a TempoMap)
  · `backingPlayer` (events -> sound) · `input` (MIDI + computer keys) · `midiOut` (the player's notes and Auto-play to a keyboard, timestamped as heard) · `session` (ties it all together) · `calibration`
- **ui/**: `app` (controller) · `chartView` · `shapes` (each chord's suggested voicing on a small keyboard under its name on the chart (a change you played shows your voicing, and later ones lead on from it, as the hints do), one span for the whole chart (every voicing's notes, in whole black-key groups C–E, F–B), so the keyboards line up, guide tones gold, an upper structure's triad bracketed (`voicingTriad`; also in the hover card, the Chord card and Feedback); the Shapes switch, `settings.chartShapes`) · `voicer` (the voicing builder dialog: a `VoicingSpec`'s rules as buttons; its preview colours the left hand's keys and, with A & B, a hovered chord name shows (and plays) the other form (width as a band dragged on a keyboard from the bottom note, `widthPicker`, plus one-click sizes; Avoid as toggles), templates, a live preview planning the chart's first changes; opened from the drill row's + / pencil, or the Mine level when it's empty; stored by `ui/settings` under `toolshed-voicings`, registered before the settings load) · `why` (Why this voicing: the Why tab of the chord's card shows the suggestion, the smoothest move and the runners-up, each with a stacked bar of its costs and where it loses to the suggestion, pure). The chord's card (hover a chord; `app.showChangeTip`) has Voicing and Why tabs (the tab is kept from chord to chord; a switch keeps the card's top-left corner and grows it down and right, sliding it up only as far as it must to fit the screen) and ×; the mouse can cross from the chord into it (`chartView.toCard`); a long press pins it till a tap outside it or × (a scroll leaves it up: it's fixed to the screen and scrolls inside itself), and neither starts the band · `chartBuilder` (the chart builder dialog: edits a `chartGrid`, hands back chart text) · `keyboardView` (handles to drag a range: the run's hands, Comping's range, Lines' graded-from split, shown only while the Range control over the chart is on) · `messages` (GradeEvent -> text, pure) · `runMessages` (the run's words and both hands' stats, pure) · `soloMessages` (the solo's words: each note named for what it does, pure) · `sections` (the header's song and key (`songInfo`) and the folded cards' on/off lights (`sectionFlags`: Auto-play, approach, 13 → alt); folded cards carry no words, pure) · `rules` (a voicing drill's rules as a row of chips under the drill list, and the rules dialog they open: each rule shown as examples on mini keyboards, a line of words at most, pure) · `graded` (What's graded: every rule a voicing is held to right now, from the same `drillRules` the chips use, each with its source (the drill, your settings, this chart, always) and tier (fixed: range, hand span, mud; style: notes, held tones, width; preference: shapes, root, colours, dominants, moves, A/B picks, 13 → alt, approach chords); each rule has a one- or two-word label (Range, Root, Must have) before its value, and an icon in its tier's colour (fixed grey with a lock, style blue with a gem, preference purple with a dial), so it reads at a glance; a strip over the chart shows each as its icon and a word or two (the words in the hover) and opens the dialog, whose switches drive the sidebar's own controls, pure) · `format` · `settings` · `lessons` (the Lessons dialog: the routine as a week calendar with an editor, and the course; a lesson sets the sidebar up through its own controls, like the wizard, and starts a timer strip under the header; the app logs session time and scores the active lesson by the summary's headline figure, when played to the end) · `monitor` (the Monitor tab, `settings.mode = 'monitor'`: no band, no Start; names the chord held via `chordId`, its other readings, its notes over the root, a history; Key, Scale, Hold, Rootless (`monKey`, `monMode` (a `keyScales` id), `monHold`, `monRootless`); the scale picker: eight family chips (each a 12-slot picture of its notes), the browsed family's scales as rows with degree strips (♭ shaded, ♯ outlined, 𝄫 solid, as on the player's mode chart), a footer spelling the key's scale and naming a mode's parent; the key's scale dotted on the piano) · `wizard` (Quick setup dialog: its controls mirror the sidebar's and fire their events) · `wizardArt` (its pictures, pure SVG; the sidebar draws them small beside its rows) · `icons` (line icons, filled into `[data-icon]`) · `tips` (hover help: `data-tip` text, `data-tip-from` a hidden `.tip-src` element's text, or `data-tip-body` inline; the card goes inside an open modal dialog, whose top layer would hide it). The sidebar favours pictures and icons over words: explanations are hover tips on a row's picture or icon, not paragraphs. The sidebar folds to an icon strip while playing or when the player compacts it (`settings.sideFolded`: the `#sideFold` button in its head, or `[`; `body.side-folded`); folded, it opens over the page while peeked (`aside.peek`: the mouse over it; on touch, a tap on the strip, swallowed, and a tap elsewhere closes it), never by `:hover`, which sticks on a touch screen

## Rules
- **Time is musical.** Store and compute in beats (beat 0 = first beat of the chart, count-in negative).
  Only a `TempoMap` converts to seconds. Never assume a fixed seconds-per-beat outside `ConstantTempoMap`;
  `AnchoredTempoMap` (piecewise, e.g. a chart aligned to a recording) must keep working.
  `StopGoTempoMap` (Comping's Stop & go) holds on a beat while time passes; `PracticeSession` releases it on a valid voicing.
  Every session's map is a `PausableTempoMap` over the chosen one: Pause holds on the next whole beat, Resume counts in
  a bar and shifts later beats; the inner map's clock (`toInner()`) stands still through a pause.
- **One clock.** Grading compares times on the audio clock *as heard*: `AudioEngine.perfToHeard()` maps
  MIDI event timestamps onto it; the player's calibration offset is subtracted in `PracticeSession`.
- **Bars have their own length** (`Bar.beats`). Don't hard-code 4/4: use `chart.barAt()`. Chords may last a single beat.
- **The chord text is the source of truth.** The builder writes text; a loop (`settings.loop`, bars of the chart as played,
  per progression) slices the parsed chart, so sessions and graders only ever see a plain `Chart`. Scale picks stay keyed
  by position in the whole chart: `app.scaleChoices` offsets them for a loop.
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
- A written colour is played: shape drills keep only the shapes holding the most of a symbol's written colours (`writtenColours`: b9 9 #9 11 #11 b13 13), so B7#9 always carries the #9 and Am9 its 9. A written 9 or 11 counts only off dominants (`flags.n9`/`n11`): G9 stays a plain dominant. A written 11, #11 (maj7) or 13 (minor) takes the 5th's slot in `rootlessColors` and drop 2's section sets (Am11 rootless: C D G B).
- Suggestions weigh *sound* as well as movement: each drill's `Taste` (register centre, top-note leap, roughness,
  colour fit) adds semitone-equivalent costs. Grading still accepts anything within leeway of the smoothest move,
  so taste only widens what counts. Plain dominants (nothing written) may be altered; `colourFit` prefers
  ♭9/♭13 into a minor chord. Stacked shapes on a dominant must hold the tritone.
- Hands together (`settings.mode = 'together'`, the Together tab): the right hand runs (`runGrader`) and the left hand
  voices a left-hand Comping drill (`voicingGrader`), in one session (`Grading.mode = 'together'`). Notes below
  `runSplit` are the left hand's. A run turns around where its next group would leave `runSplit`–`runTop`, and (Turn:
  Each chord) at every new chord, in the new chord's scale, unless it already turned at an edge during that chord (no
  bounce). A new chord always starts a new group one scale step on from the last note. A slip within the scale is
  "off" and the run carries on from it.
- Invented solo (Lines, `solo-bebop`, `Grading.mode = 'solo'`): every note is fixed, so it is graded note for note, not
  by target pitch classes. Approach notes are spelled from their target (D♯ into E, E♭ into D). Same seed, chart and
  devices: the same solo (`soloEach: 'same'` repeats it every chorus, to learn it).
- Auto-play works on every tab, with its own switch per tab (`autoPlay` Comping, `autoLines`, `autoTogether`;
  `settings.autoOn()`). The session runs one lane per hand (left: `autoComp` voicings; right: an `autoLine`), sounds
  each strike and feeds it to that hand's grader as it is heard, so hints and messages carry on; the player's keys
  aren't graded and there's no summary. Up an octave (`autoOctave`, shared by every tab, live while playing) sounds and
  lights each strike 12 higher (`autoShift`); the graders still get the notes as written.
- Lines has two sub-tabs, Targets and Runs (`settings.lineKind`), each with its own remembered drill (`lineDrill`, `lineRun`).
  Targets: the target-note drills and the invented solo. Runs: Hands together's run drills for the right hand alone
  (`Grading.mode = 'run'`, `SessionConfig.run`): the same `runGrader`, range (`runSplit`–`runTop`), scales and run
  options; notes below `runSplit` are the left hand's, free and not graded; the band's piano comps. `settings.runsOn()`
  is true on both run tabs (Lines · Runs, Together).
- Comping has two sub-tabs, Left hand and Two hands (`settings.compHands`), each with its own drills and remembered
  drill. Drills with `reach: 'wide'` live under Two hands and are graded in the player's two-hand range (`settings.wideLo`/`wideHi`: a `WIDE_RANGE_PRESETS` preset or Custom, at least `MIN_WIDE_SPAN`; default `WIDE_RANGE`), not the left-hand range. The sidebar's Range row shows whichever range the sub-tab uses.
- Rule of the player's hand: the left-hand `Range` carries `reach` (the Hand span setting, default a 9th). No
  left-hand voicing wider than it is suggested, shown in a recipe, or accepted (`tooWide` grades as out of range).
- A drill's rules are shown, not described: chips and the examples dialog (`voicingRules` → `ui/rules`) are derived from the same
  shapes, required tones, colours, widths and ranges the grader uses, so never state a rule in prose only. A shape wider
  than the drill's `maxSpan` is dropped from its vocabulary, not listed. `voicingRules.test` checks every drill in every
  range preset, at every hand span, in all 12 keys.
- Half-diminished: the 11 is its tension, played whether written or not (`wantedColours`): every style keeps only
  shapes holding it; rootless A/B on m7♭5 is ♭3 11 ♭5 ♭7 / ♭7 ♭3 11 ♭5 (Bm7♭5: D E F A, A D E F). Shells and
  guide-tone pairs have no colours and are untouched.
- Strictness (`settings.strictness`, per drill by `drillBaseId`; the strip's switch and What's graded): Strict, Flexible, Loose.
  The player reads "break" for what the code calls a bend ("breaks at ≥2", "Broke a rule"). Four preference rules can bend (`Bend`; `bendableRules(id)` says which a drill has): 'root' (a free colour, i.e. an
  unwritten 9, 13, natural 5 or the half-diminished 11, gives way to the root, placed wherever in the stack it fits;
  never the 3rd, 7th, a written colour, an altered 5th or a resolving dominant's last alteration), 'shape' (another
  inversion of a shape's notes: `looseShapes` drills only, rootless and 3-note shells; stacking styles never), 'form' (the
  other A/B form than the picked one), 'alter' (a resolving dominant left natural). Mine bends only form and alter.
  Each rule has a mode per drill (`settings.ruleModes`, `RuleMode`: 'dial' follows the strictness, the default and not
  stored; 'keep' never bends; 'free' always allowed, no cost to speak of), set on its row in What's graded. The old Root OK
  switch is gone: a stored `rootOk` loads as root 'free' for the drills in use (`parseRuleModes`).
  The drill id carries both: `base[@flexible|@loose][~root:free,form:keep]` (`drillIdFor(id, strictness, modes)`, through
  `app.vid`; `+root` is the legacy spelling of `~root:free`). `getVoicingDrill` parses it and builds it with `loosen`:
  first the free rules (extra shapes untagged and a little dearer; `alterResolving` off; `formFree` drops the A/B pick),
  that is the drill as written; then the dial's rules as bends, tagged `bend` and priced `penalty` = `BEND_AT` (4 / 2
  semitones), with `strict`, `bendAt` and `bendKinds` set. `bendPenalty` is in every cost, so suggestions, plans and
  Auto-play bend only where it pays; `smoothest` ranks by movement plus penalty; a starting voicing never bends.
  Grading (`BendVerdict`): a bent voicing counts if it moves at least `bendAt` less than the smoothest voicing of the drill as
  written (`drill.strict`), or the plan ahead picks it; otherwise it's graded as Strict grades it. Voicings that keep the rules
  are graded against `drill.strict` alone, so a looser level never rejects what Strict accepts (`strictness.test`). Rules
  chips, the examples dialog and What's graded show the rules as written (free ones included); the rules that bend are
  marked (dashed), free ones solid.
- Exceptions: when no voicing keeping every rule fits the range (`ruleException`), the register stretches by the fewest
  semitones that work (≤ `MAX_STRETCH`), then a muddy bottom is allowed; notes, shapes, width and hand span never bend.
  Suggestions, plans and grading all use the exception, and a voicing right only by it says so (`check.exception`).
- Spreads (5 and 6 notes, two hands): the right hand starts at most a 5th above the left (`SPREAD_GAP`) and never has a
  half step on top; inversions that break this are dropped from the vocabulary (E B D | C G G♯ on E7♯9♭13).
  Shell + 4ths likewise keeps the hands within a 5th (`SHELL_GAP`; Dm7 C F | A D G or F C | E A D, never F C | A D G),
  unless a left hand has nothing that close (G9♯5 over F B), when its closest right hand up to a 7th counts.
- The player's own voicings (Mine): a written colour is played unless its tone is set to never; a chord with too few
  tones to give takes fewer notes; one where nothing keeps the rules plays close position, and the builder says so.
  Grading accepts any voicing keeping the rules, not only the suggested vocabulary. The builder never lets rules
  contradict each other (`specConflict`): `settle` moves the other settings to make room (notes up for a Must, down
  for a Never, width for intervals) and says so; what it can't fix is greyed out with the reason (`tryControl`).
  Only chord-dependent dead ends remain, offered one-click fixes (`diagnose`). Root modes don't apply (the spec sets
  the root). Caches of voicings are keyed by the drill object, not its id: an edited voicing keeps its id.
- Labels use ASCII internally (`b9`, `#11`, `bb7`); `ui/format.pretty()` adds ♭ ♯ 𝄫 for display.
- Where controls live: the header shows the song, its key and the tempo (typed there, or the Time card's slider and Tap),
  always in view except on the Monitor. The sidebar's cards: Drill, Changes, Time (feel, choruses, loop, walking bass, Stop & go,
  timing), Reharm (approach chords, 13 → alt), Auto-play. The Progression bar over the chart has Shapes, Range (a click turns the
  piano's handles on; ▾ picks a preset: Comping's ranges, Lines' graded-from) and Suggest. The Piano card keeps Targets alone.
  Hand span is the player's own: Settings › My hands. The range's selects (`compRange`, `compLo`/`compHi`, `split`, `runSplit`/`runTop`)
  stay in the DOM, hidden, as the sources the wizard, lessons and What's graded drive.
