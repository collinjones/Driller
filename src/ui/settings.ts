// User settings, persisted in localStorage.
import { DIALS, type Dial } from '../core/think';
import { LEAD_VOICES, type LeadVoice } from '../engine/audio';
import { FEELS, type Feel } from '../core/backing';
import { drumStyleFor, isDrumStyle, type DrumStyle } from '../core/drums';
import { EXERCISES } from '../core/exercises';
import { isScaleMode, type ScaleMode } from '../core/chordId';
import { DEFAULT_RHYTHM, isRhythm } from '../core/compRhythms';
import { customId, parseRhythms, type CustomRhythm } from '../core/customRhythms';
import { parseSpecs, type VoicingSpec } from '../core/customVoicings';
import { parseFormPicks, type FormPicks } from '../core/formPicks';
import { ALL_DEVICES, evenMix, mixOf, type Mix } from '../core/licks';
import { getSoloStyle, isStyle, type StyleId } from '../core/soloStyles';
import { isAltColour, isApproach, isDomSub, isSplitAt, isTensionWhich, type AltColour, type Approach, type DomSub, type SplitAt, type TensionWhich } from '../core/reharm';
import { parseChecks, parseProgress, type LessonProgress } from '../core/lessons';
import { parsePaths, type PathStore } from '../core/songPath';
import { parseProgressions, type SavedProgression } from '../core/progressions';
import { parseLog, parseRoutine, type PracticeLog, type Routine } from '../core/routine';
import { isInstrument, toolFor, TOOLS, type InstrumentId, type Tool } from '../core/instrument';
import { isWalkDrill, SKIP_AT, WALK_MOVES, type SkipAt } from '../core/walking';
import { etudeKey, parseEtudes, STARTER_ETUDE, type Etude } from '../core/etudes';
import { isRunDrill, type Turn } from '../core/runs';
import { isSoloDrill, SOLO_DRILLS } from '../core/solo';
import { BREATHS, DEFAULT_STITCH_STYLE, fitModeOf, WORDS, type Breath, type StitchStyle, type Word } from '../core/stitch';
import { LANDINGS, LICK_SORTS, lickCategory, type Landing, type LickFilter, type LickSort } from '../core/lickBook';
import { ERAS, TEMPO_BANDS } from '../core/wjdSolos';
import { parsePicks, type ScalePicks } from '../core/scales';
import { BENDS, bendableRules, drillBaseId, getVoicingDrill, isRuleMode, isStrictness, isVoicingDrill, MIN_RANGE_SPAN, MIN_WIDE_SPAN, WIDE_LIMITS, type Bend, type Reach, type RuleMode, type RuleModes, type Strictness } from '../core/voicings';

export type Mode = Tool;
/** Lines' sub-tabs: target-note lines (guide tones, chord tones), right-hand runs through the scales, or an invented solo. */
export type LineKind = 'targets' | 'runs' | 'solo';
/** Where the invented solo comes from: made up by rule (core/solo), or stitched from real bars (core/stitch). */
export type SoloSource = 'invented' | 'real';

export interface Settings {
  instrument: InstrumentId; // what the player sheds on: decides which tabs exist (core/instrument)
  instTabs: Partial<Record<InstrumentId, Mode>>; // the tab last open on each instrument
  mode: Mode; // which tab is open
  exercise: string; // the active drill (the open tab's)
  lineDrill: string; // last drill used on each tab: Lines · Targets
  lineRun: string; // Lines · Runs: the right hand's run, alone
  lineKind: LineKind; // which Lines sub-tab is open
  walkDrill: string; // Walking (bass): the walking drill (core/walking)
  walkMix: string[] | null; // Walking · Mixed patterns: the moves it draws on (null: all; []: none, no line)
  walkSeed: number; // ...and which arrangement of them (the dice)
  walkMixSkip: SkipAt; // ...and Mixed patterns' skips (default: by the dice)
  walkSkip: SkipAt; // Walking · the skip drills: the beat whose "and" the skip falls on, or 'each' bar by the dice
  compDrill: string; // Comping · left hand
  wideDrill: string; // Comping · two hands
  compHands: Reach; // which Comping sub-tab is open
  compEtudes: boolean; // Comping · Exercises is open, over the sub-tab `compHands` goes back to
  etude: string; // the exercise open there (its id)
  etudeKey: string; // and the major key it's played in
  runDrill: string; // Hands together · Runs: the right hand's run
  togetherLine: string; // Hands together · Targets: the right hand's target-note drill
  togetherKind: LineKind; // which Hands together sub-tab is open (the right hand's: targets, a run, the solo)
  togetherLh: string; // Hands together: the left hand's voicing drill (a left-hand Comping drill)
  runTurn: Turn; // (runs, in Lines and Together) the run turns at the range's edges only, or at every new chord too
  runStart: 'up' | 'down'; // which way the run sets off
  runNotes: 'eighths' | 'quarters';
  runSplit: number; // runs: the left hand plays below this note (Lines: free, not graded), the right hand runs from it up
  runTop: number; // ...up to this note, where it turns around
  soloMix: Mix; // Lines · Invented solo: how strongly it uses each device of its vocabulary (0 = off)
  soloSeed: number; // which solo (the dice pick another)
  soloStyle: StyleId; // whose manner it's in: picking one sets soloMix to its mix
  soloEach: 'same' | 'new'; // every chorus the same solo (to learn it), or a new one
  soloSource: SoloSource; // Lines · Invented solo: made up by rule, or from real bars of jazz solos
  /** A chart that comes with its WJD solo (`SavedProgression.wjd`): play that solo ('solo') or a stitched one. */
  soloTake: 'solo' | 'stitched';
  /** Lines · Licks (the solo tab's other face: `lineKind` stays 'solo'): real phrases sorted by the chords under them. */
  soloLicks: boolean;
  /** Licks: the chord pattern picked (core/lickBook `LICK_CATEGORIES`; '' every pattern), the filters, the order, the progression a lick opens in. */
  lickCat: string;
  lickFilter: LickFilter;
  lickSort: LickSort;
  lickProg: string;
  /** A real solo's swing (core/soloSwing): 0 as played, -1 straight eighths, 1 as much as players swing at the tempo (the default). */
  soloSwing: number;
  /** 2 once soloSwing's default became full swing: a setting stored before then (0, the old default) moves to it once. */
  soloSwingV?: number;
  /** A real solo's timing (core/soloSwing): 0 as played, 1 tight on the band's beat. */
  soloTight: number;
  soloReal: StitchStyle; // ...from real bars: the words favoured or avoided, whose bars, language, busy, phrase, run
  /** The settings the solo was made with (the dice made it): it's made from these, not the live ones, till the dice again. */
  soloGen: SoloGen | null;
  /** The solo's locked cells (a locked piece's), for the chart and choruses `sig` names: the dice keeps them. */
  soloLocks: { sig: string; cells: number[] } | null;
  /** Hands together: the player's own scale for a chart position, by progression ('251-long', 'saved:…', 'custom'). */
  scalePicks: Record<string, ScalePicks>; // (shared by every run and the invented solo)
  /** Comping and Together's left hand: the player's A/B form for a chart position, by progression (core/formPicks). */
  formPicks: Record<string, FormPicks>;
  preset: string; // built-in preset id, 'saved:<id>' (the player's own) or 'custom'
  key: string; // 'all' | 'default' | key name
  customChart: string;
  customKey: string; // the key Custom is written in ('' = guessed from its chords)
  customPlay: string; // the key to Practice Custom in: 'default' (as written), 'all' or a key
  tempo: number;
  choruses: string; // '1' | '2' | '4' | '8' | 'inf'
  /** A section to loop: bars from–to (0-based, inclusive) of the chart played, for one progression (null = whole chart). */
  loop: { prog: string; from: number; to: number } | null;
  cal: number; // ms
  split: number; // Lines: grade only notes at/above this MIDI note, so the left hand can comp (0 = off)
  compLo: number; // Comping: the left-hand range (MIDI, inclusive). Notes above it are the right hand.
  compHi: number;
  wideLo: number; // Comping · two hands: the range two-hand voicings are graded in (MIDI, inclusive)
  wideHi: number;
  handSpan: number; // Comping · left hand: the widest voicing the hand plays (semitones)
  hints: boolean;
  suggest: 'smoothest' | 'plan'; // Comping: the best-sounding plan a few chords ahead, or the smoothest move (what's graded)
  walking: boolean; // swing only
  stopGo: boolean; // Comping: the band waits at each new chord until you've voiced it
  showRoot: boolean; // the piano: every key with the current chord's root marked
  songPath: boolean; // the Path card (core/songPath) is open under the chart
  chartShapes: boolean; // Comping and Together: each chord's suggested voicing drawn under it on the chart
  /** A phone: the main cards folded to their names (`data-fold` keys: prog, chord, feedback, inst, …). */
  foldedCards: string[];
  /** The main cards top to bottom, by the same keys (dragged by their grips); empty: the default order. */
  cardOrder: string[];
  chartBig: boolean; // a phone: the progression two bars to a row, as large as on a wide screen (the magnifier); off: four, smaller
  chartScales: boolean; // every tab: each chord's scale (mode) under it on the chart, clicked to see its notes or pick another (Runs always shows them)
  chartThink: boolean; // every tab: under each chord, the shape to think of over it and where it starts (core/think)
  thinkDial: Dial; // Think: how far out its scales go (core/think DIALS); Think only, but 'darkest' also swaps chords in the chart as played (app.darkOn)
  chartStitches: boolean; // Lines · Invented solo from real bars: where its pieces come from, a ribbon under the bars
  scoreWords: boolean; // Lines · Invented solo: the jazz words bracketed under the notes on the score
  scoreTab: boolean; // Walking: the bass line as tab (a line per string, fret numbers) instead of on a staff
  /** Each voicing drill's own say on its bendable rules (root, shape, form, alter): dial, keep or free, by drill id (missing: dial). */
  ruleModes: Record<string, RuleModes>;
  /** How firmly each voicing drill's preference rules hold, by the drill's own id (missing: Strict). */
  strictness: Record<string, Strictness>;
  tension: boolean; // Comping: resolving dominants split in two, natural (13) then altered
  tensionOver: boolean; // 13 → alt: the picked colour replaces a dominant's written colours too
  tensionAlt: AltColour; // 13 → alt: what a plain dominant's altered half is called
  tensionAt: SplitAt; // 13 → alt: where the altered half starts
  tensionWhich: TensionWhich; // 13 → alt: resolving dominants only, or every one
  approach: Approach; // Comping: an approach chord on the last beat before each new chord
  secondary: boolean; // Reharm › Substitute: a chord going down a 5th turns dominant
  domSub: DomSub; // Reharm › Substitute: a resolving V as written, its tritone sub, or the backdoor ♭VII7
  minorIv: boolean; // Reharm › Substitute: IV then iv, going home
  sus: boolean; // Reharm › Color: a resolving V's sus first (its ii becomes the sus)
  autoPlay: boolean; // Comping: the app plays the suggested voicings and the player listens
  autoLines: boolean; // Lines: the app plays the line
  autoWalk: boolean; // Walking: the app walks the line on the band's bass
  autoTogether: boolean; // Hands together: the app plays the run and the voicings
  autoOctave: boolean; // Auto-play sounds (and lights) an octave up; it is graded as written
  tempoSlide: boolean; // the header's tempo pill as a slider (the metronome toggles it), not a box to type in
  autoRhythm: string; // the rhythm auto-play comps in: a built-in id, or 'custom:<id>' (the player's own)
  bandRhythm: string; // the band's piano's rhythm (Play, Lines), the same kind of value; 'mixed' turns bossa in a Brazilian feel
  feel: Feel; // the band's groove
  /** The drummer's style in each feel (core/drums). */
  drums: Record<Feel, DrumStyle>;
  /** The drums' swing: where the swung eighth falls in the beat, 0.5 (even) to 0.75 (dotted eighth and sixteenth). */
  drumSwing: number;
  spaceKey: 'pause' | 'stop'; // what Space does while playing (it always starts)
  midiOut: string; // MIDI output id to play on ('' = none: the built-in synth plays)
  midiOutMine: boolean; // send the player's own notes there (instead of "My notes")
  midiOutAuto: boolean; // send Auto-play's voicings there (instead of the built-in piano)
  midiOutVel: number; // Auto-play's MIDI velocity at full strength (1-127); its accents scale it
  monKey: number; // Monitor: the key's tonic (pitch class), -1 = none
  monMode: ScaleMode; // Monitor: the key's mode
  monHold: boolean; // Monitor: the last chord stays up after the keys are let go
  monStaff: boolean; // Monitor (piano): the notes held on a grand staff
  monRootless: boolean; // Monitor: voicings are heard as rootless (named for the root they imply) first
  monCsSym: string; // Monitor: the chord whose scales the reference lists (a chord symbol, 'G7')
  audioIn: boolean; // bass and guitar: notes come from an audio input (pitch read), and the tuner runs
  audioDevice: string; // which audio input ('' = the default)
  audioGate: number; // the input's silence level, dBFS (lower = more sensitive)
  fretShow: 'box' | 'neck' | 'off'; // bass and guitar: the key's scale in one position box, over the whole neck, or not at all
  fretSame: 'all' | 'one'; // bass and guitar: a played note lights every place it can be played, or only where a hand would likely play it
  walkSame: 'all' | 'one'; // Walking on a neck: the same, its own (One there shows nothing at the note's other places)
  walkScale: 'off' | 'box' | 'neck'; // Walking on a neck: the chord being played's scale, by degree: in a box where the line is, over the whole neck, or not
  walkNotes: 'all' | 'phrase'; // Walking on a neck, with Scale on: every note of the scale, or only the phrase's own (its outside notes marked)
  walkAhead: boolean; // Walking on a neck: the line's next note, ringed where it's planned
  fretPitch: 'snap' | 'heard'; // bass and guitar: a note heard lights on its fret, or where its pitch falls (between frets as far as it's off)
  fretWidth: number; // how many frets the box spans (BOX_MIN–BOX_MAX)
  fretBox: number; // where the box is: its first fret (-1 = the tonic's own box); a new key or scale keeps the box nearest it
  openSecs: string[]; // sidebar sections left open
  sideFolded: boolean; // the sidebar compacted to its icons when not playing (playing always compacts it)
  vBass: number;
  vComp: number;
  vDrums: number;
  vMe: number;
  vLead: number; // the melody: Auto-play's line, a generated or real solo
  /** The melody's sound: the piano, or a horn. */
  leadVoice: LeadVoice;
  vLeadVerb: number; // the melody's reverb, 0 (dry) to 1
}

/** How far off the beat a graded note may land and still count, in ms (once a setting, Timing; now fixed). */
export const TIMING_MS = 100;

export const DEFAULTS: Settings = {
  instrument: 'piano', instTabs: {}, mode: 'play', exercise: 'guide-half', lineDrill: 'guide-half', lineRun: 'run-scale', lineKind: 'targets', walkDrill: 'walk-135a', walkMix: null, walkSeed: 1, walkSkip: 2, walkMixSkip: 'each', compDrill: 'lh-guide-pairs', wideDrill: 'wide-drop2', compHands: 'left', compEtudes: false, etude: 'inside-outside', etudeKey: 'C', runDrill: 'run-scale', togetherLine: 'guide-half', togetherKind: 'runs', togetherLh: 'lh-guide-pairs', runTurn: 'change', runStart: 'up', runNotes: 'eighths', runSplit: 62, runTop: 86, soloMix: getSoloStyle('mix').mix, soloSeed: 1, soloStyle: 'mix', soloEach: 'same', soloSource: 'real', soloTake: 'solo', soloLicks: false, lickCat: '251', lickFilter: {}, lickSort: 'shared', lickProg: '', soloSwing: 1, soloSwingV: 2, soloTight: 0, soloReal: DEFAULT_STITCH_STYLE, soloGen: null, soloLocks: null, scalePicks: {}, formPicks: {}, preset: '251-long', key: 'all', customChart: '', customKey: '', customPlay: 'default', tempo: 100, choruses: '1', loop: null,
  cal: 0, split: 0, compLo: 46, compHi: 72, wideLo: 45, wideHi: 84, handSpan: 14, hints: true, suggest: 'plan', walking: true, stopGo: false, showRoot: true, songPath: false, chartShapes: true, chartBig: false, foldedCards: [], cardOrder: [], chartScales: true, chartThink: false, thinkDial: 'mine', chartStitches: true, scoreWords: true, scoreTab: false, ruleModes: {}, strictness: {}, tension: false, tensionOver: false, tensionAlt: 'alt', tensionAt: 'half', tensionWhich: 'resolving', approach: 'off', secondary: false, domSub: 'off', minorIv: false, sus: false, autoPlay: true, autoLines: true, autoWalk: true, autoTogether: true, autoOctave: false, tempoSlide: false, autoRhythm: DEFAULT_RHYTHM, bandRhythm: 'mixed', feel: 'swing', drums: { swing: 'sticks', brazilian: 'bossa' }, drumSwing: 2 / 3, spaceKey: 'pause', midiOut: '', midiOutMine: true, midiOutAuto: true, midiOutVel: 70, monKey: -1, monMode: 'major', monHold: true, monStaff: true, monRootless: false, monCsSym: 'G7', audioIn: false, audioDevice: '', audioGate: -48, fretShow: 'box', fretPitch: 'snap', fretSame: 'all', walkSame: 'one', walkScale: 'off', walkNotes: 'all', walkAhead: false, fretWidth: 5, fretBox: -1, openSecs: ['monitor', 'drill'], sideFolded: false, vBass: 0.5, vComp: 0.5, vDrums: 0.5, vMe: 0.5, vLead: 0.5, leadVoice: 'piano', vLeadVerb: 0.25,
};

const KEY = 'driller-settings';
const OLD_KEY = 'ta-settings'; // from when the app was called Theory Assessor

/**
 * The app was called Toolshed: its stored data (settings, progressions, rhythms, voicings, lessons, routine, log) moves
 * to the Driller keys once, before anything loads. A key already set under the new name is left as it is.
 */
export function migrateStorage(store: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'> = localStorage): void {
  try {
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k?.startsWith('toolshed-'));
    for (const key of keys) {
      const next = 'driller-' + key.slice('toolshed-'.length);
      const value = store.getItem(key);
      if (store.getItem(next) === null && value !== null) store.setItem(next, value);
      store.removeItem(key);
    }
  } catch { /* storage unavailable: nothing to move */ }
}

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY) ?? '{}') as Partial<Settings>;
    const s = { ...DEFAULTS, ...raw };
    delete (s as { tol?: unknown }).tol; // Timing is fixed now (TIMING_MS)
    s.split = +s.split || 0; // older versions stored this as a string
    if (raw.mode === undefined && raw.exercise) { // from before the tabs: open the tab of the last drill used
      if (isVoicingDrill(raw.exercise)) { s.mode = 'comping'; s.compDrill = raw.exercise; } else s.lineDrill = raw.exercise;
    }
    if (s.compDrill === 'lh-shells') s.compDrill = 'lh-shells-3'; // shells split into 2- and 3-note drills
    // drills of the other hand count (from before the sub-tabs): move them to their own sub-tab
    if (isVoicingDrill(s.compDrill) && getVoicingDrill(s.compDrill).reach === 'wide') {
      s.wideDrill = s.compDrill; s.compDrill = DEFAULTS.compDrill; s.compHands = 'wide';
    }
    if (!isVoicingDrill(s.compDrill) || getVoicingDrill(s.compDrill).reach !== 'left') s.compDrill = DEFAULTS.compDrill;
    if (!isVoicingDrill(s.wideDrill) || getVoicingDrill(s.wideDrill).reach !== 'wide') s.wideDrill = DEFAULTS.wideDrill;
    if (s.compHands !== 'wide') s.compHands = 'left';
    s.compEtudes = s.compEtudes === true;
    s.etudeKey = etudeKey(s.etudeKey);
    if (!(+s.wideLo >= WIDE_LIMITS.lo && +s.wideHi <= WIDE_LIMITS.hi && s.wideHi - s.wideLo >= MIN_WIDE_SPAN)) { s.wideLo = DEFAULTS.wideLo; s.wideHi = DEFAULTS.wideHi; }
    if (!(TOOLS as readonly string[]).includes(s.mode)) s.mode = 'lines';
    if (!isWalkDrill(s.walkDrill) || s.walkDrill.includes('~')) s.walkDrill = DEFAULTS.walkDrill;
    s.walkMix = Array.isArray(s.walkMix) ? s.walkMix.filter((m) => WALK_MOVES.some((x) => x.id === m)) : null;
    // [] is kept: every technique cleared, no line till one is picked
    if (!(Number.isInteger(s.walkSeed) && s.walkSeed > 0)) s.walkSeed = 1;
    if (!SKIP_AT.includes(s.walkSkip)) s.walkSkip = 2;
    if (!SKIP_AT.includes(s.walkMixSkip)) s.walkMixSkip = 'each';
    if (!isInstrument(s.instrument)) s.instrument = 'piano';
    s.instTabs = parseInstTabs(s.instTabs);
    s.mode = toolFor(s.instrument, s.mode);
    // every visit lands on Piano · Play; the tab left open is remembered for its instrument
    s.instTabs = { ...s.instTabs, [s.instrument]: s.mode };
    s.instrument = 'piano';
    s.mode = 'play';
    if (!isRunDrill(s.runDrill)) s.runDrill = DEFAULTS.runDrill;
    if (!isRunDrill(s.lineRun)) s.lineRun = DEFAULTS.lineRun;
    if (isSoloDrill(s.lineDrill)) { // the solo was a Targets drill before it had its own tab
      if (s.lineKind === 'targets') s.lineKind = 'solo';
      s.lineDrill = DEFAULTS.lineDrill;
    }
    if (s.lineKind !== 'runs' && s.lineKind !== 'solo') s.lineKind = 'targets';
    if (s.togetherKind !== 'targets' && s.togetherKind !== 'solo') s.togetherKind = 'runs';
    if (typeof s.togetherLine !== 'string' || !Object.hasOwn(EXERCISES, s.togetherLine)) s.togetherLine = DEFAULTS.togetherLine;
    if (typeof s.lineDrill !== 'string' || !Object.hasOwn(EXERCISES, s.lineDrill)) s.lineDrill = DEFAULTS.lineDrill;
    if (!isVoicingDrill(s.togetherLh) || getVoicingDrill(s.togetherLh).reach !== 'left') s.togetherLh = DEFAULTS.togetherLh;
    if (s.runTurn !== 'edges') s.runTurn = 'change';
    if (s.runStart !== 'down') s.runStart = 'up';
    if (s.runNotes !== 'quarters') s.runNotes = 'eighths';
    if (!RUN_SPLITS.includes(+s.runSplit)) s.runSplit = DEFAULTS.runSplit;
    if (!RUN_TOPS.includes(+s.runTop)) s.runTop = DEFAULTS.runTop;
    s.scalePicks = parsePicks(s.scalePicks);
    s.formPicks = parseFormPicks(s.formPicks);
    s.ruleModes = parseRuleModes(s.ruleModes, (raw as { rootOk?: unknown }).rootOk === true, [s.compDrill, s.wideDrill, s.togetherLh]);
    delete (s as { rootOk?: unknown }).rootOk;
    s.strictness = Object.fromEntries(Object.entries(s.strictness && typeof s.strictness === 'object' ? s.strictness : {}).filter(([, v]) => isStrictness(v) && v !== 'strict')) as Record<string, Strictness>;
    // the mix, each strength 0-1 (from before strengths: the devices that were on, at half strength)
    const old = (raw as { soloDevices?: unknown }).soloDevices;
    const given = raw.soloMix && typeof raw.soloMix === 'object' ? raw.soloMix as Partial<Record<string, unknown>> : null;
    // a device added since it was stored takes its strength from the style picked
    const styleMix = getSoloStyle(isStyle(s.soloStyle) ? s.soloStyle : 'mix').mix;
    s.soloMix = given ? mixOf(Object.fromEntries(ALL_DEVICES.map((d) => [d, given[d] === undefined ? styleMix[d] : +(given[d] as number) || 0])))
      : Array.isArray(old) ? evenMix(ALL_DEVICES.filter((d) => old.includes(d))) : getSoloStyle('mix').mix;
    delete (s as { soloDevices?: unknown }).soloDevices;
    s.soloSeed = Number.isInteger(s.soloSeed) && s.soloSeed > 0 ? s.soloSeed : 1;
    if (s.soloEach !== 'new') s.soloEach = 'same';
    if (!isStyle(s.soloStyle)) s.soloStyle = 'mix';
    s.soloSource = 'real'; // the solo is always built from real bars (the made-up one has no switch any more)
    if (s.soloTake !== 'stitched') s.soloTake = 'solo';
    s.soloLicks = s.soloLicks === true;
    if (s.lickCat !== '' && !lickCategory(s.lickCat)) s.lickCat = DEFAULTS.lickCat; // '': every pattern
    s.lickFilter = parseLickFilter(s.lickFilter);
    if (!LICK_SORTS.some(([v]) => v === s.lickSort)) s.lickSort = DEFAULTS.lickSort;
    if (typeof s.lickProg !== 'string') s.lickProg = '';
    s.soloReal = parseStitchStyle(s.soloReal);
    if (!FEELS.some((f) => f.id === s.feel)) s.feel = DEFAULTS.feel;
    const dr = (s.drums ?? {}) as Partial<Record<Feel, unknown>>;
    s.drums = Object.fromEntries(FEELS.map((f) => [f.id, drumStyleFor(f.id, isDrumStyle(dr[f.id]) ? dr[f.id] as DrumStyle : undefined)])) as Record<Feel, DrumStyle>;
    s.drumSwing = Number.isFinite(+s.drumSwing) ? Math.max(0.5, Math.min(0.75, +s.drumSwing)) : DEFAULTS.drumSwing;
    if (typeof s.autoRhythm !== 'string' || (!isRhythm(s.autoRhythm) && customId(s.autoRhythm) === null)) s.autoRhythm = DEFAULT_RHYTHM;
    if (typeof s.bandRhythm !== 'string' || (!isRhythm(s.bandRhythm) && customId(s.bandRhythm) === null)) s.bandRhythm = 'mixed';
    if (s.spaceKey !== 'stop') s.spaceKey = 'pause';
    s.tension = s.tension === true;
    s.tensionOver = s.tensionOver === true;
    if (!isAltColour(s.tensionAlt)) s.tensionAlt = 'alt';
    if (!isSplitAt(s.tensionAt)) s.tensionAt = 'half';
    if (!isTensionWhich(s.tensionWhich)) s.tensionWhich = 'resolving';
    // Auto-play on unless turned off, in every mode
    s.autoPlay = s.autoPlay !== false;
    s.autoLines = s.autoLines !== false;
    s.autoWalk = s.autoWalk !== false;
    s.autoTogether = s.autoTogether !== false;
    s.tempoSlide = s.tempoSlide === true;
    s.soloSwing = Number.isFinite(+s.soloSwing) ? Math.max(-1, Math.min(1, +s.soloSwing)) : 1;
    if (s.soloSwingV !== 2) { if (s.soloSwing === 0) s.soloSwing = 1; s.soloSwingV = 2; } // full swing is the default now
    s.soloTight = Number.isFinite(+s.soloTight) ? Math.max(0, Math.min(1, +s.soloTight)) : 0;
    if (!isApproach(s.approach)) s.approach = 'off';
    for (const k of ['secondary', 'minorIv', 'sus'] as const) s[k] = s[k] === true;
    if (!isDomSub(s.domSub)) s.domSub = 'off';
    if (typeof s.midiOut !== 'string') s.midiOut = '';
    s.midiOutVel = Math.max(1, Math.min(127, Math.round(+s.midiOutVel) || DEFAULTS.midiOutVel));
    const lp = s.loop as Partial<NonNullable<Settings['loop']>> | null;
    s.loop = lp && typeof lp.prog === 'string' && Number.isInteger(lp.from) && Number.isInteger(lp.to) && lp.from! >= 0 && lp.to! >= lp.from!
      ? { prog: lp.prog, from: lp.from!, to: lp.to! } : null;
    s.monKey = Number.isInteger(s.monKey) && s.monKey >= -1 && s.monKey < 12 ? s.monKey : -1;
    if (!isScaleMode(s.monMode)) s.monMode = 'major';
    s.monHold = s.monHold !== false;
    s.songPath = s.songPath === true;
    s.monStaff = s.monStaff !== false;
    s.monRootless = s.monRootless === true;
    if (typeof s.monCsSym !== 'string' || !s.monCsSym.trim()) s.monCsSym = DEFAULTS.monCsSym;
    s.chartScales = s.chartScales !== false;
    s.chartThink = s.chartThink === true;
    if (!DIALS.some((d) => d.id === s.thinkDial)) s.thinkDial = 'mine';
    s.showRoot = s.showRoot !== false;
    s.chartBig = s.chartBig === true;
    if (!LEAD_VOICES.some((v) => v.id === s.leadVoice)) s.leadVoice = 'piano';
    s.cardOrder = Array.isArray(s.cardOrder) ? s.cardOrder.filter((k): k is string => typeof k === 'string').slice(0, 20) : [];
    s.foldedCards = Array.isArray(s.foldedCards) ? s.foldedCards.filter((k): k is string => typeof k === 'string').slice(0, 20) : [];
    s.audioIn = s.audioIn === true;
    if (typeof s.audioDevice !== 'string') s.audioDevice = '';
    s.audioGate = Number.isFinite(+s.audioGate) ? Math.max(-72, Math.min(-18, Math.round(+s.audioGate))) : -48;
    if (s.fretShow !== 'neck' && s.fretShow !== 'off') s.fretShow = 'box';
    if (s.fretPitch !== 'heard') s.fretPitch = 'snap';
    if (s.fretSame !== 'one') s.fretSame = 'all';
    if (s.walkSame !== 'all') s.walkSame = 'one';
    if (s.walkScale !== 'box' && s.walkScale !== 'neck') s.walkScale = 'off';
    if (s.walkNotes !== 'phrase') s.walkNotes = 'all';
    s.walkAhead = s.walkAhead === true;
    s.fretWidth = Number.isInteger(s.fretWidth) && s.fretWidth >= 4 && s.fretWidth <= 12 ? s.fretWidth : 5;
    s.fretBox = Number.isInteger(s.fretBox) && s.fretBox >= -1 && s.fretBox <= 30 ? s.fretBox : -1;
    if (!Array.isArray(s.openSecs)) s.openSecs = [...DEFAULTS.openSecs];
    s.sideFolded = s.sideFolded === true;
    s.soloGen = parseSoloGen(raw.soloGen, s);
    s.soloLocks = parseLocks(raw.soloLocks);
    s.exercise = activeDrill(s);
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

function parseInstTabs(raw: unknown): Settings['instTabs'] {
  const out: Settings['instTabs'] = {};
  if (raw && typeof raw === 'object') {
    for (const [id, m] of Object.entries(raw)) if (isInstrument(id) && typeof m === 'string') out[id] = toolFor(id, m as Mode);
  }
  return out;
}

/** Switch instrument: the tab open now is remembered for the old one, and the new one opens on its own last tab (or its home). */
export function switchInstrument(s: Pick<Settings, 'instrument' | 'instTabs' | 'mode'>, id: InstrumentId): void {
  s.instTabs = { ...s.instTabs, [s.instrument]: s.mode };
  s.instrument = id;
  s.mode = toolFor(id, s.instTabs[id]);
}

/** The drill of the open tab (and its open sub-tab). Hands together: the right hand's (the left hand's is `togetherLh`). */
export function activeDrill(s: Settings): string {
  if (s.mode === 'walking') return s.walkDrill;
  if (s.mode === 'together') return s.togetherKind === 'runs' ? s.runDrill : s.togetherKind === 'solo' ? SOLO_DRILLS[0].id : s.togetherLine;
  if (s.mode !== 'comping') return s.lineKind === 'runs' ? s.lineRun : s.lineKind === 'solo' ? SOLO_DRILLS[0].id : s.lineDrill;
  return s.compHands === 'wide' ? s.wideDrill : s.compDrill;
}

/** The open sub-tab of Lines, or of Hands together (the right hand's: targets, a run, the solo). */
export const lineKindOf = (s: Settings): LineKind => (s.mode === 'together' ? s.togetherKind : s.lineKind);

/** Is the right hand running scales: Lines · Runs (the right hand alone), or Hands together · Runs? */
export const runsOn = (s: Settings): boolean => (s.mode === 'together' || s.mode === 'lines') && lineKindOf(s) === 'runs';

/** Is the generated solo open: Lines · Solo, or Hands together · Solo (over the left hand's voicings)? */
export const soloOn = (s: Settings): boolean => (s.mode === 'together' || s.mode === 'lines') && lineKindOf(s) === 'solo';

/** Is Comping · Exercises open: one of the player's two-handed exercises, which brings its own chart? */
export const etudeOn = (s: Settings): boolean => s.mode === 'comping' && s.compEtudes;

/** Is Lines · Licks open (the solo tab's other face: real phrases sorted by their chords)? */
export const licksOn = (s: Settings): boolean => s.mode === 'lines' && s.lineKind === 'solo' && s.soloLicks;

/** Auto-play is set for each tab apart: is it on in the open one? */
export function autoOn(s: Settings): boolean {
  return s.mode === 'lines' ? s.autoLines : s.mode === 'walking' ? s.autoWalk : s.mode === 'together' ? s.autoTogether : s.autoPlay;
}
export function setAutoOn(s: Settings, on: boolean): void {
  if (s.mode === 'lines') s.autoLines = on; else if (s.mode === 'walking') s.autoWalk = on; else if (s.mode === 'together') s.autoTogether = on; else s.autoPlay = on;
}

/** Hands together: where the left hand stops and the right hand's run starts (MIDI), and the run's top. */
export const RUN_SPLITS = [55, 57, 59, 60, 62, 64, 65, 67]; // every white key, G3..G4
export const RUN_TOPS = [79, 81, 83, 84, 86, 88, 89, 91, 93, 95, 96]; // every white key, G5..C7
/** Hands together: the lowest note of the left hand's range (it ends just below the split), reaching down as far as it needs to. */
export const togetherLhLo = (s: Settings): number => Math.min(s.compLo, s.runSplit - 1 - MIN_RANGE_SPAN);

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const chorusCount = (s: Settings): number => (s.choruses === 'inf' ? Infinity : +s.choruses);

const PROG_KEY = 'driller-progressions';

/** The player's saved progressions, kept apart from the settings so a settings reset never loses them. */
export function loadProgressions(): SavedProgression[] {
  try {
    return parseProgressions(JSON.parse(localStorage.getItem(PROG_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

export function saveProgressions(list: readonly SavedProgression[]): void {
  localStorage.setItem(PROG_KEY, JSON.stringify(list));
}

const RHYTHM_KEY = 'driller-rhythms';

/** The player's own Auto-play rhythms, kept apart from the settings like the progressions. */
export function loadRhythms(): CustomRhythm[] {
  try {
    return parseRhythms(JSON.parse(localStorage.getItem(RHYTHM_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

export function saveRhythms(list: readonly CustomRhythm[]): void {
  localStorage.setItem(RHYTHM_KEY, JSON.stringify(list));
}

const ETUDE_KEY = 'driller-etudes';

/** The player's two-handed exercises, kept apart from the settings like the rhythms; there is always one. */
export function loadEtudes(): Etude[] {
  try {
    const list = parseEtudes(JSON.parse(localStorage.getItem(ETUDE_KEY) ?? 'null'));
    return list.length ? list : [STARTER_ETUDE];
  } catch {
    return [STARTER_ETUDE];
  }
}

export function saveEtudes(list: readonly Etude[]): void {
  localStorage.setItem(ETUDE_KEY, JSON.stringify(list));
}

const VOICING_KEY = 'driller-voicings';

/**
 * The player's own voicing rules, kept apart from the settings like the rhythms. Register them (as drills) before
 * loading the settings, which check that the drills they name exist.
 */
export function loadVoicingSpecs(): VoicingSpec[] {
  try {
    return parseSpecs(JSON.parse(localStorage.getItem(VOICING_KEY) ?? '[]'));
  } catch {
    return [];
  }
}

export function saveVoicingSpecs(list: readonly VoicingSpec[]): void {
  localStorage.setItem(VOICING_KEY, JSON.stringify(list));
}

// Lessons and the practice routine: kept apart from the settings, like the progressions, so a reset never loses them.
const LESSON_KEY = 'driller-lessons';
const CHECKS_KEY = 'driller-lesson-checks';
const ROUTINE_KEY = 'driller-routine';
const LOG_KEY = 'driller-practice-log';
const PATHS_KEY = 'driller-song-paths';

const loadJson = <T>(key: string, parse: (raw: unknown) => T, fallback: unknown): T => {
  try { return parse(JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback); } catch { return parse(fallback); }
};

export const loadLessonProgress = (): LessonProgress => loadJson(LESSON_KEY, parseProgress, {});
export const saveLessonProgress = (p: LessonProgress): void => localStorage.setItem(LESSON_KEY, JSON.stringify(p));
export const loadLessonChecks = (): string[] => loadJson(CHECKS_KEY, parseChecks, []);
export const saveLessonChecks = (c: readonly string[]): void => localStorage.setItem(CHECKS_KEY, JSON.stringify(c));
export const loadRoutine = (): Routine => loadJson(ROUTINE_KEY, parseRoutine, null);
export const saveRoutine = (r: Routine): void => localStorage.setItem(ROUTINE_KEY, JSON.stringify(r));
export const loadPaths = (): PathStore => loadJson(PATHS_KEY, parsePaths, {});
export const savePaths = (p: PathStore): void => localStorage.setItem(PATHS_KEY, JSON.stringify(p));
export const loadPracticeLog = (): PracticeLog => loadJson(LOG_KEY, parseLog, {});
export const savePracticeLog = (l: PracticeLog): void => localStorage.setItem(LOG_KEY, JSON.stringify(l));

/** How firmly a voicing drill's preference rules hold for the player (kept per drill). */
export const strictnessFor = (s: Pick<Settings, 'strictness'>, drillId: string): Strictness => s.strictness[drillBaseId(drillId)] ?? 'strict';

/** Set a drill's strictness (Strict is the default, so it isn't stored). */
export function setStrictness(s: Pick<Settings, 'strictness'>, drillId: string, level: Strictness): void {
  const id = drillBaseId(drillId);
  if (level === 'strict') delete s.strictness[id]; else s.strictness[id] = level;
}

/** A drill's rule modes, as the player set them (missing: dial). */
export const ruleModesFor = (s: Pick<Settings, 'ruleModes'>, drillId: string): RuleModes => s.ruleModes[drillBaseId(drillId)] ?? {};

/** Set how one of a drill's rules holds ('dial', the default, isn't stored). */
export function setRuleMode(s: Pick<Settings, 'ruleModes'>, drillId: string, rule: Bend, mode: RuleMode): void {
  const id = drillBaseId(drillId);
  const m = { ...s.ruleModes[id] };
  if (mode === 'dial') delete m[rule]; else m[rule] = mode;
  if (Object.keys(m).length) s.ruleModes[id] = m; else delete s.ruleModes[id];
}

/**
 * Stored rule modes, cleaned ('dial', the default, dropped). `rootOk`: from before rule modes, Root OK was on: the
 * drills in use (`inUse`) get their root freed, as it was.
 */
export function parseRuleModes(raw: unknown, rootOk: boolean, inUse: string[]): Record<string, RuleModes> {
  const out: Record<string, RuleModes> = {};
  for (const [id, m] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    const clean = Object.fromEntries(BENDS.filter((k) => isRuleMode((m as RuleModes)?.[k]) && (m as RuleModes)[k] !== 'dial').map((k) => [k, (m as RuleModes)[k]]));
    if (Object.keys(clean).length) out[id] = clean;
  }
  if (rootOk) {
    for (const id of inUse) {
      if (!isVoicingDrill(id) || !bendableRules(id).includes('root')) continue;
      const base = drillBaseId(id);
      out[base] = { ...out[base], root: out[base]?.root ?? 'free' };
    }
  }
  return out;
}

/** A stored stitched-solo style, checked: anything missing or out of range falls back to the default. */
export function parseStitchStyle(raw: unknown): StitchStyle {
  const r = raw && typeof raw === 'object' ? raw as Partial<Record<keyof StitchStyle, unknown>> : {};
  const words = (v: unknown) => (Array.isArray(v) ? WORDS.filter((w) => v.includes(w)) : []);
  const names = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 200) : []);
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);
  const D = DEFAULT_STITCH_STYLE;
  const favour = words(r.favour);
  return {
    favour, avoid: words(r.avoid).filter((w) => !favour.includes(w)), eras: names(r.eras), players: names(r.players),
    language: num(r.language, 0, 1, D.language), run: Math.round(num(r.run, 1, 8, D.run)),
    busy: num(r.busy, 0, 1, D.busy), phrase: Math.round(num(r.phrase, 6, 32, D.phrase)),
    fit: r.fit === undefined ? D.fit : fitModeOf(r.fit),
    breath: BREATHS.includes(r.breath as Breath) ? r.breath as Breath : D.breath,
  };
}

/**
 * What an invented solo is made from, beyond the chart: its vocabulary and style, the dice's seed, the same or a new
 * one each chorus, the range, the chart's scale picks (those of `preset`), and for real bars the stitch style, tempo
 * and choruses. The solo is made from a copy taken when the dice is rolled, so changing these doesn't make another.
 */
export interface SoloGen {
  soloMix: Mix; soloSeed: number; soloStyle: StyleId; soloEach: 'same' | 'new'; soloReal: StitchStyle;
  split: number; tempo: number; choruses: string; preset: string; picks: ScalePicks | null;
  /**
   * Real bars: the cells the roll kept as they were (locked, or left out of a reroll of some pieces), for the chart and
   * choruses `sig` names: [cell, unit, transposition] (core/stitch `StitchOptions.fixed`); and the bars a reroll of
   * some pieces took away (`stale`: dearer, so they come back new).
   */
  fixed: { sig: string; cells: [number, number, number][]; stale?: number[] } | null;
}

/** The live settings a solo would be made from now (the dice's copy). Pure. */
export function soloGenOf(s: Settings): SoloGen {
  return {
    soloMix: { ...s.soloMix }, soloSeed: s.soloSeed, soloStyle: s.soloStyle, soloEach: s.soloEach, soloReal: s.soloReal,
    split: s.split, tempo: s.tempo, choruses: s.choruses, preset: s.preset, picks: s.scalePicks[s.preset] ?? null, fixed: null,
  };
}

/**
 * The stitch style the solo is made with: the dice's copy, but Regular and Fit follow the switch as it is now: they
 * pick the same bars, Fit only moves notes into the scale, so that needs no roll. Breaths too, with the same seed, so
 * Classic and Natural can be heard one against the other on the same solo. Pure.
 */
function genStitch(live: StitchStyle, g: StitchStyle): StitchStyle {
  return { ...g, fit: live.fit, breath: live.breath };
}

/** Fit: the solo's notes follow the chart's scale picks as they are now (its bars stay as rolled). */
export function fitsLive(s: Settings): boolean {
  return s.soloSource === 'real' && s.soloReal.fit === 'fit';
}

/** The settings as the solo is made: the dice's copy over the live ones (the scale picks only for the same chart). Pure. */
export function soloGenView(s: Settings): Settings {
  const g = s.soloGen;
  if (!g) return s;
  const { preset, picks, fixed: _kept, ...rest } = g;
  const scalePicks = { ...s.scalePicks };
  if (preset === s.preset) { if (picks) scalePicks[preset] = picks; else delete scalePicks[preset]; }
  return { ...s, ...rest, soloReal: genStitch(s.soloReal, g.soloReal), scalePicks };
}

/**
 * The settings changed what the solo would be (the dice lights): for the source in use, only what it's made from
 * (real bars: tempo, and choruses when a new one each chorus). The seed changes only with the dice. Pure.
 */
export function soloGenDue(s: Settings): boolean {
  const g = s.soloGen;
  if (!g) return false;
  const now = soloGenOf(s);
  const real = s.soloSource === 'real';
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (!same(now.soloMix, g.soloMix) && !real) return true;
  if (now.soloStyle !== g.soloStyle && !real) return true;
  if (now.soloEach !== g.soloEach || now.split !== g.split) return true;
  if (g.preset === s.preset && !same(now.picks, g.picks) && !fitsLive(s)) return true; // Fit follows a new scale by moving notes
  if (real && (!same(now.soloReal, genStitch(now.soloReal, g.soloReal)) || now.tempo !== g.tempo || (s.soloEach === 'new' && now.choruses !== g.choruses))) return true;
  return false;
}

/** A stored copy, each field checked (a field missing or wrong: the live one). */
export function parseSoloGen(raw: unknown, s: Settings): SoloGen | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Record<keyof SoloGen, unknown>>, live = soloGenOf(s);
  const m = r.soloMix && typeof r.soloMix === 'object' ? r.soloMix as Record<string, unknown> : null;
  return {
    soloMix: m ? mixOf(Object.fromEntries(ALL_DEVICES.map((d) => [d, m[d] === undefined ? live.soloMix[d] : +(m[d] as number) || 0]))) : live.soloMix,
    soloSeed: Number.isInteger(r.soloSeed) && (r.soloSeed as number) > 0 ? r.soloSeed as number : live.soloSeed,
    soloStyle: isStyle(r.soloStyle) ? r.soloStyle : live.soloStyle,
    soloEach: r.soloEach === 'new' || r.soloEach === 'same' ? r.soloEach : live.soloEach,
    soloReal: r.soloReal ? parseStitchStyle(r.soloReal) : live.soloReal,
    split: typeof r.split === 'number' ? r.split : live.split,
    tempo: typeof r.tempo === 'number' ? r.tempo : live.tempo,
    choruses: typeof r.choruses === 'string' ? r.choruses : live.choruses,
    preset: typeof r.preset === 'string' ? r.preset : live.preset,
    picks: r.picks && typeof r.picks === 'object' ? (parsePicks({ x: r.picks }).x ?? null) : null,
    fixed: parseFixed(r.fixed),
  };
}

const isCell = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;

function parseFixed(raw: unknown): SoloGen['fixed'] {
  const r = raw as { sig?: unknown; cells?: unknown } | null;
  if (!r || typeof r.sig !== 'string' || !Array.isArray(r.cells)) return null;
  const cells = r.cells.filter((c): c is [number, number, number] => Array.isArray(c) && c.length === 3 && isCell(c[0]) && isCell(c[1]) && Number.isInteger(c[2]));
  const stale = Array.isArray((r as { stale?: unknown }).stale) ? ((r as { stale: unknown[] }).stale).filter(isCell) : [];
  return cells.length || stale.length ? { sig: r.sig, cells, ...(stale.length > 0 && { stale }) } : null;
}

function parseLocks(raw: unknown): Settings['soloLocks'] {
  const r = raw as { sig?: unknown; cells?: unknown } | null;
  if (!r || typeof r.sig !== 'string' || !Array.isArray(r.cells)) return null;
  const cells = [...new Set(r.cells.filter(isCell))].sort((a, b) => a - b);
  return cells.length ? { sig: r.sig, cells } : null;
}

/** The solo's locked cells, if they're for this chart and choruses (`sig`). Pure. */
export function soloLocked(s: Settings, sig: string): number[] {
  return s.soloLocks?.sig === sig ? s.soloLocks.cells : [];
}

/** The cells the last roll kept and the bars it took away, if they're for this chart and choruses (`sig`). Pure. */
export function soloKept(s: Settings, sig: string): { fixed: [number, number, number][]; stale: number[] } {
  const f = s.soloGen?.fixed;
  return f?.sig === sig ? { fixed: f.cells, stale: f.stale ?? [] } : { fixed: [], stale: [] };
}

/** The Licks filters as stored, tidied: only known words, landings and eras, a tempo band that exists. */
export function parseLickFilter(raw: unknown): LickFilter {
  const f = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const out: LickFilter = {};
  if (Array.isArray(f.words)) { const w = f.words.filter((x): x is Word => (WORDS as readonly string[]).includes(x as string)); if (w.length) out.words = w; }
  if ((LANDINGS as readonly unknown[]).includes(f.landing)) out.landing = f.landing as Landing;
  if ((ERAS as readonly unknown[]).includes(f.era)) out.era = f.era as string;
  if (Number.isInteger(f.tempo) && (f.tempo as number) >= 0 && (f.tempo as number) < TEMPO_BANDS.length) out.tempo = f.tempo as number;
  for (const k of ['performer', 'title', 'instrument'] as const) if (typeof f[k] === 'string' && f[k] && (f[k] as string).length <= 120) out[k] = f[k] as string;
  if (f.bars === 1 || f.bars === 2 || f.bars === 3) out.bars = f.bars;
  return out;
}
