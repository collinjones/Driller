# Driller

Drills on music theory, played at the keyboard.

Browser-based jazz practice trainer. The player (a pianist, on a MIDI keyboard) plays exercises over
chord changes with a synthesized backing track; every note is graded in real time.
Chrome or Edge only: the app needs Web MIDI.

## Commands
- `npm run dev`: Vite dev server on http://127.0.0.1:8765 (reloads as files change)
- `npm run dev:https`: the dev server on the network over https (`scripts/dev-https.sh`: a self-signed certificate made once into `.cert/`, gitignored), so another computer's browser lets the tuner have the microphone (plain http on a network address hides it; each browser warns once about the certificate)
- `npm test`: Vitest unit tests (Node; core + pure engine/ui helpers)
- `npm run typecheck`: `tsc --noEmit`, strict
- `npm run smoke`: headless-Chrome end-to-end check (muted); needs `npm run dev` running. Prints failures and a
  one-line total. `SMOKE_ONLY=wizard,ui` runs only those sections (lines, ui, header, tempopill, range, sections, sidefold, repeats, layout, feel, tap,
  progressions, ireal, keys, comping, report, stopgo, pause, hover, touch, autoplay, octave, autovel, rhythms, midiout, bridge, tips, practice, tension, together, togethersolo, pagestill, lineruns, autolines, solo, realsolo, stitches, locks, startat, stepper, charts, halfbeat, form, levels, rules, graded, strictness, rootok, voicings, shapes, forms, why, upper, monitor, monscale, chordscales, glance, wizard, lessons, instrument, walking, fretboard, tuner, fretpitch, fretsame, walktab, walkneck, walkstop); `SMOKE_VERBOSE=1` prints every check; `SMOKE_SHOTS=dir` saves screenshots. `SMOKE_PORT=9447` uses another Chrome debug port, so two runs at once don't drive each other's page.
- `npm run smoke:webkit`: the same smoke sections in WebKit (Safari's engine, as on the iPad) through Playwright
  (`npx playwright install webkit` once). Run it too when a change could behave differently in Safari (audio, CSS, dialogs, events).
- `npm run build`: typecheck + production build to `dist/`
- `npm run test:swift`: the iPad app's pure Swift (`ios/App/App/MidiCodec.swift`), compiled and tested on the Mac (`ios/tests/`)
- iPad app (Capacitor, `ios/`): `npm run dev:lan` (dev server on the network), then `npm run ios:dev` (the app loads it, so edits
  reload on the iPad; Xcode opens: pick the iPad, Run). `npm run ios:build` bundles `dist/` for a standalone build. Signed with the
  player's free Apple ID, an install lasts 7 days. Build check without a device:
  `xcodebuild -project ios/App/App.xcodeproj -scheme App -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build`

## Testing: targeted, the full smoke only for broad changes
- While iterating, run only what the change touches: `npx vitest run <file>` and `SMOKE_ONLY=<section>`.
- Before calling a change done, once: `npm test && npm run typecheck`, and the smoke sections the change touches (plus
  any neighbour it could plausibly break); say which ran. The full `npm run smoke` only for broad changes (shared engine
  or session code, app-wide layout or settings, refactors across tabs); `smoke:webkit` only when Safari could behave
  differently. Don't re-run a suite that just passed to re-read its output.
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
  side in JS, its clock skewed: tests, `?midibridge=fake`, the smoke's `__driller.fakeMidiBridge()`) · `webMidi.contract`
  (what the app needs from Web MIDI, run against every provider; a new native side gets a harness, not new tests).
- **The instrument is the level above every tool.** `core/instrument` (piano, 4- and 5-string bass, guitar: tuning lowest
  string first as sounding MIDI, frets, range, written an octave up, and the tools (tabs) each offers, the first its home).
  `settings.instrument`, with the tab last open on each (`instTabs`, `switchInstrument`); a bass opens on Walking, its home; the header's picker (`app.setInstrument`)
  shows only that instrument's tabs, puts `inst-<id>` and `inst-<family>` on <body>, and `setMode` opens a tab it lacks as its home.
  Piano is the app as it was; lessons and the wizard are piano-only. Branch on the profile (its tools, its family), not
  on scattered ids. The instrument on screen is an `InstrumentView` (`keyboardView`): the piano (`KeyboardView`) or a neck
  (`ui/fretboardView`, over `core/fretboard`: where a note sits on each string, the scale's positions up the neck (`neckBoxes`: a 5-fret box a fret below each scale note on the low E
  string, `Instrument.anchor`, on a 5-string too, and again an octave up; boxes on the same frets counted once), the scale's notes in a box or over
  the neck); `app.keyboard` is whichever is shown. A played note lights every spot it can be played at (all but the likeliest, `pick`: in the box shown, else where the hand moves least (`core/fretboard` `placeNote`/`handStep`: a 4-fret reach narrowed by the notes since the last shift, open strings free, a shift costing by how far; `tabLine` plans with the same hand), step back, `.sp.aside`; a note with one place shows in full), and fades out when let go (`FADE_MS`, `.sp.fading`) (the pitch is all an
  audio input knows), or with Same note: One, only the likeliest. Monitor on a neck: the key's scale labelled by degree, tonic filled, 3 5 7 ringed; Show (Box/Neck/Off: no scale), Position (‹ › down and up the neck, labelled by frets) and Width (− +, 4–12 frets, `fretWidth`; the box keeps its first fret), Same note (All: every place it can be played; One: lit only where a hand would likely play it, its other places ringed (`.sp.alt`), `fretSame`, `FretboardView.pick`, the spot its string rings from), Pitch (Snap: a note heard on its fret; As heard: the lit spots slide toward the next fret up or down by the tuner's cents, live, `settings.fretPitch`, `FretboardView.glide`), no mode names (the sidebar's scale is the scale)
  (`settings.fretShow`, `fretBox`: the box's first fret, -1 the tonic's; a new key keeps the box nearest it, `boxNear`); no Rootless. Bass and guitar take single notes from an audio interface (pitch detection); chords are never detected.
- **core/**: `notes` (spelling) · `chords` (parse symbols, describe pitches) · `chart` (Chart model + text importer: `/` beat holds, `,` half-beat holds (chords on an "and"; `segAt` is exact, not per whole beat),
  x/4 meters 1–12, `%`; repeats `|: :| x3` and endings `[1 [2 ]` expand into the bars as played, `chart.form` maps them back to the page (`pageBars`, `pageBeat`) for the chart view, builder and scale picks, and a drawn beat to the time through in view (`passBeat`: a repeat's shapes, hover and A/B picks read as the pass being played or stepped); `sliceChart` cuts out a section to loop) · `chartGrid` (the chart builder's model: a cell per beat, "" holds, a split beat's `ands` for chords on an "and" (after a held beat only); round-trips chart text)
  · `ireal` (iReal Pro's format read as chart text: `parseIReal` a link or playlist (`irealb://`, `irealbook://`, or an export's HTML / .rtf around one; each song's music unscrambled, title, composer, key as the app spells it); `irealToChartText` a song's music: each chord placed by its cells (a space a beat, `,` none; short or over-full bars fitted, 6/8 as 3/4 with `,` half beats), `x` → `%`, `r` the two bars before, `{ }` `N1`–`N3` `<3x>` as `|: :| [n x3` (endings fixed up: an N1 with no N2, endings closed by `]`, three endings), `]` `Z` as `||`, a D.C./D.S. written out (al Coda, al Fine, al Nth ending: the last endings, no repeats), a coda with no D.C. left off (the last chorus's tag), alternate chords and N.C. dropped; `parseChartText` reads iReal notation itself (`looksLikeIReal`)) · `pitch` (audio in, one note at a time: YIN on a decimated window two of the lowest periods long; a period half as long that dips well enough (`OCTAVE_UP_OK`) is the note, so a lower string ringing along an octave down doesn't read low, and a note read an octave low at its pluck is put right within `EARLY_FIX_MS`, at the pluck's time; `PitchTracker`: a level rise is an onset, stamped as the note's time, its pitch read once the window holds it; a steady new pitch with no rise is a slide or hammer-on (only from a clear reading, never in the note's tail 24 dB down; 3 hops for up to 5 semitones, 5 for a wider leap, 8 for YIN's slips: an octave, an octave and a 5th, two octaves, so a passing misreading never becomes a note); a fall below the gate or 36 dB under the peak ends it; the tuner's reading, a median of the last few) · `presets` · `keys` (a chart's written key, guessed from its last chord; transposing by scale degree; play key) · `formPicks` (the player's A/B pick per bar of a progression (a chord repeated over bars is picked bar by bar; a held voicing carries into a repeat only if it's in that bar's picked form, `holdsOver`), by whole-chart segment index with its symbol; `applyFormPicks` marks `Chord.form` on the chart as played (loop, 13 → alt halves; approach chords none); candidates keep only the picked form where the drill has it (`formAvailable`), `checkVoicing` sets `wrongForm`; stored in `settings.formPicks`, picked from the A/B badge on the chart's shapes) · `tapTempo` · `dynamics` (Together's Auto-play, right hand normalized: its own velocities, read 5th–95th percentile (`velSpan`), fitted linearly into the player's range, `normalizeVel`; `settings.autoNormRh`, `autoRhLo`/`autoRhHi`; each hand's strength `autoVelLh`/`autoVelRh`, `SessionConfig.autoGain`/`autoRange`) · `stepper` (the chord stepper: one stop per change, a chord repeated into the next bar (or %) a stop each bar, wrapping; a line drill's target note per stop; on Lines a stop
  sounds one note, never a chord; on a solo tab it sounds nothing and the score scrubs to the stop, its notes lit (`app.stepSpan`, `scoreStep`)) · `progressions` (the player's saved charts: pure list ops; stored by `ui/settings`) · `tempoMap` · `exercises` · `grader` (line drills) · `voicingShapes` (each style's vocabulary: rootless,
  shells, 4ths, So What, drop 2/3, upper structures, 5- and 6-note spreads, shell + 4ths (3·7 below, a 4ths triad close above); colours by resolution) · `voicings` (drills, taste costs, movement,
  look-ahead plans, the exception ladder; `explainVoicing`: every voicing keeping the rules, costed part by part (`soundParts`, which `soundCost` sums) and ranked exactly as the suggestion ranks them (start, smoothest, plan); the player's own drills, registered at runtime by `setCustomDrills`, level `mine`) · `customVoicings` (the player's own voicings: a `VoicingSpec` of rules (hands, 2–6 notes, root none/optional/inside/bottom/top, each tone must/may/if written (colours only: `written`)/never, set apart per kind of chord (`kinds`, `kindOf`: major, dominant, sus, minor 7th, tonic minor (m6, m(maj7)), half-diminished, diminished; the root's presence, the guide-tone minimum, the bottom/top note lists, the never-together pairs and the stacks too (`stacksOf`: a kind's own, `[]` = none there, Neighbours decides; Kenny Barron: P5 P5 m2 P5 P5 on minor, P5 P5 M2 P5 P5 on major, none on dominants) (`endList`; no ♭13 on top of ø); the builder's tabs over Tones; a kind keeps only what differs), guide tones at least 0/1/2 (`guides`), stacks (`stacks`: exact interval patterns bottom to top, So What 5 5 5 4; set, they stand in for the neighbour intervals, fix the note count and widen the width to hold them; `stackCheck` tries one before it's added: its span, each hand's reach, the hands' gap, Avoid, the note count, your hand span; the builder's picker shows it live, a bar of the width with the span marked, + Add off when it can't), spacings (`drops`: close, drop 2, drop 3, drop 2 & 4, read back off the voicing by `dropsOf`; a drop needs its notes (`DROP_MIN`) and more than an octave, and sets Forms to As built, as a turn would undo it; the builder's Spacing row), pairs of tones never together (`apart`, `R-9`, per kind too; the builder's Keep apart row), plain dominants that may go sus (`sus`), one of each tone (`oneEach`: no ♭9 beside the 9), a diminished 7th's chord tones standing for each other in a bottom/top rule that doesn't name the root, bottom and top note roles, min–max width, allowed neighbour intervals, the left hand's notes and the gap between hands, which tones each hand plays (`lh`/`rh`: the left hand's always under the right hand's; L 3 7 = guide tones in the left hand, either order), forms (`forms`: A only (default for a blank voicing), B only, A & B (templates), As built (`built`: nothing turned, for stacked styles); A = the 3rd under the 7th, B = the 7th under the 3rd (`formOf`); `turnForm` moves the notes from the lower guide tone up to the other one an octave up, in the hand holding both; one form turns every voicing into it, A & B adds each one's other form; a turned voicing counts even where it breaks a spacing rule, but only if it's exactly the turn of one that keeps them), no half step on top, no minor 9ths, dominants natural/free/alter V→I, leeway) made a `VoicingDrill` by `specDrill`; ids `my:<id>`; `setsAt` (the notes) and `spacingFault` (the stacking) decide everything; suggestions come from a capped, varied vocabulary, while `drill.match` accepts any voicing that keeps the rules and `drill.whyNot` names the rule a right-notes voicing breaks) · `presetSpecs` (every built-in drill as a `VoicingSpec`: the drill row's pencil on a preset opens the builder on a copy (`presetSpec`, saved under Mine, the preset untouched; Reset goes back to the preset's rules); `missing` names what the builder can't say yet (tone-set choices per chord type, a stack in one hand, an upper triad, register, hand tone pairs), shown in the builder; a copy missing nothing but register must grade exactly as its preset in all 12 keys (`presetSpecs.test`), but for the chord types it lists as known (`differs`, said in the builder's note)) · `voicingRules` (a drill's rules, read off the data the grader enforces: hands,
  note counts, root, tones it must hold, colours, dominants, shapes, width, register, mud, moves; the chart's chords that need an exception; `ruleExamples`: each rule as real voicings on the chart's chords, ✓ or ✗ as the grader sees them; an upper structure's triad is named and bracketed: `upperTriad` in voicingShapes turns "II triad" on G7 into A; the live verdict names it too) · `voicingGrader` (comping: chord capture, one voicing per change; every bar
  is a change, a repeated chord may be held or re-voiced freely) · `autoComp` (`explainSuggestion`: `explainVoicing` in the same context `suggestedVoicings` uses; Auto-play: the suggested voicings chained
  change by change, as the hints would show them, struck in a `compRhythms` rhythm: Charleston, reverse, push…, or one of the player's `customRhythms`: an eighth-note grid, stored by `ui/settings`) · `autoLine` (Auto-play for single-note lines: Lines' guide-tone/chord-tone line, as the targets point; Hands
  together's run, exactly as `runGrader` expects it from the suggested start; an invented solo as written, swung, with bebop articulation: accents, ghost notes, phrase dynamics, laid back) · `reharm` (Comping's practice chords, a chart transform: 13 → alt splits each resolving plain dominant (options: the altered half's colours (or Auto, by where it resolves), whether it overrides written colours, where it starts, resolving or every dominant; `tensionReport` says what happened to each dominant and why, listed in the 13 → alt card), approach chords take the last beat before each change; added segments carry `added` and the chart draws them apart) · `backing` (backing track as note events; feels: swing, Brazilian)
  · `scales` (chord scales/modes: which fit a chord, the one suggested from its quality, where it resolves and the
  local key; the player's picks per chart position, kept with the chord's quality) · `runs` (right-hand run patterns:
  scale, 3rds, triads, 7ths, as groups on scale steps; the line generator) · `runGrader` (Hands together's right hand:
  one expected note per eighth/quarter slot, anchored on the first scale tone played) · `licks` (the invented solo's vocabulary, all
  relative to the chord, its scale and the target: approach cells into a target (enclosures, chromatic) and flow figures between
  targets (scale, bebop scale, arpeggio, pivot arpeggio (Barry Harris: the second note an octave the other way, C, the E below, G B; kept whole like an approach cell), 1-2-3-5, dominant ♭9, blues, pentatonic, stacked 4ths), octave leaps (displacement), and rhythm devices (triplets, grace notes,
  space, syncopation); the player's `Mix` gives each a strength 0-1, 0 = off) · `solo` (Lines' invented solo: target first, a chord tone on the beat at every
  chord change and bar line, then an approach cell and a flow figure before each, chosen by cost; phrases with pickups, held
  ends and rests; then each phrase reshaped by the rhythm devices (triplet turns, grace notes, quarter notes, anticipated
  ends, breaths, syncopated bar cells) and octave displacement (a chord tone or 9th in a stepwise flow leaps an octave, the line
  steps on; its own dice, so switching it on leaves the rest of the solo as it was), never breaking an approach cell; strength weights figure choice and how often each
  rhythm device fires; seeded, made chorus by chorus) · `soloStyles` (players' manners: Parker, Powell, Kelly, Coltrane,
  McCoy Tyner, Barry Harris: a full mix, phrase lengths, "bop" endings; idioms, not transcriptions)
  · `walking` (the Walking tab's drills, bass, in kinds Time, Patterns, Approach, Technique, Walk: each says what each note of a chord
  asks for (`Role`: R 3 4 5 6 7 9, 8 (the root an octave from the last), a chord tone, a scale tone, a scale step, into the next root
  by a half step (`chrom`), a whole step (`c2`), three half steps (`c3`), its 5th (`dom`), any of those (`lead`), an enclosure (`enc1`
  `enc2`), `drop` (the note before, an octave down), the skip notes: `again` (the note before, again), `oct` (an octave away), `between` + `oct2` (a chord tone, then the note two before an octave away))  and where it falls (`Shape.at`: a last-beat triplet, a swung pickup on 3⅔); a chord
  is walked bar by bar (a unit: the chord within one bar, its last note leading into the next unit's chord, round the form; `layout`,
  `walkSlots`); `walkTargetAt` makes a note's `WalkTarget` and its move (`checkMove`: step, half (a chromatic run), cross (an enclosure),
  octave, drop, and the note after an approach resolving where it points); Mixed patterns draws a `WALK_MOVES` move per bar from the
  player's mix and dice (`mixId`/`parseMixId`: `walk-mix~enc.dbl~3`, `settings.walkMix`, `walkSeed`), never the same twice running (its skips on the "and" the player picks, or by the dice: `walk-mix~…~seed~3`, `settings.walkMixSkip`, the same Skip on row, shown when the mix has a skip); the skip drills (Skip note, Octave skip, Octave leap through a note) skip on the swung "and" of beat 1, 2 or 3 or a beat each bar (`skipShape`, `skipId`/`parseSkipId`: `walk-leap~3`, `walk-skip~each`; `settings.walkSkip`, the Skip on row `#walkSkipBox`);
  `unitWords` reads each bar's technique off its roles (arpeggio, 1 2 3 5, 1 3 6 5, an approach, an enclosure, an octave drop…) and
  `walkWordSpans` bands them on the staff (`WordSpan.target`: the note approached red); a walking drill is a Lines `Exercise` with
  `targetsAt` and `slotBeats` (`walkExercise`, found by `getExercise`), so the Lines grader, hints and messages grade it,
  `GradeEvent.walk` carrying the role and what was wanted; Auto-play's line is `autoLine.createAutoWalk` (G1–D3, approaches only where
  they resolve on the instrument), on the band's bass; `walkSolo` writes it out for the score)
  · `lessons` (the course: lessons simple → harder in 5 levels, each a ready setup with a goal and a pass mark; progress, next and review picks) · `routine` (the weekly practice routine: days Monday first, a start time, blocks back to back (next lesson, review, free, or a set lesson); the practice log of minutes and ticked blocks per date)
  · `keyScales` (the Monitor's key scales, picked family then scale: the four 7-note parent families (major, melodic minor, harmonic minor, harmonic major), each mode the parent rotated, with its 7th chord; then sets: pentatonic, blues & gospel, bebop, symmetric (5–9 notes); each scale is degree labels against the major scale (`b3`, `#4`, `bb7`) giving semitones and the letter degree it's spelled on; the old Monitor ids (`major`, `minor`, `dorian`, `harmonic`, `melodic`…) are kept) · `chordScales` (the chord–scale reference: for any chord, the `keyScales` scales commonly played over it, first choice first, each with a line on what it brings; a 7+-note scale must hold the 3rd, 7th, written tensions and the 5th (a dominant's natural 5th free); a short set may leave tones out but never sits a half step off one; the Monitor's Scales over a chord card) · `chordId` (the Monitor's chord naming: every reading of the notes held, each pitch class and, under a rootless voicing, an unplayed root tried as root; named the jazz way (Cmaj9, G7b9b13, F6/9, C/E), scored (root in the bass, plain tensions, a real 3rd), likeliest first; a key and mode (`KeyCtx`) spell it, favour readings in the key and give Roman numerals, secondary dominants as V7/x; `rootless`: a voicing with a 3rd and a 7th (or 6th), and a colour if only three notes, is named for the root it implies first, never a triad or sus triad; `root`: a given root (the Monitor's key, when Rootless is on) is read first whatever the notes, two are enough, no slash bass)
  · `rhythm` (a real solo's rhythm as it's heard, for the score and the triplets word: WJD reads each beat on its own (2, 3, 4… parts), so
  an even stream played late can come out half sixteenths, half triplets (Miles, Walkin' bar 69, `fixtures/walkin69`); `readRhythm` takes
  runs of 4+ evenly spaced real onsets (sixteenths or triplet eighths, gaps within 15%) as one rhythm, placed where it agrees best with
  WJD's places, each note in WJD's beat, after the note before, only where its lateness is clearly steadier than WJD's places give;
  eighths are left to WJD; swing read as eighths: a beat whose only note off it is two-thirds through, none a third, has it on the "and")
  · `notation` (a window of the solo's bars as notation, pure, by lead-sheet conventions: beats grouped as they read (`beatGroups`:
  4/4 in halves, 3/4 whole, 5/4 3 + 2, 7/4 2 + 2 + 3), beams across a group (per beat where it has sixteenths or triplets); each beat
  read in sixteenths or triplet eighths (swing written as eighths: a note two-thirds through a beat, none a third through, is on the "and"); notes legato to the next unless that writes worse; a note on an eighth may cross a beat
  inside its group (8 q 8, dotted quarters), never a group's start (tied there), rests show every beat; cut and tied at bar lines and
  chord changes; spelled from the chord,
  accidentals against the key signature and the bar; `wordSpans`: the jazz words in a window of notes, an approach with its target,
  a band of each word's colour behind its notes, a tag under the staff, an approach's target red, the Solo card's Vocabulary switch, `settings.scoreWords`) · `soloGrader` (the solo played back note for note: right, other octave, wrong; misses; notes in its rests; grace notes
  welcome, not graded; `swingFor(bpm)`: lines swing straighter as the tempo rises; `playedBeat`: a real solo's note, in a swing feel, is expected (and
  Auto-played) where its player played it, `SoloNote.feel`, not on the app's swing)
  · `stitch` (the invented solo from real bars, ported from JazzSoloGenerator's `src/stitch.py`: every chart bar gets a
  real Weimar Jazz Database bar over the same harmony (any meter: a bar of up to 4 beats is one cell, a longer one splits
  (`cellsOf`: 5 = 3+2, 7 = 4+3, 9 = 3+3+3…); a 4-beat cell takes only real 4-beat bars, so 4/4 keeps parity; a shorter cell takes
  real bars of its length (the export has WJD's few 3/4 and 6/4 solos) or the first beats of a longer one, a cut, at a cost;
  `TargetBar`s are cells, the ribbons and Sources show one per cell) (chord family per beat, root motion; `familyOf`, `chartTarget`), transposed,
  keeping the player's rhythm and velocity; a beam search costs smooth joins (seam surprisal tables), real phrase starts and ends,
  the same next chord, tempo, runs from one source, language strength and vocabulary running across a join; `readWords` names each
  note's figure (enclosure, double chromatic, arpeggio, pivot (3 notes at least, a major chord read as 1 3 5 7 or 1 3 5 6; rare in WJD, ~0.5% of bars), 1-2-3-5, ♭9, bebop, blues, 4ths, triplets; grace notes fold into
  `SoloNote.grace`); `StitchStyle`: words favoured/avoided (`WORD_COST`: a favoured word pulls its bar in, any tempo; a bar of notes without one costs a
  little), eras and players (strict: only their bars, over the chords as written or, where they have too few, over chords with the
  same notes, `SAME_SCALE`: Dm7 takes their G7 bars a 4th up, Cmaj7 a 5th up…, `Piece.over`; a bar may repeat at a price; anyone's
  only where they have nothing), language, busy, phrase, run, fit (the chart's chord scales, `scales`
  per segment from `app.scaleChoices`, so a scale picked on the chart steers the lines: 'off' as played; 'prefer' costs each
  note outside its beat's scale (`FIT_COST`: on a beat or held, off it; a chromatic approach or enclosure next to nothing), key-
  independent per note (`bank.pu`/`nb`/`strong`); 'adapt' also moves what's left a half step into the scale, keeping the line's
  shape (`fitLine`, `Stitched.fitted`, `SoloNote.moved`: the pitch as played; named on the bar's card, a ringed dot on its ribbon cell and Sources row, the note itself dark orange on the score with a hover saying what was played, `movedWords`)); after the search,
  `joinsOf` reads how each bar joins the one before (start, continues the source, splice inside a phrase, breath after a rest,
  rest; a splice's notes either side and the shared lick across it) and `piecesOf` groups the bars into pieces (runs from one
  source solo, a colour per source); `pieceAsPlayed`: a piece as its player played it (its whole source bars, their own
  timing and dynamics, in the player's key; `tempo` is the record's, the app plays it at the tempo set); `fixed` cells
  ([cell, unit, transposition], `keepCells`/`pieceCells`) are taken as they are, whatever the range or style, and their bars
  never picked elsewhere; `stale` bars (what a reroll took away) cost `STALE_COST`, so a reroll brings new ones. The data is
  `public/data/wjd-stitch.json`, made by `python -m src.export` in JazzSoloGenerator (re-export it and the parity fixture
  `core/fixtures/stitch-parity.json` together: with `noise: 0` the picks equal Python's); WJD is ODbL: its credit is shown)
- **engine/**: `audio` (context, buses, synth voices, clock mapping) · `transport` (lookahead scheduler over a TempoMap)
  · `backingPlayer` (events -> sound) · `input` (MIDI + computer keys) · `audioIn` (bass and guitar through an audio input: getUserMedia with no voice processing, two low-passes, a worklet posting hops to `core/pitch` on the main thread; notes reach `app.noteOn(…, heard)`, which sounds nothing; `startFrom(node)` for the smoke) · `midiOut` (the player's notes and Auto-play to a keyboard, timestamped as heard) · `session` (ties it all together) · `calibration`
- **ui/**: `app` (controller) · `chartView` · `shapes` (each chord's suggested voicing on a small keyboard under its name on the chart (a change you played shows your voicing, and later ones lead on from it, as the hints do), one span for the whole chart (every voicing's notes, in whole black-key groups C–E, F–B), so the keyboards line up, guide tones gold, an upper structure's triad bracketed (`voicingTriad`; also in the hover card, the Chord card and Feedback); the Shapes switch, `settings.chartShapes`) · `voicer` (the voicing builder dialog: a `VoicingSpec`'s rules as buttons; its preview colours the left hand's keys and, with A & B, a hovered chord name shows (and plays) the other form (width as a band dragged on a keyboard from the bottom note, `widthPicker`, plus one-click sizes; Avoid as toggles), templates, a live preview planning the chart's first changes; beside the form, Your rules: every rule on a line at a glance (`glanceHtml`; a line scrolls to its row; folds) and Greyed out: the form's unavailable choices grouped by the reason blocking them (`blockedHtml`, read off the buttons' cards; hovering a reason lights its choices); opened from the drill row's + / pencil (and its trash deletes one of the player's own), or the Mine level when it's empty; stored by `ui/settings` under `driller-voicings`, registered before the settings load) · `why` (Why this voicing: the Why tab of the chord's card shows the suggestion, the smoothest move and the runners-up, each with a stacked bar of its costs and where it loses to the suggestion, pure). The chord's card (hover a chord; `app.showChangeTip`) has Voicing and Why tabs (the tab is kept from chord to chord; a switch keeps the card's top-left corner and grows it down and right, sliding it up only as far as it must to fit the screen) and ×; a hovered chord has a play badge on its corner (`playCue`, in the bar's tile: a click plays from there); the mouse can cross from the chord into it (`chartView.toCard`); a long press pins it till a tap outside it or × (a scroll leaves it up: it's fixed to the screen and scrolls inside itself), and neither starts the band · `irealLibrary` (iReal Pro songs: the Changes card's book button, or an `irealb://` link pasted in the chord box, opens a playlist (a file or a link; the last one kept in `driller-ireal`), searched, each song previewed as a lead sheet (`sheetBars`/`sheetHtml`, pure) with its chart text; Open adds it to My progressions in its key (`app.openIRealSong`; the same song again selects the one saved); iReal notation pasted in the chord box goes in as chart text) · `chartBuilder` (the chart builder dialog: edits a `chartGrid`, hands back chart text) · `keyboardView` (handles to drag a range: the run's hands, Comping's range, Lines' graded-from split, shown only while the Range control over the chart is on) · `messages` (GradeEvent -> text, pure) · `runMessages` (the run's words and both hands' stats, pure) · `soloMessages` (the solo's words: each note named for what it does, pure) · `sections` (the header's song and key (`songInfo`) and the folded cards' on/off lights (`sectionFlags`: Auto-play, approach, 13 → alt); folded cards carry no words, pure) · `rules` (a voicing drill's rules as a row of chips under the drill list, and the rules dialog they open: each rule shown as examples on mini keyboards, a line of words at most, pure) · `graded` (What's graded: every rule a voicing is held to right now, from the same `drillRules` the chips use, each with its source (the drill, your settings, this chart, always) and tier (fixed: range, hand span, mud; style: notes, held tones, width; preference: shapes, root, colours, dominants, moves, A/B picks, 13 → alt, approach chords); each rule has a one- or two-word label (Range, Root, Must have) before its value, and an icon in its tier's colour (fixed grey with a lock, style blue with a gem, preference purple with a dial), so it reads at a glance; a strip over the chart shows each as its icon and a word or two (the words in the hover) and opens the dialog, whose switches drive the sidebar's own controls, pure) · `format` · `rangeBar` (a range as two brackets on one track, the band between dragged to move both; drives two hidden range inputs) · `settings` · `tuner` (bass and guitar: the Input & tuner card, its own card right of the Monitor's Notes card (`#monTop`): the big tuner, the open string, the input, Sensitivity (`settings.audioGate`) over a level meter, Listen; the header's Tuner pill (`#tunerBtn`, not on the Monitor or a piano) opens the same card as a popover from any tab (moved there while open), a red dot on it while listening; `settings.audioIn` restarts it on the first gesture after a reload; off on a piano) · `lessons` (the Lessons dialog: the routine as a week calendar with an editor, and the course; a lesson sets the sidebar up through its own controls, like the wizard, and starts a timer strip under the header; the app logs session time and scores the active lesson by the summary's headline figure, when played to the end) · `monitor` (the Monitor tab, `settings.mode = 'monitor'`: no band, no Start; names the chord held via `chordId`, its other readings, its notes over the root, a history; Key, Scale, Hold, Rootless (`monKey`, `monMode` (a `keyScales` id), `monHold`, `monRootless`); the scale picker: eight family chips (each a 12-slot picture of its notes), the browsed family's scales as rows with degree strips (♭ shaded, ♯ outlined, 𝄫 solid, as on the player's mode chart), a footer spelling the key's scale and naming a mode's parent; the key's scale dotted on the piano) · `soloReal` (Lines · Invented solo from real bars: the word chips (favour, avoid, either), Whose bars (eras and players, a
  popover), the Language / Busy / Phrase / Run sliders, Sources (piece by piece in the ribbon's colours, each with a button to hear it as played, then its bars and their words; the WJD credit);
  loads the bars once (`RealBars.load`) and keeps the last solo built, so Start doesn't build it twice; `whoLabel`, `sourceRows` pure)
  · `stitchMessages` (a stitched solo's pieces and joins in words: ribbon labels, each bar's card: source, era, key moved from, the
  join and why it works, pure). The chart's Stitches (`chartView.setStitches`, the Stitches switch beside Shapes, `settings.chartStitches`):
  a ribbon under the bars of the chorus in view, a colour per source solo, a label where a piece starts, a splice pinched like a seam,
  a breath a gap; its card is a hover tip (`data-tip-lines`) with the piece's bars on a staff (`app.pieceScore` through `tips.setTipExtra`), and stays up through a click (`data-tip-stay`); the piece being played lights (`nowStitch`) and the Feedback card names it (`#fbSrc`); a click on a ribbon
  (or its Sources button) hears the piece as played (`app.hearPiece`; again, or Start, stops it), played at the tempo set (not the record's), a little metronome over it swinging at that tempo, in time with what's heard (`chartView.setMetronome`), and heard: a click a beat, each bar's first accented (`pieceAsPlayed().bars`)
  · `wizard` (Quick setup dialog: its controls mirror the sidebar's and fire their events) · `wizardArt` (its pictures, pure SVG; the sidebar draws them small beside its rows) · `icons` (line icons, filled into `[data-icon]`) · `tips` (hover help: `data-tip` text, `data-tip-from` a hidden `.tip-src` element's text, or `data-tip-body` inline; the card goes inside an open modal dialog, whose top layer would hide it). The sidebar favours pictures and icons over words: explanations are hover tips on a row's picture or icon, not paragraphs. The sidebar folds to an icon strip while playing or when the player compacts it (`settings.sideFolded`: the `#sideFold` button in its head, or `[`; `body.side-folded`); folded, it opens over the page while peeked (`aside.peek`: the mouse over it; on touch, a tap on the strip, swallowed, and a tap elsewhere closes it), never by `:hover`, which sticks on a touch screen

## Rules
- **Time is musical.** Store and compute in beats (beat 0 = first beat of the chart, count-in negative).
  Only a `TempoMap` converts to seconds. Never assume a fixed seconds-per-beat outside `ConstantTempoMap`;
  `AnchoredTempoMap` (piecewise, e.g. a chart aligned to a recording) must keep working.
  `StopGoTempoMap` (Stop & go) holds on a beat while time passes; `PracticeSession` releases it on a valid voicing
  (Comping), or on a Walking note played right (`GraderOptions.stopGo`, `Grader.waitBeat`: held once the beat's timing
  window has passed, so notes in time never stop the band; a late one counts as on time, a wrong one leaves the beat open).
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
- `window.__driller` in `main.ts` is the smoke-test hook. Keep it working.

## Music conventions
- Spell notes from the chord root (Db7 has a 7th of Cb, not B). Use `spell()` / `describe()` / `spellIn()`.
- Slash chords (Emaj7/D#): `Chord.bass` is the note after the slash (only when it isn't the root); `bassPc`/`bassRel`. It stands in for the root wherever a bass plays one (backing, walking roles R and 8, approaches into the next chord, the stepper's walking stop) and in every voicing shape that holds the root, on the bottom (`slashShape`: a bass already in the shape trades places with the root; one that isn't replaces it); rootless shapes are untouched unless the root rule is free. The suggested scale holds the bass (D/C: Mixolydian). Mine reads a slash chord from its bass (`SlashRead` in customVoicings: `roleOf` gives the bass the root's role and the chord's root the bass's, so the root rules place the bass; a root without its bass is refused, `whyNot` says so); a root set to May also accepts voicings with neither, read as the chord; root None ignores the slash. A B form turns down unless that loses the bottom note's rule (`otherForm`), then up.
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
- Hands together (`settings.mode = 'together'`, the Together tab): the left hand voices a left-hand Comping drill
  (`voicingGrader`) under the right hand, which has Lines' three sub-tabs (the same `#lineTabs`; Together's own
  `settings.togetherKind`, default Runs; `lineKindOf(s)`; Targets remembers `togetherLine`, Runs `runDrill`): Runs is
  `Grading.mode = 'together'` (`runGrader`); Targets and Generate solo are Lines' `line` / `solo` gradings with the left
  hand's grader beside them (`SessionConfig.lh`, `Grading.lh`, `voicingGraderOf`), Auto-play a lane per hand. Notes below
  `runSplit` are the left hand's (targets and the solo have no top: only the split's handle); the solo lies above it
  (`app.soloRangeOf`). Generate solo there keeps the Feedback card for the left hand and moves the solo's staff
  (`#fbScore`, `#scoreWords`, `#fbSrc`) into a Solo card of its own over Chord and Feedback (`#soloCard`, `body.solo-own`). A run turns around where its next group would leave `runSplit`–`runTop`, and (Turn:
  Each chord) at every new chord, in the new chord's scale, unless it already turned at an edge during that chord (no
  bounce). A new chord always starts a new group one scale step on from the last note. A slip within the scale is
  "off" and the run carries on from it.
- Invented solo (Lines, `solo-bebop`, `Grading.mode = 'solo'`) is followed, not graded: the Feedback card becomes the Solo card,
  the solo on a staff (`ui/notation`: VexFlow's Bravura build, loaded on first use; `body.follow`; the line being played on top and
  the next under it, the note being played lit, notes played right green while playing; bars as wide as their notes; as many bars to a line as its width holds (`scorePerLine`: 280 px a bar, 1–4, two lines), drawn again whenever its width changes (a ResizeObserver: the sidebar folding too), never wider than its card; chord symbols bold in a lane of their own above each line, level along it and clear of its highest note); at the end the window
  fills with what comes round next (the solo from its top, or the next chorus: notes counted past its end, never lit), so the card keeps its height; no stats,
  log, marks or summary. The grader still runs underneath (the green, and the course's solo lesson's pass mark). Approach notes are spelled from their target (D♯ into E, E♭ into D). Same seed, chart and
  devices: the same solo (`soloEach: 'same'` repeats it every chorus, to learn it).
  A solo is made only by the dice: it's made from `settings.soloGen` (`soloGenOf`, taken when the dice is rolled; `soloGenView` lays it
  over the live settings), so changing the vocabulary, style, range, scale picks or (real bars) stitch style, tempo or choruses
  lights the dice (`soloGenDue`, class `due`) instead of making another (but Fit ⇄ Adjust applies at once: the same bars, Adjust only moves notes); a new chart still makes one, from the same copy.
  Locks and picks (real bars): every ribbon cell (a bar, or part of a long one) has its own lock and dice, shown on hover; Sources has them per piece. A lock keeps its cells through the dice (`settings.soloLocks`,
  by cell, for the chart and choruses `soloSig` names; locking changes nothing heard); the dice beside it
  picks cells to reroll, and the dice then rerolls only those (the dice gives way to a Reroll button under it, × to unpick). While a new solo stitches,
  the ribbon stays, the cells being made anew scrambling in place (`StitchCell.scramble`), and the score stays up dimmed (`.building`),
  never shrinking for the same layout. The roll stores what it kept
  and the bars it rerolled away in the dice's copy (`SoloGen.fixed`: cells, `stale`), so the solo stays the same after a reload.
- Auto-play works on every tab, with its own switch per tab (`autoPlay` Comping, `autoLines`, `autoTogether`;
  `settings.autoOn()`). The session runs one lane per hand (left: `autoComp` voicings; right: an `autoLine`), sounds
  each strike and feeds it to that hand's grader as it is heard, so hints and messages carry on; the player's keys
  aren't graded and there's no summary. Up an octave (`autoOctave`, shared by every tab, live while playing) sounds and
  lights each strike 12 higher (`autoShift`); the graders still get the notes as written.
- Walking (`settings.mode = 'walking'`, bass only, `settings.walkDrill`, `autoWalk`): the player is the band's bass. A walking drill
  as `exerciseId` (`app.walkId()`: Mixed patterns with its mix and dice) takes the bass out of the backing (`BackingOptions.bass`)
  and the piano comps; graded as a Lines line (`Grading.mode = 'line'`); no split, no Lines sub-tabs, no walking-bass switch; the
  stepper sounds each stop's root. Drills are picked by kind (`#walkGroups`) then drill (`#walkList`, each row its pattern as pills;
  the `exercise` select stays, hidden); Mixed patterns adds Your mix (`#walkMoves` chips in their words' colours, All, the dice).
  The Feedback card is the Bass line (`body.walk-score`): the drill's line on a bass-clef staff, written an octave up, the note being
  played lit and each graded note coloured (right, wrong, unresolved, missed: `scoreMarks`, kept after the end), the last verdict a
  line over it, the techniques banded by the Vocabulary switch (`settings.scoreWords`). Tab (`settings.scoreTab`, `#scoreTab`) draws it as tablature instead (a line per string, no time signature, stems down; `ScoreLayout.tab`), each note's string and fret from `core/fretboard.tabLine` (the fingering that moves the hand least, over the whole line; the phrase hover too). Under the bars, the line's phrases (`walkPhrases`: each chord within a bar) as a ribbon like the solo's Stitches (the switch reads Phrases here, `settings.chartStitches`): a cell per phrase in its technique's colour, its words as chips, the one being played lit; hovered, its bar on a bass staff, the bar's other chord dimmed (`app.phraseScore`); clicked, its notes alone on the bass as Auto-play plays them, at the tempo set, with a click a beat and the little metronome (`app.hearPhrase`; again stops it).
- Lines has three sub-tabs, Targets (a target icon), Runs (a shoe) and Generate solo (a light bulb) (`settings.lineKind`: 'targets' | 'runs' | 'solo'); Targets and
  Runs remember their own drill (`lineDrill`, `lineRun`), Generate solo has one (`solo-bebop`), its Real bars controls in the drill
  row's place (core/stitch: `soloReal`). The solo is always from real bars: `settings.soloSource` loads as 'real' whatever is stored; the
  made-up solo (core/solo, Style, the mix, `#soloInvented`) has no switch and stays hidden. It's graded note for note (`SessionConfig.solo.made` carries a stitched solo's choruses). Targets: the target-note drills. Runs: Hands together's run drills for the right hand alone
  (`Grading.mode = 'run'`, `SessionConfig.run`): the same `runGrader`, range (`runSplit`–`runTop`), scales and run
  options; notes below `runSplit` are the left hand's, free and not graded; the band's piano comps. `settings.runsOn()`
  is true on both run tabs (Lines · Runs, Together · Runs); `soloOn()` on both solo tabs.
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
- The player's own voicings (Mine): a written colour is played unless its tone is set to never, where the spacing rules can stack it (note sets are ranked by written colours held, then Alter V→I, and the best-ranked that stack win, at the most notes; a colour no stacking holds gives way before close position does; nothing at all: close position, or for 5+ notes the root under a rootless voicing, keeping written colours); a chord with too few
  tones to give takes fewer notes; one where nothing keeps the rules plays close position, and the builder says so.
  Grading accepts any voicing keeping the rules, not only the suggested vocabulary. The builder never lets rules
  contradict each other (`specConflict`): `settle` moves the other settings to make room (notes up for a Must, down
  for a Never, width for intervals) and says so; what it can't fix is greyed out with the reason (`tryControl`).
  Only chord-dependent dead ends remain, offered one-click fixes (`diagnose`). Root modes don't apply (the spec sets
  the root). Caches of voicings are keyed by the drill object, not its id: an edited voicing keeps its id.
- Labels use ASCII internally (`b9`, `#11`, `bb7`); `ui/format.pretty()` adds ♭ ♯ 𝄫 for display.
- Walking on a neck shows only the notes played (no Monitor scale, no targets; Same note All/One, `settings.walkSame`, One with no rings), Auto-play's bass lit as it sounds (never Up an octave). A session follows the tab's fingering (`FretboardView.setPlan`, `app.walkPlan`). Scale (Off/Box/Neck, `settings.walkScale`): the chord being played's scale by degree, the box where the line is played over that chord; Next note (`settings.walkAhead`): the line's next note a dotted outline where the tab has it (smaller, never filled: the note played is the filled one) (`app.showWalkNeck`, on each note and each stop).
- Chord scales on the chart: every tab shows each chord's scale under it (`settings.chartScales`, the Progression bar's Scales switch; always on Runs); a click opens the picker (degree strips, accidentals; read-only while playing or over Comping's practice chords). On bass, hovering a chord shows its scale fingered from the root (`fretboard.rootFingering`: the tonic's 5-fret box, `ui/fretDiagram`).
- Where controls live: the header shows the song, its key and the tempo (typed there, or slid there: its metronome swaps the box for a slider, `settings.tempoSlide`; or the Time card's slider and Tap),
  always in view except on the Monitor. The sidebar's cards: Drill, Changes, Time (feel, choruses, loop, walking bass, Stop & go,
  timing), Reharm (approach chords, 13 → alt), Auto-play. The Progression bar over the chart has Shapes, Range (a click turns the
  piano's handles on; ▾ picks a preset: Comping's ranges, Lines' graded-from) and Suggest. The Piano card keeps Targets alone.
  Hand span is the player's own: Settings › My hands. The range's selects (`compRange`, `compLo`/`compHi`, `split`, `runSplit`/`runTop`)
  stay in the DOM, hidden, as the sources the wizard, lessons and What's graded drive.
