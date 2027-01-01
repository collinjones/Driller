// UI controller: owns settings and the DOM, wires input -> session -> views.
import { pageBars, parseChartText, passBeat, sliceChart, type Chart, type Segment } from '../core/chart';
import { ALT_COLOURS, APPROACHES, darken, DOM_SUBS, hasSubs, passingDims, reharm, SPLIT_ATS, type SubOptions, tensionCue, tensionMatters, tensionReport, type TensionNote } from '../core/reharm';
import { EXERCISES, getExercise } from '../core/exercises';
import { getWalkDrill, isSkipDrill, isWalkDrill, mixHasSkip, mixId, skipId, moveWord, WALK_DRILLS, WALK_GROUPS, WALK_MOVES, WALK_WORDS, walkPhrases, walkSlots, walkWordSpans, type Token, type WalkGroup } from '../core/walking';
import { wordInk } from './wordInk';
import { createAutoWalk, WALK_LO, walkSolo } from '../core/autoLine';
import { getRunDrill, isRunDrill, RUN_DRILLS } from '../core/runs';
import { DEVICES, type Device } from '../core/licks';
import { getSoloStyle, SOLO_STYLES } from '../core/soloStyles';
import { createSolo, getSoloDrill, isSoloDrill, SOLO_DRILLS, soloFromChoruses, type Solo, type SoloNote } from '../core/solo';
import { notateSolo, scorePerLine, wordSpans, type NotationBar } from '../core/notation';
import { drawScore, loadVexFlow, scoreWidth, type ScoreLayout } from './notation';
import { RealBars, REAL_MAX_CHORUSES, soloSig, type PieceMarks, type RealOpts } from './soloReal';
import { LickPanel } from './lickList';
import { lickNotes, type Lick } from '../core/lickBook';
import { ERAS, eraName, filterSortSolos, findSolo, inBand, instrumentName, SOLO_SORTS, soloVoice, soloChartText, soloKeyGuess, TEMPO_BANDS, unitsChartText, type SoloFilter, type SoloSort, type WjdSolo } from '../core/wjdSolos';
import { swingSolo } from '../core/soloSwing';
import { fitWords, movedWords, joinWords, pieceHead, pieceLabel, pieceWords } from './stitchMessages';
import { keepCells, pieceCells, WORDS, type Piece, type Stitched } from '../core/stitch';
import type { SoloEvent } from '../core/soloGrader';
import type { RunEvent } from '../core/runGrader';
import type { EtudeEvent } from '../core/etudeGrader';
import { describeEtude, etudeChart, etudeHits, etudeNotes, putEtude, removeEtude, type Etude, type EtudeHit, type EtudeRules } from '../core/etudes';
import { etudeMessage, etudeStatBlocks, etudeSummary, hitText, NO_ETUDE_STATS } from './etudeMessages';
import { bluesOver, dialChart, DIALS, dialScale, voicedChord, keyRuns, raises, scaleStart, oneScale, waysInto, thinkOf, type Dial, type Think } from '../core/think';
import { dialCard, heardWay, thinkCard, thinkTag, wayKeyboard } from './think';
import { chartScales, getScale, localKey, nextChord, pickScale, scaleLabels, scaleNames, scalesFor, shortName, type KeyContext, type Scale, type ScaleChoice, runScale } from '../core/scales';
import { bassPc, describe, parseChord, spellIn, type Chord } from '../core/chords';
import { midiName, mod, simpleName } from '../core/notes';
import { explainSuggestion, suggestedVoicings } from '../core/autoComp';
import { applyFormPicks, pickForm, writtenIndexes } from '../core/formPicks';
import { chartChanges, nextChordOf, type VoicingEvent, type VoicingGrader, type VoicingSummary } from '../core/voicingGrader';
import { chordStops, stepFrom, stepLine, type ChordStop } from '../core/stepper';
import { defaultSpec, putSpec, removeSpec, specDrill, specDrillId, specIdOf, type VoicingSpec } from '../core/customVoicings';
import { VoicingBuilder } from './voicer';
import { hasPresetSpec, presetNote, presetSpec } from '../core/presetSpecs';
import { allVoicingDrills, drillBaseId, checkVoicing, setCustomDrills, DEFAULT_HAND_SPAN, bendableRules, drillIdFor, type Bend, type RuleMode, type Strictness, drillRange, hintWindow, fixRange, getVoicingDrill, HAND_SPANS, handSpanName, MIN_RANGE_SPAN, MIN_WIDE_SPAN, WIDE_LIMITS, WIDE_RANGE_PRESETS, voicingTriad, voicingForm, formAvailable, LOOKAHEAD, type Level, type Reach, type VoicingDrill, isVoicingDrill, LEVELS, LH_RANGE_PRESETS, type Range } from '../core/voicings';
import { CYCLE_KEYS, ONE_CHORDS, PRESETS, presetChartText } from '../core/presets';
import { chartKeys, chartTextInKey, chordRole, guessKey, keyName, keysOfMode, keyWithTonic, MAJOR_KEYS, MINOR_KEYS, parseKey, type Key, type PlayKey } from '../core/keys';
import { FEELS } from '../core/backing';
import { DRUM_STYLES } from '../core/drums';
import { COMP_RHYTHMS, DEFAULT_RHYTHM, isRhythm, rhythmAsGrid, rhythmName, type Rhythm } from '../core/compRhythms';
import {
  addRhythm, customId, customValue, findRhythm, removeRhythm, renameRhythm, setBarCount, STEPS, toggleStep, type CustomRhythm,
} from '../core/customRhythms';
import { addTap, TAP_RESET_MS, tapBpm } from '../core/tapTempo';
import { addProgression, duplicateProgression, find, removeProgression, savedId, savedValue, setProgression, updateProgression, type SavedProgression } from '../core/progressions';
import { AudioEngine, type Bus, LEAD_VOICES, type LeadVoice } from '../engine/audio';
import { Calibration } from '../engine/calibration';
import { ComputerKeyboard, MidiInput, type MidiStatus } from '../engine/input';
import { MidiOut, midiPiano } from '../engine/midiOut';
import { PracticeSession, voicingGraderOf, type RunConfig, type SessionEvent } from '../engine/session';
import { ChartBuilder } from './chartBuilder';
import { ChartView } from './chartView';
import { changeDetail, changeTip, triadGroup, chartLegend, defaultSelection, keyboardSpan, liveVoicingFigure, miniKeyboard, movementChart, tooltipText } from './report';
import { abBadge, noteLbl, pretty } from './format';
import { IRealLibrary, keyName as songKeyName, songSub } from './irealLibrary';
import { counted, fillSelect, optionsHtml } from './listOpts';
import { filterSortSongs, formLengths, keyRank, SONG_SORTS, type SongFilter, type SongSort } from '../core/songList';
import { hasIRealLink, irealToChartText, looksLikeIReal, type IRealSong } from '../core/ireal';
import { ruleChips, rulesBody, type RuleSection } from './rules';
import { gradedBody, gradedRules, gradedStripHtml, type GradedInput } from './graded';
import { chartExceptions, drillRules, ruleExamples } from '../core/voicingRules';
import { handHandles, handZones, type Handle } from './handsZones';
import { KeyboardView, type InstrumentView } from './keyboardView';
import { FretboardView, type ScaleShow } from './fretboardView';

/** A note off the chord's scale, named by its distance over the root (Walking's Notes: Phrase). */
const OUTSIDE_DEGREES = ['1', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'];
import { BOX_MAX, BOX_MIN, HAND_FRETS, boxNear, neckBoxes, rootFingering, scaleBoxes, tabHand, type Box, type Spot } from '../core/fretboard';
import { fretDiagram } from './fretDiagram';
import { keyScale } from '../core/keyScales';
import { initPhoneMenu, PHONE } from './phoneMenu';
import { ChordMonitor, degreeStrip } from './monitor';
import { SongPathPanel, type Song } from './songPath';
import { songKey } from '../core/songPath';
import { LessonsPanel } from './lessons';
import { DEFAULT_RUN, NO_REHARM, scorePct, whyNotCounted, type Lesson, type RunSetup } from '../core/lessons';
import { fillIcons, icon, type IconName } from './icons';
import { getInstrument, INSTRUMENTS, toolFor, type InstrumentId } from '../core/instrument';
import { initTips, setTipExtra } from './tips';
import { artFeel, artHands, artRange, artRhythm, artRunHands, artSpan, artSplit, artStopGo, artSuggest, artTargets, artWalking } from './wizardArt';
import { SECTIONS, midiInputLabel, sectionFlags, songInfo } from './sections';
import { shapeKeys, shapeSpan, voicedSymbol } from './shapes';
import { whyCard } from './why';
import { Tuner } from './tuner';
import { AudioIn } from '../engine/audioIn';
import { Metronome } from '../engine/metronome';
import {
  messageFor, statBlocks, summaryParagraphs, voicingMessage, voicingRecipe, voicingStatBlocks, voicingSummaryParagraphs,
  type Message, type StatBlock,
} from './messages';
import { activeDrill, autoOn, etudeOn, loadEtudes, saveEtudes, switchInstrument, TIMING_MS, chorusCount, DEFAULTS, lineKindOf, licksOn, runsOn, soloOn, ruleModesFor, setAutoOn, setRuleMode, setStrictness, strictnessFor, loadProgressions, loadRhythms, loadSettings, loadVoicingSpecs, RUN_SPLITS, RUN_TOPS, saveProgressions, saveRhythms, saveSettings, saveVoicingSpecs, fitsLive, soloGenDue, soloGenOf, soloGenView, soloKept, soloLocked, togetherLhLo, type LineKind, type Mode, type Settings, type SoloGen } from './settings';
import { lhStatBlocks, runMessage, runStatBlocks, scaleSpelling, scaleTitle, togetherStatBlocks, togetherSummaryParagraphs } from './runMessages';
import { soloHintHtml, soloMessage, soloStatBlocks } from './soloMessages';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** Comping's Stop & go help (as index.html has it); Walking's says its own. */
const STOP_GO_HELP = 'The band stops on the first beat of each new chord and waits. Play a voicing of it (every note it needs) and the bar goes on. A wrong voicing is graded, then it keeps waiting.';
/** Walking, Scale in a box: how long before the next note (at most, ms) the box starts stretching toward its position. */
const WALK_REACH_MS = 240;
const VOLUME_BUS: Record<string, Bus> = { vBass: 'bass', vComp: 'comp', vDrums: 'drums', vMe: 'me', vLead: 'lead' };

/** A key for a picker: "B♭", "G minor". */
const keyLbl = (k: string) => noteLbl(keyName(k));

/** A function label short enough to print on a key. */
const keyLabel = (label: string) => (label === 'maj7' ? 'Δ7' : pretty(label));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** Which list the Changes card shows: my sheets, the standards, or the WJD solos. */
type SongSrc = 'mine' | 'std' | 'solos';
/** A drill's rules as written: a looser strictness's drill without its bends. */
const asWritten = (d: VoicingDrill): VoicingDrill => d.strict ?? d;

/** The player's voicing rules, made drills: every list, grader and plan finds them by id. */
const registerSpecs = (list: VoicingSpec[]): VoicingSpec[] => { setCustomDrills(list.map((sp) => specDrill(sp))); return list; };
const describeDrill = (id: string) => (isVoicingDrill(id) ? getVoicingDrill(id).description : isRunDrill(id) ? getRunDrill(id).description
  : isSoloDrill(id) ? getSoloDrill(id).description : getExercise(id).description);
/** Lines' drills: the target drills, then the invented solo. */
const LINE_DRILLS = Object.values(EXERCISES);
const attr = (x: string) => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
/** A walking drill's pattern as pills: approach notes in the accent, "any" notes dim, a triplet bracketed. */
function walkTokens(tokens: readonly Token[]): string {
  const pill = (t: string) => `<span class="wt${/^[½W V↕→♯·]|♯4/.test(t) && !/^\d$/.test(t) ? ' ap' : /^[•~?–]$/.test(t) ? ' any' : ''}">${t}</span>`;
  return tokens.map((t) => (Array.isArray(t) ? `<span class="trip">${t.map(pill).join('')}${t.length === 3 ? '<i>3</i>' : ''}</span>` : pill(t))).join('');
}
/** The Stitches switch's hover (Walking's Phrases switch says its own). */
const STITCH_TIP = 'Stitches: under the bars, where each piece of the solo comes from, a colour per source solo. A notch is a splice inside a phrase, a gap a new phrase after a rest. Hover a bar for its source and why it joins.';
/** Each tab's button, and its tool. */
const TAB_IDS = [['tabPlay', 'play'], ['tabLines', 'lines'], ['tabComping', 'comping'], ['tabTogether', 'together'], ['tabWalking', 'walking'], ['tabMonitor', 'monitor']] as const;
/** Where an invented solo lies: from Lines' split (or B♭3) up a little over two octaves. */
const soloRange = (split: number) => { const lo = Math.max(split || 0, 58); return { lo, hi: Math.min(lo + 26, 100) }; };

export class App {
  /** The player's own voicings: registered before the settings load, which check the drills they name. */
  private specs: VoicingSpec[] = registerSpecs(loadVoicingSpecs());
  readonly settings: Settings = loadSettings();
  readonly audio = new AudioEngine({ bass: this.settings.vBass, comp: this.settings.vComp, drums: this.settings.vDrums, me: this.settings.vMe, lead: this.settings.vLead }, this.settings.vLeadVerb);
  session: PracticeSession | null = null;
  /** Lessons and the practice routine (the header's Lessons button and timer). */
  lessons!: LessonsPanel;
  private strikes = 0;
  private struck = new Map<number, number>();
  private sessionStartedAt = 0;
  /** What the run was started with (its slowest tempo; targets on if they ever were), to hold against the lesson. */
  private runSetup: RunSetup | null = null;
  /** Learned solo (local model server): on/off, the last one fetched (by request), and a fetch in flight. */
  /** Lines · Invented solo from real bars: its controls, the bars, the last solo built. */
  private real!: RealBars;
  private licks!: LickPanel;
  private realBusy = false;
  private stitchTimer = 0;
  /** The stitched piece sounding at a chart-local beat of the chorus in view (-1: none), for the live highlight. */
  private stitchPiece: ((beat: number) => number) | null = null;
  /** The settings a solo from real bars couldn't be built for (not tried again until they change). */
  private stitchFailed = '';
  /** The stitched solo's pieces, as last shown (for the Feedback card's line naming the one being played). */
  private stitchPieces: readonly Piece[] = [];
  /** The cells of the solo shown picked to reroll (the dice then rerolls only these), and which solo built they're of. */
  private soloPicks: { built: number; cells: Set<number> } = { built: -1, cells: new Set() };
  /** When the ribbon began scrambling for a solo being stitched (0: it isn't). */
  private scrambleSince = 0;
  /** The score's tallest drawing for its layout (lines, bars, width): its least height while the layout stays. */
  private scoreTall: { layout: string; px: number; sig: string } | null = null;
  private srcShown = -2;
  /** The score in the Feedback card (Invented solo): what's drawn (its key), the note lit, the notes played right. */
  private scoreKey = '';
  private scoreNow = -1;
  /** Stepping over a solo: the notes of the stop stepped on (lit on the score). */
  private scoreStep: number[] = [];
  private scoreHits = new Set<number>();
  /** Walking: notes graded other than right, by slot: played wrong, not moving as asked, missed. */
  private scoreMarks = new Map<number, 'bad' | 'warn' | 'miss'>();
  private scoreSolo: Solo | null = null;
  /** A piece being heard as its player played it: which, and how to stop it. */
  private hearing: { k: number; stop(): void } | null = null;
  /** The header's metronome (Play in the tempo pill): its own clicks, apart from any session; its output while it runs. */
  private metro: Metronome | null = null;
  private metroOut: { click: AudioNode; kill(): void } | null = null;
  /** Walking: the line the ribbon's phrases were drawn for (a phrase heard stops when it changes). */
  private phraseSig = '';
  private chart: Chart | null = null;
  /** The chart before the practice chords went in (what the 13 → alt card reports on). */
  private written: Chart | null = null;
  /** The whole chart as played (in its key), before a loop cuts a section out of it. */
  private full: Chart | null = null;
  private undialled = new WeakMap<Chart, Chart>(); // a chart in the dial's colours -> the same before them, segment for segment: what scales and picks read
  private fullPlayed: Chart | null = null; // the whole chart with Darkest's chords in (the same segments): what scales read
  /** Shift-click on the chart: the first bar of a loop being picked (a bar of the whole chart). */
  private loopAnchor: number | null = null;
  private builder = new ChartBuilder();
  private ireal = new IRealLibrary((song, text) => this.openIRealSong(song, text));
  private saved: SavedProgression[] = loadProgressions();
  /** The player's own Auto-play rhythms. */
  private rhythms: CustomRhythm[] = loadRhythms();
  /** What the name box is for while it's open. */
  private naming: 'save' | 'rename' | null = null;
  private calib: Calibration | null = null;
  private piano = new KeyboardView($('kbd'), 21, 108); // the full 88: A0–C8
  private fretboard = new FretboardView($('fret'));
  /** The instrument on screen: the piano, or the neck of a bass or guitar. */
  private keyboard: InstrumentView = this.piano;
  /** The Monitor tab: names the chord held. */
  private monitor!: ChordMonitor;
  private path!: SongPathPanel;
  private syncFold: () => void = () => {}; // the fold-all icon, set by initSections
  private markSecEnds: () => void = () => {}; // a phone's card tabs: one open, the strip's ends marked (initSections)
  private chartView = new ChartView($('chart'));
  /** Comping: the last voicing (or miss) on each change, by chart-local beat; kept after Stop for the chart's hover. */
  private playedAt = new Map<number, VoicingEvent>();
  private suggestCache: { key: string; voicings: number[][] } | null = null;
  /** The shapes under the chart's chords: the suggested voicings from scratch, for this chart and drill. */
  private shapeCache: { chart: Chart; key: string; voicings: number[][] } | null = null;
  /** The chord card's tab (kept from chord to chord), the chord it's on, its side of the chord, and the Why rows' voicings (for ▶). */
  private tipTab: 'voicing' | 'why' = 'voicing';
  private tipAt: { beat: number; label: HTMLElement; above: boolean } | null = null;
  private tipRows: number[][] = [];
  /** The Why tab shows every row (its "Show more" open); back to compact on each new chord. */
  private tipMore = false;
  private midi: MidiInput;
  /** Bass and guitar: notes heard through an audio input, and the Monitor's tuner card. */
  readonly tuner: Tuner;
  /** Where the player's notes and Auto-play's voicings go when an output is picked. */
  readonly midiOut = new MidiOut();
  private lastBeat: number | null = null;
  private lastSeg = -1;
  private chorus = 0;
  /** The chord stepper (band stopped): which stop is shown (null = not stepping), and the notes sounding for it. */
  private step: number | null = null;
  private stepSound: number[] = [];
  private stepTimer = 0;

  constructor() {
    const handlers = { noteOn: this.noteOn.bind(this), noteOff: this.noteOff.bind(this) };
    this.midi = new MidiInput(handlers, (s) => this.showMidiStatus(s));
    this.midi.onActive = () => this.showMidiPill();
    new ComputerKeyboard(handlers, (e) => this.isTyping(e));
    // a key or fret pressed on screen plays like one from the keyboard
    const onScreen = { on: (m: number, t: number) => this.noteOn(m, 90, t), off: (m: number) => this.noteOff(m) };
    this.piano.setPlayer(onScreen);
    this.fretboard.setPlayer(onScreen);
    const heard = new AudioIn(this.audio, { noteOn: (m, v, t) => this.noteOn(m, v, t, true), noteOff: (m) => this.noteOff(m) }, (f) => { this.tuner.frame(f); this.fretboard.glide(f.note, f.cents); });
    this.tuner = new Tuner(heard, { instrument: () => getInstrument(this.settings.instrument), settings: this.settings, save: () => saveSettings(this.settings) });
    try {
      this.initControls(); // ends by opening the saved tab
    } catch (e) {
      // Something in the setup failed before the tab was opened: open it anyway, or the sidebar shows every
      // tab's cards at once and no tab is selected.
      console.error('Driller setup:', e);
      this.setMode(this.settings.mode);
    }
    this.renderStats();
    this.chartView.onHover = (beat, label) => this.showChangeTip(beat === null ? null : this.passOf(beat), label);
    this.chartView.card = $('chartTip');
    $('chartTip').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const tab = t.closest<HTMLElement>('[data-tab]');
      if (tab) { this.tipTab = tab.dataset.tab === 'why' ? 'why' : 'voicing'; if (this.tipAt) this.showChangeTip(this.tipAt.beat, this.tipAt.label); return; }
      if (t.closest('[data-more]')) { this.tipMore = !this.tipMore; if (this.tipAt) this.showChangeTip(this.tipAt.beat, this.tipAt.label); return; }
      if (t.closest('[data-close]')) { this.chartView.closeCard(); return; }
      const play = t.closest<HTMLElement>('[data-play]');
      if (play) this.playNotes(this.tipRows[Number(play.dataset.play)] ?? []);
    });
    this.chartView.onStitch = (k) => (this.settings.mode === 'walking' ? this.hearPhrase(k) : this.hearPiece(k));
    this.chartView.onStitchLock = (t) => this.lockCells([t]);
    this.chartView.onStitchPick = (t) => this.pickCells([t]);
    this.chartView.onPass = () => this.showShapes(); // a repeat's other time through: its shapes lead elsewhere
    // click a chord: start (or start again) from it, after a bar's count-in
    this.chartView.onPick = (beat) => {
      if (this.calib) return;
      if (this.session) this.stop(false);
      this.start(beat);
    };
    void this.midi.init();
    // the Targets pill drives the (hidden) checkbox lessons and settings use
    $('hintsBtn').addEventListener('click', () => $('hints').click());
    $('hints').addEventListener('change', () => $('hintsBtn').setAttribute('aria-pressed', String($<HTMLInputElement>('hints').checked)));
    $('rootBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.settings.showRoot = !this.settings.showRoot;
      saveSettings(this.settings);
      this.showRoot();
    });
    this.showRoot();
    $('scoreWords').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.settings.scoreWords = !this.settings.scoreWords;
      saveSettings(this.settings);
      this.updateScore();
    });
    $('scoreTab').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.settings.scoreTab = !this.settings.scoreTab;
      saveSettings(this.settings);
      this.updateScore();
    });
    let resized = 0;
    window.addEventListener('resize', () => { clearTimeout(resized); resized = window.setTimeout(() => this.updateScore(), 150); });
    // the score's own width (the sidebar folding, the window, the layout): drawn again to fit, never wider than its card
    let scoreW = 0;
    new ResizeObserver(() => {
      const w = $('fbScore').clientWidth;
      if (!w || w === scoreW) return;
      scoreW = w;
      clearTimeout(resized);
      resized = window.setTimeout(() => this.updateScore(), 100);
    }).observe($('fbScore'));
  }

  // ---------------------------------------------------------------- session lifecycle
  /** How a solo from real bars is built now: tempo, range, seed, and how many choruses to stitch. */
  private realOpts(chart: Chart): RealOpts {
    const s = soloGenView(this.settings);
    const choruses = this.realChoruses();
    const own = this.ownSolo();
    if (own) {
      // a lick: its bars from where it starts in the solo, again for each key the chart goes through
      const lick = this.savedSelected()?.lick, at = this.loopOffset().bar;
      const solo = lick ? { key: own, from: lick.from, span: { bars: lick.bars, at } } : { key: own, from: at };
      return { tempo: s.tempo, ...this.soloRangeOf(s), seed: 1, choruses, scales: [], solo };
    }
    const { fixed, stale } = soloKept(this.settings, soloSig(chart, choruses)); // what the last roll kept (locked, or not picked)
    return {
      tempo: s.tempo, ...this.soloRangeOf(s), seed: s.soloSeed, choruses,
      scales: this.scaleChoices(chart, s).map((c) => [...c.scale.rels]),
      // Fit: the notes follow the scales picked since the roll, the bars stay
      ...(fitsLive(this.settings) && { fitScales: this.scaleChoices(chart, this.settings).map((c) => [...c.scale.rels]) }),
      ...(fixed.length > 0 && { fixed }), ...(stale.length > 0 && { stale }),
    };
  }

  /** Choruses stitched as one line: one for the same each chorus, else as many as played, up to a few. */
  private realChoruses(): number {
    const s = soloGenView(this.settings), n = chorusCount(s);
    return s.soloEach === 'same' ? 1 : Math.min(REAL_MAX_CHORUSES, Number.isFinite(n) ? n : REAL_MAX_CHORUSES);
  }

  /** The solo from real bars shown, if it's for the chart and choruses as they are (what locks and picks are about). */
  private soloShown(): { st: Stitched; sig: string } | null {
    const sh = this.real?.shown(), chart = this.session?.cfg.chart ?? this.chart;
    if (!sh || !chart || sh.sig !== soloSig(chart, this.realChoruses())) return null;
    return { st: sh.stitched, sig: sh.sig };
  }

  /** The cells picked to reroll, if they're of the solo shown. */
  private pickedCells(): Set<number> {
    if (this.soloPicks.built !== this.real.builtCount) this.soloPicks = { built: this.real.builtCount, cells: new Set() };
    return this.soloPicks.cells;
  }

  /** The cells of the solo shown locked, and picked to reroll (a locked cell never is). */
  private cellMarks(sh = this.soloShown()): { locked: Set<number>; picked: Set<number> } {
    if (!sh) return { locked: new Set(), picked: new Set() };
    const locked = new Set(soloLocked(this.settings, sh.sig));
    return { locked, picked: new Set([...this.pickedCells()].filter((t) => !locked.has(t))) };
  }

  /**
   * Which pieces of the solo shown are locked (every cell; a reroll can join a locked bar to new ones), and picked to
   * reroll (every cell not locked).
   */
  private pieceMarks(sh = this.soloShown()): PieceMarks {
    if (!sh) return { locked: () => false, picked: () => false };
    const { locked, picked } = this.cellMarks(sh);
    const cells = (k: number) => pieceCells(sh.st.pieces, [k]);
    return {
      locked: (k) => cells(k).every((t) => locked.has(t)),
      picked: (k) => { const c = cells(k).filter((t) => !locked.has(t)); return c.length > 0 && c.every((t) => picked.has(t)); },
    };
  }

  /** Lock piece k of the solo shown (the dice keeps it), or unlock it. Changes nothing heard. */
  private lockPiece(k: number): void {
    const sh = this.soloShown();
    if (sh) this.lockCells(pieceCells(sh.st.pieces, [k]));
  }

  /** Lock these cells of the solo shown (a bar, or a piece's bars), or unlock them if they all are. */
  private lockCells(cells: number[]): void {
    const sh = this.soloShown(), s = this.settings;
    if (!sh) return;
    const locked = new Set(soloLocked(s, sh.sig));
    const on = cells.some((t) => !locked.has(t));
    for (const t of cells) {
      if (on) { locked.add(t); this.pickedCells().delete(t); } else locked.delete(t);
    }
    s.soloLocks = locked.size ? { sig: sh.sig, cells: [...locked].sort((a, b) => a - b) } : null;
    saveSettings(s);
    this.showKeeps();
  }

  /** Pick piece k of the solo shown to reroll (the dice then rerolls only the picked pieces), or unpick it. */
  private pickPiece(k: number): void {
    const sh = this.soloShown();
    if (sh) this.pickCells(pieceCells(sh.st.pieces, [k]));
  }

  /** Pick these cells of the solo shown to reroll (locked ones never), or unpick them if they all are. */
  private pickCells(all: number[]): void {
    const sh = this.soloShown();
    if (!sh) return;
    const locked = new Set(soloLocked(this.settings, sh.sig));
    const cells = all.filter((t) => !locked.has(t) && t < sh.st.picks.length), picked = this.pickedCells();
    if (!cells.length) return;
    const on = cells.some((t) => !picked.has(t));
    for (const t of cells) if (on) picked.add(t); else picked.delete(t);
    this.showKeeps();
  }

  /** Locks and picks changed: the ribbon, Sources and the dice show them. */
  private showKeeps(): void {
    this.showStitches();
    this.real.showSources();
  }

  /**
   * Where the solo lies: from Lines' split up (the dice's copy, `view`), and in Hands together above the run's split,
   * where the left hand's voicings end.
   */
  private soloRangeOf(view: Settings): { lo: number; hi: number } {
    const s = this.settings;
    return soloRange(s.mode === 'together' ? Math.max(view.split, s.runSplit) : view.split);
  }

  /** Start from the top, or from a chord clicked on the chart (its chart-local start beat). */
  start(startBeat = 0): void {
    this.audio.ensure();
    if (etudeOn(this.settings)) void this.audio.preloadPiano();
    this.stopHearing();
    this.stopMetronome(); // the band counts its own
    if (this.calib || this.settings.mode === 'monitor') return; // no band on the Monitor tab
    if (this.noVocab()) { this.updateScore(); return; } // no technique to walk with
    const chart = this.readChart();
    if (!chart) return;
    this.showSongPop(false); // the chart's in view to play over
    const s0 = this.settings;
    let made: SoloNote[][] | undefined;
    let tempoShape: number[] | undefined; // the chart's own WJD solo: the band follows the record's tempo
    if (soloOn(s0) && isSoloDrill(s0.exercise) && s0.soloSource === 'real') {
      const o = this.realOpts(chart);
      made = this.real.cached(chart, o) ?? undefined;
      if (made) tempoShape = this.real.tempoShape(chart, o) ?? undefined;
      if (!made) {
        if (this.realBusy) return;
        this.realBusy = true;
        this.setFeedback({ tone: 'miss', main: '', sub: 'Building a solo from real jazz bars…', log: '' });
        this.real.make(chart, o)
          .then(() => { this.realBusy = false; if (!this.session) this.start(startBeat); })
          .catch((e: Error) => { this.realBusy = false; this.setFeedback({ tone: 'bad', main: '', sub: e.message, log: '' }); });
        return;
      }
    }
    this.endStep();
    $('stepper').hidden = true;
    this.chart = chart;
    const s = this.settings;
    const free = s.mode === 'play'; // Play: the full band, nothing graded
    this.session = new PracticeSession(this.audio, {
      chart, free, exerciseId: s.mode === 'walking' ? this.walkId() : this.vid(s.exercise), bpm: s.tempo, tempoShape, choruses: chorusCount(s),
      toleranceMs: TIMING_MS, latencyOffsetMs: s.cal, walking: s.walking, feel: s.feel, voicingRange: this.compRange(),
      etude: etudeOn(s) ? this.etudeHits() : undefined,
      stopGo: !etudeOn(s) && (s.mode === 'comping' || s.mode === 'walking') && s.stopGo,
      autoPlay: !free && autoOn(s), autoLive: () => !free && autoOn(this.settings), walkingLive: () => this.settings.walking, drumsLive: () => ({ style: this.settings.drums[this.settings.feel], swing: this.settings.drumSwing }), suggest: s.suggest, lineFloor: s.mode === 'together' ? s.runSplit : s.split, startBeat,
      autoRhythm: () => this.currentRhythm('autoRhythm'),
      bandRhythm: () => this.bandRhythmNow(), bandPiano: s.mode === 'lines', bandChord: this.bandChords(chart),
      autoShift: () => (this.settings.autoOctave ? 12 : 0),
      onAutoNote: (m, on, hand) => {
        this.keyboard.set(m, hand === 'lh' ? 'lh' : 'down', on);
        if (on && this.settings.mode === 'walking' && this.settings.walkAhead) this.showWalkNeck(); // where the next goes, from this one
      },
      leadVoice: () => this.settings.leadVoice,
      pianoOut: this.midiOut.active && s.midiOutAuto ? midiPiano(this.midiOut, this.audio, () => this.settings.midiOutVel) : undefined,
      solo: !soloOn(s) || !isSoloDrill(s.exercise) ? undefined : ((g) => ({
        mix: g.soloMix, seed: g.soloSeed, fresh: g.soloEach === 'new', ...this.soloRangeOf(g), scales: this.scaleChoices(chart, g),
        style: getSoloStyle(g.soloStyle), made: made && swingSolo(made, s.soloSwing, s.tempo, s.soloTight), // the swing and timing as set
      }))(soloGenView(s)),
      together: s.mode !== 'together' || !runsOn(s) ? undefined : { lhDrill: this.vid(s.togetherLh), ...this.runConfig(chart) },
      lh: s.mode !== 'together' || runsOn(s) ? undefined : { drill: this.vid(s.togetherLh), split: s.runSplit },
      run: s.mode !== 'lines' || !runsOn(s) ? undefined : this.runConfig(chart),
    });
    this.session.start();
    if (!this.audio.running) setTimeout(() => { // the browser held the sound back: say so, rather than a silent band
      if (this.session && !this.audio.running) this.setFeedback({ tone: 'miss', main: '', sub: 'No sound yet: the browser is holding the audio back. Tap the page once.', log: '' });
    }, 900);
    this.fretboard.setPlan(this.walkPlan(chart)); // Walking on a neck: the notes played go where the tab has them
    // where this session is in the line (the count-in: before its first note), not where the last one stopped
    this.scoreNow = this.scoreSolo ? this.scoreSolo.indexAt(this.session.heardBeat() + 0.02) : -1;
    if (s.mode === 'walking') this.showWalkNeck();
    this.sessionStartedAt = performance.now();
    this.runSetup = this.runSetupNow(startBeat);
    this.scoreHits.clear();
    this.scoreMarks.clear();
    this.scoreKey = '';
    this.lastBeat = null;
    this.flashK = null;
    this.chorus = 0;
    this.renderChart(chart);
    $('log').innerHTML = '';
    this.renderStats();
    this.setFeedback({ tone: 'miss', main: '', sub: 'Listen to the count-in…', log: '' });
    $('startBtn').textContent = 'Stop';
    $('startBtn').classList.add('stop');
    $('pauseBtn').textContent = 'Pause';
    $('pauseBtn').classList.remove('resume');
    $<HTMLButtonElement>('pauseBtn').disabled = false;
    this.setControlsLocked(true);
    this.setPhase('playing');
    requestAnimationFrame(() => this.frame());
  }

  /** The right hand's run, as set (Lines · Runs, and Hands together). */
  private runConfig(chart: Chart): RunConfig {
    const s = this.settings;
    return {
      split: s.runSplit, top: s.runTop, scales: this.runScales(chart), turn: s.runTurn,
      start: s.runStart === 'down' ? -1 : 1, step: s.runNotes === 'quarters' ? 1 : 0.5,
    };
  }

  stop(showSummary: boolean): void {
    const s = this.session;
    if (!s) return;
    s.stop();
    this.session = null;
    this.fretboard.setPlan(null);
    this.showWalkNeck();
    $('startBtn').textContent = 'Start';
    $('startBtn').classList.remove('stop');
    $<HTMLButtonElement>('pauseBtn').disabled = true; // stays in place, greyed, while stopped
    $('pauseBtn').textContent = 'Pause';
    $('pauseBtn').classList.remove('resume');
    $('fbPaused').hidden = true;
    $('countin').textContent = '';
    $('countin').classList.remove('wait', 'paused');
    this.waitingFor = null;
    $('splitCue').hidden = true;
    this.setControlsLocked(false);
    this.showSrc(-1);
    this.showShapes(); // the A/B badges become pickers again (while playing they're plain labels)
    this.setPhase($('log').children.length ? 'done' : 'idle'); // results stay up until the settings change
    this.keyboard.clearHints();
    this.chartView.clearHighlight();
    this.showRoot(null);
    $('targets').innerHTML = '';
    $('stepper').hidden = false;
    if (!s.autoUsed) this.lessons.addPractice(performance.now() - this.sessionStartedAt);
    const g = s.grading;
    if (!showSummary || s.autoUsed || g.mode === 'free') return; // auto-play is a demo, Play is free: nothing of yours to sum up
    $('sumReport').innerHTML = '';
    // the lesson being Practiced: played as it asks, to the end, scored as the summary's headline figure
    const step = this.path.activeLesson, lesson = g.mode === 'etude' ? null : step ?? this.lessons.activeLesson, kind = step ? 'Path' : 'Lesson';
    const off = lesson && this.runSetup ? whyNotCounted(lesson, this.runSetup) : null;
    if (lesson && off !== 'was another drill') {
      const lh = g.mode === 'line' ? g.lh?.stats : undefined; // Hands together · Targets: both hands count
      const [right, of] = g.mode === 'together' ? [g.run.stats.correct + g.voicing.stats.correct, g.run.stats.played + g.run.stats.missed + g.voicing.stats.played + g.voicing.stats.missed]
        : [g.grader.stats.correct + (lh?.correct ?? 0), g.grader.stats.played + g.grader.stats.missed + (lh ? lh.played + lh.missed : 0)];
      const pct = scorePct(right, of);
      const note = pct === null ? '' : !s.finished ? `<p class="lesson-result"><b>${kind}: ${lesson.title}</b> · play to the end for it to count.</p>`
        : off ? `<p class="lesson-result"><b>${kind}: ${lesson.title}</b> · not counted: this run ${off}.</p>`
          : step ? this.path.graded(pct, this.runSetup!.tempo) : this.lessons.graded(pct);
      if (note && g.mode === 'solo' && !g.lh) this.openSummary([], { paragraphs: [], worst: [] }); // the solo has no summary of its own
      if (note) queueMicrotask(() => { if ($<HTMLDialogElement>('summary').open) $('sumText').insertAdjacentHTML('afterbegin', note); });
    }
    if (g.mode === 'line' && g.grader.stats.slots > 0) {
      const sum = g.grader.summary();
      const walk = this.settings.mode === 'walking';
      this.openSummary([...statBlocks(sum, walk), ...(g.lh ? lhStatBlocks(g.lh.stats) : [])], summaryParagraphs(sum, walk));
      if (g.lh && g.lh.stats.changes > 0) this.renderReport(g.lh.summary(), g.lh.drill, s);
    }
    if (g.mode === 'solo' && g.lh && g.lh.stats.changes > 0) {
      // Hands together · Solo: the solo is followed; the left hand's voicings are what's summed up
      const sum = g.lh.summary();
      this.openSummary(voicingStatBlocks(sum), voicingSummaryParagraphs(sum));
      this.renderReport(sum, g.lh.drill, s);
    }
    if (g.mode === 'etude' && g.grader.stats.slots > 0) this.openSummary(etudeStatBlocks(g.grader.stats), etudeSummary(g.grader.stats));
    if (g.mode === 'run' && g.grader.stats.slots > 0) {
      this.openSummary(runStatBlocks(g.grader.stats), togetherSummaryParagraphs(g.grader.summary(), null));
    }
    if (g.mode === 'together' && g.run.stats.slots + g.voicing.stats.changes > 0) {
      this.openSummary(togetherStatBlocks(g.run.stats, g.voicing.stats), togetherSummaryParagraphs(g.run.summary(), g.voicing.stats));
      if (g.voicing.stats.changes > 0) this.renderReport(g.voicing.summary(), g.voicing.drill, s);
    }
    if (g.mode === 'voicing' && g.grader.stats.changes > 0) {
      const sum = g.grader.summary();
      this.openSummary(voicingStatBlocks(sum), voicingSummaryParagraphs(sum));
      this.renderReport(sum, g.grader.drill, s); // after opening, so the chart can measure its width
    }
  }

  /** Pause, or resume with a bar's count-in. */
  togglePause(): void {
    const s = this.session;
    if (!s) return;
    if (s.paused) {
      s.resume();
      $('pauseBtn').textContent = 'Pause';
      $('pauseBtn').classList.remove('resume');
      $('fbPaused').hidden = true;
    } else {
      s.pause();
      $('pauseBtn').textContent = 'Resume';
      $('pauseBtn').classList.add('resume');
      // the feedback (the last chord's message and picture) stays up: only a strip says it's paused
      const how = this.settings.spaceKey === 'pause' ? 'Resume or Space' : 'Resume';
      const el = $('fbPaused');
      el.innerHTML = `<b>⏸ Paused</b> · ${how} to go on, after a bar's count-in`;
      el.hidden = false;
    }
  }

  /** The count-in beat the start bar last flashed on. */
  private flashK: number | null = null;

  private frame(): void {
    const s = this.session;
    if (!s || !this.chart) return;
    for (const r of s.tick()) this.handleResult(r);
    if (s.grading.mode === 'etude') {
      const g = s.grading, at = Math.max(0, s.heardBeat() + 0.02), T = this.chart.totalBeats, c = Math.floor(at / T);
      // the hit sounding, by its first note on the staff (two to a hand, both hands counted alike)
      const now = s.heardBeat() < s.startBeat - 0.02 ? -1 : 2 * (c * g.hits.length + g.hits.filter((h) => h.beat <= at - c * T).length - 1);
      if (now !== this.scoreNow) { this.scoreNow = now; this.lightScore(); this.updateHints(); }
    }
    if (this.scoreSolo && (s.grading.mode === 'solo' || this.settings.mode === 'walking')) {
      const at = this.scoreSolo.indexAt(s.heardBeat() + 0.02);
      if (at !== this.scoreNow) { this.scoreNow = at; this.lightScore(); this.showWalkNeck(); }
      // Stop & go: the next note is the one the band waits for, which moves on when it's played right
      else if (s.lineWaitBeat() !== this.aheadWait) this.showWalkNeck();
      if (this.settings.mode === 'walking') this.reachWalkBox();
    }

    this.showWaiting(s);
    $('countin').classList.toggle('paused', s.paused);
    if (s.paused) $('countin').textContent = '⏸';
    const recount = s.recountBeat();
    if (recount !== null) { // counting in again after a pause
      $('countin').textContent = String(recount + 1);
      this.showBeatDots(s.countInBeats, recount);
      this.lastBeat = null; // redraw the beat when the band comes back in
      requestAnimationFrame(() => this.frame());
      return;
    }
    const pos = s.heardBeat();
    if (s.paused && pos < s.startBeat) { // paused in the count-in: it stops where it is (the clock runs on to the start beat, silent)
      this.chartView.stopFlash();
      requestAnimationFrame(() => this.frame());
      return;
    }
    if (pos < s.startBeat) {
      const k = Math.floor(pos - s.startBeat);
      // where the band comes in: a flash a count-in beat (not the moment before the count-in starts)
      if (k !== this.flashK && k >= -s.countInBeats) { this.flashK = k; this.chartView.flash(s.startBeat); }
      $('countin').textContent = String(k + s.countInBeats + 1);
      this.showBeatDots(s.countInBeats, mod(k, s.countInBeats));
      if (this.lastBeat === null) {
        this.lastBeat = -1;
        const first = this.chart.segAt(s.startBeat);
        const after = first.startBeat + first.beats;
        this.showChord(first, after < s.endBeat ? this.chart.segAt(after) : null);
        this.updateHints();
      }
    } else {
      if (this.waitingFor === null && !s.paused) $('countin').textContent = '';
      const b = Math.floor(pos);
      if (b >= s.endBeat) {
        if (s.finished) { this.stop(true); return; }
      } else if (b !== this.lastBeat || this.chart.segAt(pos).index !== this.lastSeg) {
        this.lastBeat = b;
        const chorus = Math.floor(b / this.chart.totalBeats);
        if (chorus !== this.chorus) { this.chorus = chorus; this.chartView.clearMarks(); this.showStitches(); }
        const seg = this.chart.segAt(pos);
        this.lastSeg = seg.index;
        const nextBeat = pos - mod(pos, this.chart.totalBeats) + seg.startBeat + seg.beats;
        this.showChord(seg, nextBeat < s.endBeat ? this.chart.segAt(nextBeat) : null);
        const { bar, beatInBar } = this.chart.barAt(b);
        this.showBeatDots(bar.beats, beatInBar, bar.index);
        this.chartView.highlight(b);
        const piece = this.stitchPiece?.(mod(b, this.chart.totalBeats)) ?? -1;
        this.chartView.nowStitch(piece);
        this.showSrc(piece);
        this.updateScore();
        this.updateHints();
      }
    }
    requestAnimationFrame(() => this.frame());
  }

  /** Stop & go: while the band waits for a chord (Comping) or a note (Walking), say so (once per stop). */
  private waitingFor: number | null = null;
  private showWaiting(s: PracticeSession): void {
    const w = s.waiting();
    $('countin').classList.toggle('wait', !!w);
    if (w) $('countin').textContent = '⏸';
    if ((w?.key ?? null) === this.waitingFor) return;
    this.waitingFor = w?.key ?? null;
    if (!w) { $('countin').textContent = ''; return; }
    $('fbSub').innerHTML = w.want
      ? `Waiting on <b>${pretty(w.chord.sym)}</b>: play ${pretty(w.want)} to go on.`
      : `Waiting for <b>${pretty(w.chord.sym)}</b>: play the voicing to go on.`;
  }

  // ---------------------------------------------------------------- input
  /** A note played; `heard` = from the audio input (the instrument already sounds: nothing more is played). */
  noteOn(midi: number, vel: number, perfTs: number, heard = false): void {
    if (heard) { /* the player hears their own instrument */ } else if (this.sendMine()) this.midiOut.noteOn(midi, vel); else this.audio.monitorOn(midi, vel);
    const s = this.settings;
    const lh = s.mode === 'comping' ? midi <= this.compRange().hi : runsOn(s) || s.mode === 'together' ? midi < s.runSplit : s.mode === 'lines' && s.split > 0 && midi < s.split;
    this.keyboard.set(midi, lh ? 'lh' : 'down', true);
    if (this.calib) { this.calib.tap(perfTs); return; }
    if ((s.mode === 'monitor' || s.mode === 'walking' || s.mode === 'play') && this.keyboard === this.fretboard) this.fretboard.pluck(midi, vel);
    if (s.mode === 'monitor') { this.monitor.noteOn(midi); return; }
    if (!this.session || !this.graded(midi) || this.session.autoNow) return;
    for (const r of this.session.noteOn(midi, perfTs)) this.handleResult(r);
    // a note before the line starts (the count-in) isn't part of it: the line is still to come, from its first note
    if (s.mode === 'walking' && this.session.heardBeat() < this.session.startBeat - 0.5) this.fretboard.restartPlan();
    if (s.mode === 'walking' && s.walkAhead) this.showWalkNeck(); // the hand moved: the next note goes where it is
  }

  noteOff(midi: number): void {
    if (this.session && this.graded(midi)) this.session.noteOff(midi);
    if (this.settings.mode === 'monitor' || this.settings.mode === 'walking' || this.settings.mode === 'play') this.fretboard.damp(midi);
    if (this.settings.mode === 'monitor') this.monitor.noteOff(midi);
    if (this.sendMine()) this.midiOut.noteOff(midi);
    this.audio.monitorOff(midi);
    this.keyboard.set(midi, 'down', false);
    this.keyboard.set(midi, 'lh', false);
  }

  /** The player's notes go to MIDI out, not the built-in "My notes" synth. */
  private sendMine(): boolean { return this.midiOut.active && this.settings.midiOutMine; }

  /** Asks for MIDI again (after navigator.requestMIDIAccess changed: the smoke test's fake bridge). */
  reconnectMidi(): Promise<void> { return this.midi.init(); }

  /** Point MIDI out at the chosen output (none, or one not connected: the built-in synth plays). */
  private connectMidiOut(): void {
    const port = this.midi.output(this.settings.midiOut);
    if (port === this.midiOut.port) return;
    this.midiOut.silence();
    this.midiOut.port = port;
  }

  /**
   * Which notes the drill grades. Lines: notes from the split point up (so the left hand can comp; no split =
   * every note). Comping: the left hand, everything up to the top of the range (notes above are the right hand).
   * Notes below the range still count, so a voicing that sinks too low is marked "too low".
   */
  private graded(midi: number): boolean {
    const s = this.settings;
    if (s.mode === 'together') return true; // the left hand below the split, the right hand from it
    if (runsOn(s)) return midi >= s.runSplit; // Lines · Runs: the left hand comps below it, free
    return s.mode === 'comping' ? midi <= this.compRange().hi : s.split <= 0 || midi >= s.split;
  }

  /** The range the comping drill is graded in: the left-hand range, or the wide range for two-hand drills. */
  private compRange(): Range {
    const s = this.settings;
    // Hands together: the left hand lives below the split, reaching down at least as far as it needs to
    if (s.mode === 'together') return { lo: togetherLhLo(s), hi: s.runSplit - 1, reach: s.handSpan };
    const lh = { lo: this.settings.compLo, hi: this.settings.compHi, reach: this.settings.handSpan };
    const id = this.settings.compHands === 'wide' ? this.settings.wideDrill : this.settings.compDrill;
    return isVoicingDrill(id) ? drillRange(getVoicingDrill(id), lh, { lo: this.settings.wideLo, hi: this.settings.wideHi }) : lh;
  }
  private twoHands(): boolean { return this.settings.compHands === 'wide'; }

  private isTyping(e: KeyboardEvent): boolean {
    if (this.builder?.isOpen) return true; // the chart builder takes every key
    if (this.ireal?.isOpen) return true; // so does the iReal song list's search
    // any box that takes text (search, text, number, ...), not a checkbox, radio, slider or button
    const t = e.target as HTMLElement;
    return t.isContentEditable || (t.matches?.('textarea, select, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit], [type=reset], [type=color], [type=file])') ?? false);
  }

  private lastMidi: MidiStatus | null = null;
  /** The pill alone again: another input picked or played on. */
  private showMidiPill(): void {
    const s = this.lastMidi;
    if (!s || s.state !== 'ok') return;
    $('midiStatus').querySelector('.midi-name')!.textContent = midiInputLabel(s.devices, this.midi.selected, this.midi.active);
  }

  private showMidiStatus(s: MidiStatus): void {
    const pill = $('midiStatus');
    const text = {
      ok: 'MIDI inputs: ' + s.devices.map((d) => d.name).join(', '),
      none: 'MIDI: no device found (computer keys work)',
      unsupported: 'Web MIDI not supported here (Safari and Firefox): use Chrome, Edge or Brave',
      insecure: `MIDI needs a secure address: open http://127.0.0.1:${location.port || '8765'} on this computer (or the https address), not ${location.host}`,
      blocked: 'MIDI blocked: allow it in site settings',
    }[s.state];
    const short = {
      ok: midiInputLabel(s.devices, this.midi.selected, this.midi.active),
      none: 'No MIDI',
      unsupported: 'No Web MIDI',
      insecure: 'MIDI: use 127.0.0.1',
      blocked: 'MIDI blocked',
    }[s.state];
    pill.innerHTML = '<span class="dot"></span><span class="midi-name"></span>';
    pill.querySelector('.midi-name')!.textContent = short;
    pill.title = text + ' — click for MIDI settings';
    pill.className = 'pill midi-pill ' + (s.state === 'ok' ? 'ok' : s.state === 'none' ? '' : 'err');
    this.lastMidi = s;
    const sel = $<HTMLSelectElement>('midiInput');
    const prev = sel.value;
    sel.innerHTML = '<option value="all">All MIDI inputs</option>' + s.devices.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    const out = $<HTMLSelectElement>('midiOutput');
    const want = this.settings.midiOut;
    const gone = want && !s.outputs.some((d) => d.id === want) ? `<option value="${want}">(not connected)</option>` : '';
    out.innerHTML = '<option value="">None (built-in synth)</option>' + s.outputs.map((d) => `<option value="${d.id}">${d.name}</option>`).join('') + gone;
    out.value = want;
    this.connectMidiOut();
  }

  // ---------------------------------------------------------------- results
  private handleResult(r: SessionEvent): void {
    if (r.kind === 'voicing' || r.kind === 'voicingMissed' || r.kind === 'voicingHeld') { this.handleVoicing(r); return; }
    if (r.kind === 'run' || r.kind === 'runMissed' || r.kind === 'runOffbeat' || r.kind === 'runExtra') { this.handleRun(r); return; }
    if (r.kind === 'solo' || r.kind === 'soloMissed' || r.kind === 'soloOffbeat' || r.kind === 'soloExtra' || r.kind === 'soloGrace') { this.handleSolo(r); return; }
    if (r.kind === 'etude' || r.kind === 'etudeMissed' || r.kind === 'etudeOffbeat') { this.handleEtude(r); return; }
    const g = this.session?.grading;
    if (g?.mode !== 'line' || !this.chart) return;
    const msg = messageFor(r, g.grader.step, this.chart);
    if (msg.main !== undefined) this.setFeedback(msg);
    this.log(msg);
    if (this.settings.mode === 'walking' && (r.kind === 'note' || r.kind === 'missed')) {
      // the staff: the note played right green, wrong red, not moving as asked orange, missed grey
      const how = r.kind === 'missed' ? 'miss' : r.verdict === 'good' ? null : r.verdict === 'wrong' ? 'bad' : 'warn';
      if (how) this.scoreMarks.set(r.slot.s, how); else this.scoreHits.add(r.slot.s);
      this.lightScore();
    }
    if (r.kind === 'note') {
      this.setTiming(r.dev);
      this.chartView.mark(r.slot.chartBeat, msg.tone);
      this.keyboard.flash(r.midi, msg.tone === 'miss' ? 'warn' : msg.tone);
      this.updateHints();
    } else if (r.kind === 'missed') {
      this.chartView.mark(r.slot.chartBeat, 'miss');
    } else {
      this.keyboard.flash(r.midi, 'warn');
    }
    this.renderStats();
  }

  /** Comping · Exercises: a note of a hit, or a hit gone by. The staff shows how each hit went. */
  private handleEtude(r: EtudeEvent): void {
    if (!this.chart) return;
    const msg = etudeMessage(r, this.chart), k = 2 * r.slot.s;
    if (msg.main !== undefined) this.setFeedback(msg);
    if (msg.log) this.log(msg);
    if (r.kind === 'etudeMissed') { if (!this.scoreMarks.has(k)) this.scoreMarks.set(k, 'miss'); }
    else if (r.kind === 'etude' && r.verdict === 'wrong') this.scoreMarks.set(k, 'bad');
    else if (r.kind === 'etude' && r.done && !this.scoreMarks.has(k)) this.scoreHits.add(k);
    this.lightScore();
    if (r.kind !== 'etudeMissed') this.keyboard.flash(r.midi, r.kind === 'etudeOffbeat' ? 'warn' : r.verdict === 'good' ? 'good' : 'bad');
    if (r.kind === 'etudeMissed' || (r.kind === 'etude' && (r.done || r.verdict === 'wrong'))) this.chartView.mark(Math.floor(r.slot.chartBeat), this.scoreMarks.get(k) ?? 'good');
    this.updateHints();
    this.renderStats();
  }

  /** Lines' invented solo: right notes only light up; slips take the feedback card. */
  private handleSolo(r: SoloEvent): void {
    const g = this.session?.grading;
    if (g?.mode !== 'solo' || !this.chart) return;
    // follow along: no score, marks or log; a note played right lights on the staff (kept for a lesson's pass mark)
    const msg = soloMessage(r, this.chart, g.solo);
    if (r.kind === 'solo') {
      this.keyboard.flash(r.midi, msg.tone === 'good' ? 'good' : 'warn');
      if (msg.tone === 'good') { this.scoreHits.add(r.slot.s); this.lightScore(); }
    } else if (r.kind === 'soloGrace') {
      this.keyboard.flash(r.midi, 'good');
    } else if (r.kind !== 'soloMissed') {
      this.keyboard.flash(r.midi, 'warn');
    }
    this.updateHints();
  }

  /** Lines · Runs and Hands together: a note of the right hand's run. Right notes only light up; slips take the feedback card. */
  private handleRun(r: RunEvent): void {
    if (!this.session || !this.chart) return;
    const msg = runMessage(r, this.chart);
    if (msg.main !== undefined) this.setFeedback(msg);
    this.log(msg);
    if (r.kind === 'run') {
      this.setTiming(r.dev);
      this.chartView.mark(r.slot.chartBeat, msg.tone);
      this.keyboard.flash(r.midi, msg.tone === 'miss' ? 'warn' : msg.tone);
    } else if (r.kind === 'runMissed') {
      this.chartView.mark(r.slot.chartBeat, 'miss');
    } else {
      this.keyboard.flash(r.midi, 'warn');
    }
    this.updateHints();
    this.renderStats();
  }

  private handleVoicing(r: VoicingEvent): void {
    const s = this.session;
    if (!s || !this.chart) return;
    const g = s.grading;
    const vg = voicingGraderOf(g);
    if (!vg) return;
    const together = g.mode !== 'voicing'; // Hands together: the chart's marks are the right hand's
    const msg = voicingMessage(r, this.chart, vg.drill, s.cfg.voicingRange);
    if (msg.main !== undefined) {
      this.setFeedback(msg);
      $('fbFig').innerHTML = liveVoicingFigure(r, s.cfg.voicingRange);
    }
    this.log(msg);
    this.playedAt.set(r.change.chartBeat, r);
    this.suggestCache = null;
    this.showShapes(); // the chart's shapes follow what you played
    if (r.kind === 'voicing') {
      if (r.first && !together) this.chartView.mark(r.change.chartBeat, msg.tone);
      for (const n of r.notes) this.keyboard.flash(n, msg.tone === 'miss' ? 'warn' : msg.tone);
      this.updateHints();
    } else if (together) {
      // marks are the run's
    } else if (r.kind === 'voicingHeld') {
      this.chartView.mark(r.change.chartBeat, 'good');
    } else {
      this.chartView.mark(r.change.chartBeat, 'miss');
    }
    this.renderStats();
  }

  private setFeedback(m: Message): void {
    const main = $('fbMain');
    main.className = 'fb-main ' + m.tone;
    main.innerHTML = m.main ?? '';
    $('fbSub').innerHTML = m.sub ?? '';
    $('fbFig').innerHTML = ''; // a voicing's picture is drawn after its message
  }

  private setTiming(dev: number): void {
    const x = 50 + Math.max(-1, Math.min(1, dev / 0.2)) * 50;
    $('tTick').style.left = x + '%';
  }

  private updateTimingZone(): void {
    const w = Math.min(1, TIMING_MS / 200) * 50;
    Object.assign($('tZone').style, { left: 50 - w + '%', width: 2 * w + '%' });
  }

  private log(m: Message): void {
    const d = document.createElement('div');
    d.className = m.tone;
    d.innerHTML = m.log;
    const L = $('log');
    L.prepend(d);
    while (L.children.length > 80) L.lastChild!.remove();
  }

  /**
   * The page's layout follows the session: idle shows the setup (no empty stats), playing folds the sidebar to
   * its icons and makes the chord bigger, done keeps the run's stats and log up until the settings change.
   */
  private setPhase(p: 'idle' | 'playing' | 'done'): void {
    document.body.dataset.phase = p;
  }

  private renderStats(): void {
    if (!this.session) this.setPhase('idle');
    const g = this.session?.grading;
    let blocks: StatBlock[];
    if (g?.mode === 'line') blocks = [...statBlocks(g.grader.summary(), this.settings.mode === 'walking'), ...(g.lh ? lhStatBlocks(g.lh.stats) : [])];
    else if (g?.mode === 'etude') blocks = etudeStatBlocks(g.grader.stats);
    else if (etudeOn(this.settings)) blocks = etudeStatBlocks(NO_ETUDE_STATS);
    else if (g?.mode === 'voicing') blocks = voicingStatBlocks(g.grader.stats);
    else if (g?.mode === 'together') blocks = togetherStatBlocks(g.run.stats, g.voicing.stats);
    else if (g?.mode === 'run') blocks = runStatBlocks(g.grader.stats);
    else if (g?.mode === 'solo') blocks = [...soloStatBlocks(g.grader.stats), ...(g.lh ? lhStatBlocks(g.lh.stats) : [])];
    else if (isSoloDrill(this.settings.exercise) && soloOn(this.settings)) {
      blocks = soloStatBlocks({ played: 0, missed: 0, correct: 0, octave: 0, wrong: 0, offbeat: 0, extras: 0, timing: [] });
      if (this.settings.mode === 'together') blocks.push(...lhStatBlocks({ played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0 }));
    }
    else if (runsOn(this.settings)) {
      const run = { played: 0, missed: 0, correct: 0, off: 0, offbeat: 0, extras: 0, timing: [] };
      blocks = this.settings.mode === 'together' ? togetherStatBlocks(run, { played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0 }) : runStatBlocks(run);
    }
    else if (this.settings.mode === 'together') { // Together · Targets, idle
      blocks = [...statBlocks({ played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0, timing: [], meanMs: 0, sdMs: 0, offbeat: 0, extras: 0 }),
        ...lhStatBlocks({ played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0 })];
    }
    else if (isVoicingDrill(this.settings.exercise)) {
      blocks = voicingStatBlocks({ played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0, extraMoved: 0, common: 0, topMoves: [] });
    } else {
      blocks = statBlocks({ played: 0, missed: 0, correct: 0, vlChecked: 0, vlOk: 0, timing: [], meanMs: 0, sdMs: 0, offbeat: 0, extras: 0 }, this.settings.mode === 'walking');
    }
    $('liveStats').innerHTML = this.statHtml(blocks);
  }
  private statHtml(blocks: StatBlock[]): string {
    return blocks.map((b) => `<div class="stat"><div class="n">${b.value}</div><div class="l">${b.label}</div></div>`).join('');
  }

  private openSummary(blocks: StatBlock[], { paragraphs, worst, worstTitle = 'Chords to work on' }: { paragraphs: string[]; worst: string[]; worstTitle?: string }): void {
    $('sumStats').innerHTML = this.statHtml(blocks);
    let html = paragraphs.map((p) => `<p>${p}</p>`).join('');
    if (worst.length) html += `<p>${worstTitle}:</p><ul>` + worst.map((w) => `<li>${w}</li>`).join('') + '</ul>';
    $('sumText').innerHTML = html;
    $<HTMLDialogElement>('summary').showModal();
  }

  /** Comping report: movement chart (hover for numbers, click or arrow keys to pick a change) and its detail. */
  private renderReport(sum: VoicingSummary, drill: VoicingDrill, session: PracticeSession): void {
    const tl = sum.timeline;
    const el = $('sumReport');
    if (!tl.length) return;
    el.innerHTML = '<div class="rp-title">Hand movement at each chord change <span>semitones · hover for numbers, click for the voicings</span></div>' +
      `<div class="rp-legend">${chartLegend(tl)}</div>` +
      '<div class="rp-scroll"></div><div class="rp-tip" hidden></div><div class="rp-detail"></div>';
    const scroll = el.querySelector<HTMLElement>('.rp-scroll')!;
    scroll.innerHTML = movementChart(tl, Math.max(300, scroll.clientWidth - 8));
    const tip = el.querySelector<HTMLElement>('.rp-tip')!;
    const detail = el.querySelector<HTMLElement>('.rp-detail')!;
    const groups = [...el.querySelectorAll<SVGGElement>('g.mv')];
    const chart = session.cfg.chart;
    const select = (i: number) => {
      groups.forEach((g, k) => g.classList.toggle('sel', k === i));
      const e = tl[i], next = e.kind === 'voicing' ? e.next : undefined;
      detail.innerHTML = changeDetail(e, voicingMessage(e, chart, drill, session.cfg.voicingRange), (notes) => voicingForm(notes, e.change.chord, drill, next));
    };
    groups.forEach((g, i) => {
      g.addEventListener('pointerenter', () => {
        tip.innerHTML = tooltipText(tl[i]);
        tip.hidden = false;
        const r = g.getBoundingClientRect(), box = el.getBoundingClientRect();
        tip.style.left = Math.min(box.width - 180, Math.max(0, r.left - box.left + r.width / 2 - 90)) + 'px';
        tip.style.top = r.top - box.top - 8 + 'px';
      });
      g.addEventListener('pointerleave', () => { tip.hidden = true; });
      g.addEventListener('click', () => select(i));
      g.addEventListener('focus', () => select(i));
      g.addEventListener('keydown', (e) => {
        const k = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
        if (k >= 0 && k < groups.length) { e.preventDefault(); groups[k].focus(); }
      });
    });
    const first = defaultSelection(tl);
    select(first);
    requestAnimationFrame(() => groups[first]?.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  /**
   * Comping: hovering a chord on the chart shows what you last played on it and the suggested voicing, leading
   * from the change before (your voicing there if you played a valid one, else its suggestion).
   */
  private showChangeTip(beat: number | null, label: HTMLElement | null): void {
    const tip = $('chartTip');
    const chart = this.session?.cfg.chart ?? this.chart;
    const hide = () => { tip.hidden = true; this.tipAt = null; };
    // on a neck, with the scales shown: the chord's scale fingered from its root
    if (beat !== null && label && chart && getInstrument(this.settings.instrument).family !== 'piano' && (runsOn(this.settings) || this.settings.chartScales)) {
      const html = this.fingeringTip(chart, beat);
      if (html) { tip.innerHTML = html; tip.classList.remove('why-on'); this.placeTip(beat, label); return; }
    }
    if (beat === null || !label || !chart || !isVoicingDrill(this.settings.exercise)) { hide(); return; }
    const changes = chartChanges(chart);
    const i = changes.findIndex((ch) => ch.start === beat);
    if (i < 0) { hide(); return; }
    const drill = this.session?.grading.mode === 'voicing' ? this.session.grading.grader.drill : getVoicingDrill(this.vid(this.settings.exercise));
    const range = this.session?.cfg.voicingRange ?? this.compRange();
    const mine = this.playedVoicings(changes);
    const all = this.suggestions(chart, drill, range, mine);
    const ch = changes[i];
    const next = nextChordOf(changes, i);
    const why = this.tipTab === 'why' && !drill.walk; // a walk's voicing is simply the next step
    if (this.tipAt?.label !== label) this.tipMore = false;
    const tabs = `<div class="ct-tabs" role="tablist">`
      + `<button type="button" role="tab" data-tab="voicing" aria-selected="${!why}">${icon('keys')}<span>Voicing</span></button>`
      + (drill.walk ? '' : `<button type="button" role="tab" data-tab="why" aria-selected="${why}" data-tip="Why this voicing: how it ranks against the smoothest move and the others">${icon('dial')}<span>Why</span></button>`)
      + `<button type="button" class="ct-x" data-close aria-label="Close" title="Close">×</button></div>`;
    let body: string;
    this.tipRows = [];
    if (why) {
      const ex = explainSuggestion(chart, drill, range, this.settings.suggest, i, all, mine);
      const card = whyCard({
        chord: ch.seg.chord, why: ex.why, from: ex.from, held: ex.held, varied: ex.varied, yours: !!mine(i), ahead: LOOKAHEAD, head: `bar ${ch.seg.bar + 1}`, all: this.tipMore,
        form: (v) => voicingForm(v, ch.seg.chord, drill, next),
        triad: (v) => voicingTriad(v, ch.seg.chord, drill, next),
        bends: (v) => (drill.bendAt !== undefined ? checkVoicing(v, ch.seg.chord, drill, range, next).bends : []),
      });
      body = card.html;
      this.tipRows = card.rows;
    } else {
      const prev = i > 0 ? i - 1 : changes.length - 1;
      const from = i > 0 || this.playedAt.has(changes[prev].start) ? mine(prev) ?? (i > 0 ? all[prev] : []) : [];
      body = changeTip({
        chord: ch.seg.chord, bar: ch.seg.bar, played: this.playedAt.get(beat), suggested: all[i], from,
        held: !!from.length && all[i].join() === from.join(),
        triad: (notes) => voicingTriad(notes, ch.seg.chord, drill, next),
        form: (notes) => voicingForm(notes, ch.seg.chord, drill, next),
      }) + `<p class="ct-start">▶ ${matchMedia('(pointer: coarse)').matches ? 'Tap the chord' : 'Click the chord'} to ${this.session ? 'start again' : 'start'} there</p>`;
    }
    tip.innerHTML = tabs + body;
    tip.classList.toggle('why-on', why);
    this.placeTip(beat, label);
  }

  /**
   * Bass: a chord's scale (as the chart shows it) fingered from its root: the box from a fret below the root on the
   * low E string, five frets, each note by degree. '' if the chord has none.
   */
  private fingeringTip(chart: Chart, beat: number): string {
    const seg = chart.segAt(beat);
    const ch = this.scaleChoices(chart)[seg.index];
    if (!ch) return '';
    const inst = getInstrument(this.settings.instrument);
    const f = rootFingering(inst, seg.chord.root.pc, ch.scale.rels);
    const labels = scaleLabels(ch.scale);
    const notes = noteStrip(scaleNames(ch.scale, seg.chord)); // a cell under each degree
    const root = noteLbl(seg.chord.root.name);
    return `<div class="ct-tabs ct-fhead"><b>${pretty(seg.sym)}</b><span>${root} ${ch.scale.name}${ch.overridden ? ' <small>your pick</small>' : ''}</span>`
      + `<button type="button" class="ct-x" data-close aria-label="Close" title="Close">×</button></div>`
      + `<div class="ct-fing">${degreeStrip({ labels })}${notes}${fretDiagram(inst, f, labels, labels.length === 7)}`
      + `<p class="ct-fcap">From ${root} on the ${simpleName(inst.strings[f.root.string])} string, fret ${f.root.fret}: frets ${f.box.lo}–${f.box.hi}</p></div>`
      + `<p class="ct-start">▶ ${matchMedia('(pointer: coarse)').matches ? 'Tap the chord' : 'Click the chord'} to ${this.session ? 'start again' : 'start'} there</p>`;
  }

  /** The chord's card beside its chord: placed afresh for a new chord, kept where it was for the same one. */
  private placeTip(beat: number, label: HTMLElement): void {
    const tip = $('chartTip');
    tip.hidden = false;
    // A new chord: above it if it fits (else the side with more room, scrolling inside), never over the chord, so
    // the mouse can cross the gap into it. A tab switch: the card's top-left corner stays put and it grows (or shrinks) down and right, sliding up only as far as it must to fit on screen,
    // over the chord if it must (the pointer is in the card by then).
    const same = this.tipAt?.label === label;
    const r = label.getBoundingClientRect();
    tip.style.maxHeight = '';
    const w = tip.offsetWidth, h = tip.offsetHeight;
    // what's on screen (on an iPad, without the browser's bars), below the sticky header (it's drawn over the card)
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const hdr = document.querySelector('header');
    const minTop = (hdr && getComputedStyle(hdr).position === 'sticky' ? Math.max(0, hdr.getBoundingClientRect().bottom) : 0) + 8;
    // a tab switch keeps the left edge too: it grows rightward (shifted back only to stay on screen)
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, same ? parseFloat(tip.style.left) || 8 : r.left + r.width / 2 - w / 2));
    let top: number, fit: number, above: boolean;
    if (same) {
      above = this.tipAt!.above;
      // down from where it was, as far as the screen goes; then up just enough to show it all
      fit = Math.min(h, vh - minTop - 8);
      top = Math.max(minTop, Math.min(parseFloat(tip.style.top) || minTop, vh - fit - 8));
    } else {
      const roomUp = r.top - 8 - minTop, roomDown = vh - r.bottom - 16;
      above = h <= roomUp || roomUp >= roomDown;
      fit = Math.min(h, Math.max(80, above ? roomUp : roomDown));
      top = above ? Math.max(minTop, r.top - fit - 8) : r.bottom + 8;
    }
    Object.assign(tip.style, { left: left + 'px', top: top + 'px', maxHeight: fit + 'px' });
    this.tipAt = { beat, label, above };
  }

  /** The suggested voicing on each change of the chart (cached until the chart or the drill's range changes). */
  /** The drill id a session, the hints and the rules use: the root version when the player allows the root. */
  private vid(id: string): string {
    return drillIdFor(id, strictnessFor(this.settings, id), ruleModesFor(this.settings, id));
  }

  /** A chord's beat as the chart draws it, as played on the time through in view (charts with repeats). */
  private passOf(drawnBeat: number): number {
    const chart = this.session?.cfg.chart ?? this.chart;
    return chart ? passBeat(chart, drawnBeat, this.chartView.playedBar) : drawnBeat;
  }

  /** Your voicing on each change (by index into `changes`) where you played a valid one, or held one over. */
  private playedVoicings(changes: ReturnType<typeof chartChanges>): (k: number) => number[] | undefined {
    return (k) => {
      const e = this.playedAt.get(changes[k].start);
      if (e?.kind === 'voicingHeld') return e.notes;
      return e?.kind === 'voicing' && e.check.ok && e.check.inRange ? e.notes : undefined;
    };
  }

  private suggestions(chart: Chart, drill: VoicingDrill, range: Range, mine?: (k: number) => number[] | undefined): number[][] {
    const key = [drill.id, range.lo, range.hi, range.reach, this.settings.suggest].join();
    if (this.suggestCache?.key !== key) {
      this.suggestCache = { key, voicings: suggestedVoicings(chart, drill, range, this.settings.suggest, mine) };
    }
    return this.suggestCache.voicings;
  }

  // ---------------------------------------------------------------- chord stepper (band stopped)
  /** Step one chord on or back (the ‹ › buttons, ← →): show it, light its targets, and sound it. */
  stepBy(dir: 1 | -1): void {
    if (this.session || this.calib || this.settings.mode === 'monitor') return;
    this.audio.ensure();
    if (!this.chart) this.refreshChart();
    const chart = this.chart;
    if (!chart) return;
    const n = chordStops(chart).length;
    this.step = stepFrom(n, this.step === null ? null : Math.min(this.step, n - 1), dir);
    this.showStep(true);
  }

  /** Draw the stop being stepped on again (after a setting or the chart changed), without sounding it. */
  private refreshStep(): void {
    if (this.step !== null && !this.session) this.showStep(false);
  }

  private showStep(sound: boolean): void {
    const chart = this.chart;
    if (this.session || !chart || this.step === null) return;
    const stops = chordStops(chart);
    if (!stops.length) { this.endStep(); return; }
    const i = this.step = Math.min(this.step, stops.length - 1);
    const st = stops[i];
    this.showChord(st.seg, stops.length > 1 ? stops[(i + 1) % stops.length].seg : null);
    const { bar, beatInBar } = chart.barAt(st.start);
    this.showBeatDots(bar.beats, beatInBar, bar.index);
    this.chartView.highlight(st.start);
    $('stepPos').textContent = `${i + 1} / ${stops.length}`;
    const notes = this.stepHints(chart, stops, i);
    if (sound) this.soundStep(notes);
    if ((soloOn(this.settings) && isSoloDrill(this.settings.exercise)) || this.settings.mode === 'walking' || etudeOn(this.settings)) this.updateScore(); // the score scrubs to the stop
    if (this.settings.mode === 'walking') this.showWalkNeck();
  }

  /** Stepping (band stopped) over a solo: the stop's span, chart beats [from, to) (null: not stepping). */
  private stepSpan(): { from: number; to: number } | null {
    const chart = this.chart;
    if (this.session || this.step === null || !chart) return null;
    const stops = chordStops(chart);
    const i = Math.min(this.step, stops.length - 1);
    if (i < 0) return null;
    return { from: stops[i].start, to: i + 1 < stops.length ? stops[i + 1].start : chart.totalBeats };
  }

  /**
   * The stop's targets, as the drill would show them on that chord: the suggested voicing (Comping; Together's left
   * hand, with the right hand's scale), the chord's scale (Lines · Runs), or the line's next target (Lines). Returns the notes to sound.
   */
  private stepHints(chart: Chart, stops: ChordStop[], i: number): number[] {
    const s = this.settings, st = stops[i], chord = st.seg.chord;
    const show = s.hints;
    this.keyboard.clearHints();
    $('targets').innerHTML = '';
    const label = (m: number) => keyLabel(describe(m, chord).label);
    const spelled = (ms: number[]) => ms.map((m) => noteLbl(spellIn(m, chord))).join(' ');
    if (s.mode === 'play') {
      // Play: the chord itself, its tones lit, sounded close from the root in the middle of the piano
      const root = 48 + mod(chord.root.pc - 48, 12);
      const notes = [...new Set(chord.tonePcs.map((pc) => root + mod(pc - chord.root.pc, 12)))].sort((a, b) => a - b);
      if (show) this.keyboard.showHints({ targets: chord.tonePcs, notes, label });
      return notes;
    }
    if (etudeOn(s)) { // the chord's first hit, both hands
      const h = this.etudeHits().find((x) => x.beat >= st.start - 1e-6);
      if (h && show) this.showHit(h, chord);
      return h ? [...h.lh, ...h.rh] : [];
    }
    const together = s.mode === 'together';
    const voicingId = together ? s.togetherLh : s.exercise;
    if (s.mode !== 'lines' && isVoicingDrill(voicingId)) {
      const drill = getVoicingDrill(this.vid(voicingId)), range = this.compRange();
      const v = this.suggestions(chart, drill, range)[st.change] ?? [];
      const next = stops[(i + 1) % stops.length].seg.chord;
      const how = together ? 'LH' : s.suggest === 'plan' ? 'best' : 'smoothest';
      let rh = '';
      if (show) this.keyboard.showHints({ targets: [], notes: v, label, range: hintWindow(v, range), hand: together ? 'L:' : '' });
      if (together && runsOn(s)) {
        const sc = this.runScales(chart)[st.seg.index];
        if (sc) {
          if (show) this.keyboard.addHints({ targets: sc.pcs, notes: [], label, range: { lo: s.runSplit, hi: s.runTop }, hand: 'R:' });
          rh = ` · RH: <b>${scaleTitle(chord, sc)}</b> (${scaleSpelling(chord, sc)})`;
        }
      }
      if (show) $('targets').innerHTML = this.voicingCard(`${pretty(chord.sym)}${rh}`, chord, drill, range, next, v, how);
      return v;
    }
    if (runsOn(s)) {
      // Lines · Runs: the chord's scale over the run's range, from its root
      const sc = this.runScales(chart)[st.seg.index];
      if (!sc) return [];
      let root = s.runSplit + mod(chord.root.pc - s.runSplit, 12);
      while (!sc.pcs.includes(mod(root, 12))) root++; // a pentatonic without the root: its next note
      if (show) {
        this.keyboard.showHints({ targets: sc.pcs, notes: [root], label, range: { lo: s.runSplit, hi: s.runTop } });
        $('targets').innerHTML = `${pretty(chord.sym)}: <b>${scaleTitle(chord, sc)}</b> (${scaleSpelling(chord, sc)})`;
      }
      return [root]; // a line, not a chord: its first note alone
    }
    if (soloOn(s) && isSoloDrill(s.exercise)) {
      // Solo: the score scrubs to the stop and lights its notes (showStep); nothing sounds, no targets
      return [];
    }
    if (s.mode === 'walking') {
      // Walking: each stop's root (a slash chord's bass), where a bass walks (G1–F♯2)
      const n = WALK_LO + mod(bassPc(chord) - WALK_LO, 12);
      if (show) this.keyboard.showHints({ targets: [bassPc(chord)], notes: [n], label }); // the root lit on the neck; no words under the chord
      return [n];
    }
    // Lines (and the invented solo, which lands on guide tones): the drill's line, nearest target to nearest target
    const pcsOf = (x: ChordStop) => (EXERCISES[s.exercise] ? EXERCISES[s.exercise].targetPcs(x.seg.chord) : x.seg.chord.guidePcs);
    const n = stepLine(stops, pcsOf, Math.max(64, s.split))[i];
    const pcs = pcsOf(st);
    if (show) {
      this.keyboard.showHints({ targets: pcs, notes: [n], label });
      const names = chord.members
        .filter((mb) => pcs.includes(mod(chord.root.pc + mb.semis, 12)))
        .map((mb) => `${noteLbl(mb.name)} (${pretty(mb.label)})`)
        .join(' · ');
      $('targets').innerHTML = `Targets for ${pretty(chord.sym)}: ${names} · line: <b>${spelled([n])}</b>`;
    }
    return [n]; // a line, not a chord: the target alone
  }

  /** Sound a stop for a moment, on the "My notes" synth (or the MIDI output, if my notes go there). */
  private soundStep(notes: number[]): void {
    this.silenceStep();
    for (const m of notes) if (this.sendMine()) this.midiOut.noteOn(m, 80); else this.audio.monitorOn(m, 80);
    this.stepSound = notes;
    this.stepTimer = window.setTimeout(() => this.silenceStep(), 1600);
  }

  private silenceStep(): void {
    clearTimeout(this.stepTimer);
    for (const m of this.stepSound) if (this.sendMine()) this.midiOut.noteOff(m); else this.audio.monitorOff(m);
    this.stepSound = [];
  }

  /** Stop stepping: clear the chord, its targets and the chart's highlight. */
  endStep(): void {
    this.silenceStep();
    if (this.step === null) return;
    this.step = null;
    $('stepPos').textContent = '';
    $('nowChord').textContent = '—';
    $('nextChord').innerHTML = '&nbsp;';
    $('splitCue').hidden = true;
    this.showBeatDots(4, -1);
    this.keyboard.clearHints();
    $('targets').innerHTML = '';
    this.chartView.clearHighlight();
    this.showRoot(null);
    if (!this.session && (soloOn(this.settings) || this.settings.mode === 'walking' || etudeOn(this.settings))) this.updateScore(); // the score back to the top
    if (this.settings.mode === 'walking') this.showWalkNeck(); // nothing being played: the neck clears
  }

  // ---------------------------------------------------------------- now panel + hints
  /** The root of the chord sounding or stepped to (null: none). */
  private rootPc: number | null = null;
  /** The Root pill, and the current chord's root marked on the piano. */
  private showRoot(pc = this.rootPc): void {
    this.rootPc = pc;
    $('rootBtn').setAttribute('aria-pressed', String(this.settings.showRoot));
    this.piano.markRoot(this.settings.showRoot ? pc : null);
  }

  private showChord(seg: Segment, next: Segment | null): void {
    this.showRoot(seg.chord.nc ? null : seg.chord.root.pc);
    $('nowChord').textContent = pretty(seg.sym);
    $('nextChord').innerHTML = next && next !== seg ? `next: <b>${pretty(next.sym)}</b>` : '&nbsp;';
    // 13 → alt: what this half of the split dominant asks for
    const cue = tensionCue(seg.sym, seg.added, next?.sym);
    // the first sentence shows; the rest ("Keep the shape; then …") is a hover
    const full = cue ? pretty(cue).replace('->', '→') : '';
    $('splitCue').textContent = full.split(/(?<=\.)\s/)[0];
    if (full.includes('. ')) $('splitCue').dataset.tip = full; else delete $('splitCue').dataset.tip;
    $('splitCue').hidden = !cue;
  }

  /** The beat dots, and (given a bar of the chart as played) the bar's number as written on the page, of how many. */
  private showBeatDots(beats: number, current: number, bar?: number): void {
    const num = $('barNum');
    num.textContent = bar === undefined ? '' : this.barLabel(bar);
    // voicing drills have no target beats: comp in any rhythm
    const id = this.settings.exercise;
    const step = this.settings.mode === 'play' || isVoicingDrill(id) ? 0 : isRunDrill(id) || isSoloDrill(id) ? 1 : getExercise(id).step;
    const dots = $('beatDots');
    if (dots.children.length !== beats) dots.innerHTML = '<i></i>'.repeat(beats);
    [...dots.children].forEach((d, i) => {
      d.classList.toggle('on', i === current);
      d.classList.toggle('slot', step > 0 && i % step === 0);
    });
  }

  /**
   * The Chord card's line for a suggested voicing: the lead (chord, how it was chosen), a picture of the keys with
   * their note names, and a "?" whose hover holds the recipe (the shapes, what else fits).
   */
  private voicingCard(lead: string, chord: Chord, drill: VoicingDrill, range: Range, next: Chord | undefined, best: number[], how: string): string {
    const recipe = voicingRecipe(chord, drill, range, next).replace(/<\/?b>/g, '');
    const more = ` <span class="more" data-tip="${recipe.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}">?</span>`;
    if (!best.length) return `${lead}: ${recipe.split(/(?<=\.)\s/)[0]}${more}`;
    const names = best.map((m) => noteLbl(spellIn(m, chord)));
    const labels: Record<number, string> = {};
    best.forEach((m, i) => { labels[m] = names[i].replace(/\d+$/, ''); });
    const group = triadGroup(voicingTriad(best, chord, drill, next));
    const f = voicingForm(best, chord, drill, next);
    return `${lead} · ${how}${f ? ` ${abBadge(f)}` : ''}:${more}<div class="tg-fig" data-best="${names.join(' ')}">${miniKeyboard(best, [], keyboardSpan([best]), 'best', { labels, group })}</div>`;
  }

  private updateHints(): void {
    $('hintsBtn').setAttribute('aria-pressed', String(this.settings.hints));
    this.keyboard.clearHints();
    $('targets').innerHTML = '';
    // Comping's hint names the next chord with its voicing: one line, not two
    $('nextChord').hidden = !!this.session && this.settings.hints && this.session.grading.mode === 'voicing';
    if (!this.session || !this.settings.hints) return;
    const g = this.session.grading;
    if (g.mode === 'together') {
      const t = this.session.hintTime();
      const lh = g.voicing.hintFor(t, this.settings.suggest);
      const rh = g.run.hintFor(t);
      const tg = this.session.cfg.together!;
      this.keyboard.addHints({ targets: lh.targets, notes: lh.best, label: (m) => keyLabel(describe(m, lh.chord).label), range: hintWindow(lh.best, this.session.cfg.voicingRange), hand: 'L:', ahead: lh.ahead });
      this.keyboard.addHints({ targets: rh.scale.pcs, notes: rh.next, label: (m) => keyLabel(describe(m, rh.chord).label), range: { lo: tg.split, hi: tg.top }, hand: 'R:' });
      const next = rh.next.map((m) => noteLbl(spellIn(m, rh.chord))).join(' ');
      const lhFor = lh.chord.sym !== rh.chord.sym ? ` (${pretty(lh.chord.sym)})` : ''; // voiced already: the next chord's
      const lhAb = abBadge(voicingForm(lh.best, lh.chord, g.voicing.drill, lh.next));
      const lhBest = lh.best.length ? ` · LH ${!lh.fromPrev ? 'start with' : 'next'}${lhFor}${lhAb ? ` ${lhAb}` : ''}: <b>${lh.best.map((m) => noteLbl(spellIn(m, lh.chord))).join(' ')}</b>` : '';
      $('targets').innerHTML = `${pretty(rh.chord.sym)}: <b>${scaleTitle(rh.chord, rh.scale)}</b> (${scaleSpelling(rh.chord, rh.scale)}) · RH ${rh.started ? 'next' : 'start on'}: <b>${next}</b>${lhBest}`;
      return;
    }
    if (g.mode === 'etude') {
      // Auto-play: its own keys are lit as they sound, so the hints are the hit after, outlined; the card has both
      const at = this.scoreNow / 2, per = g.hits.length, c = this.session.cfg, hit = g.hits[at % per];
      if (this.session.autoNow && at >= 0 && hit) {
        const next = at + 1 < per * c.choruses ? g.hits[(at + 1) % per]! : null, chordOf = (h: EtudeHit) => c.chart.segAt(h.beat).chord;
        if (next) this.showHit(next, chordOf(next), true);
        $('targets').innerHTML = `${pretty(chordOf(hit).sym)}: ${hitText(hit, chordOf(hit))}` + (next ? `<br>Next: ${pretty(chordOf(next).sym)}: ${hitText(next, chordOf(next))}` : '');
      }
      else { const h = g.grader.hintFor(this.session.hintTime()); this.showHit(h.hit, h.chord); }
      return;
    }
    if (g.mode === 'run') {
      const rh = g.grader.hintFor(this.session.hintTime());
      const rc = this.session.cfg.run!;
      this.keyboard.showHints({ targets: rh.scale.pcs, notes: rh.next, label: (m) => keyLabel(describe(m, rh.chord).label), range: { lo: rc.split, hi: rc.top } });
      // the scale only: the next notes change every eighth, too fast to read (the keys light them)
      $('targets').innerHTML = `${pretty(rh.chord.sym)}: <b>${scaleTitle(rh.chord, rh.scale)}</b> (${scaleSpelling(rh.chord, rh.scale)})`;
      return;
    }
    if (g.mode === 'voicing') {
      // Stop & go waits on the chord now, so its hint stays on it till it's voiced; otherwise the card shows the chord
      // after the one sounding, changing once a change (the next: line gives way to it, see showChord)
      const stop = this.session.stopsOn;
      const h = stop ? g.grader.hintFor(this.session.hintTime(), this.settings.suggest) : g.grader.upcomingFor(this.session.hintTime(), this.settings.suggest);
      this.keyboard.showHints({ targets: h.targets, notes: h.best, label: (m) => keyLabel(describe(m, h.chord).label), range: hintWindow(h.best, this.session.cfg.voicingRange), ahead: h.ahead });
      // The card says only what to play: a picture of the keys; the recipe waits behind a "?" hover.
      const how = !h.fromPrev ? 'start with' : this.settings.suggest === 'plan' ? 'best' : 'smoothest';
      const lead = h.last ? `Last: ${pretty(h.chord.sym)}` : `${h.ahead ? 'Next' : 'Play'} <b>${pretty(h.chord.sym)}</b>`;
      $('targets').innerHTML = this.voicingCard(lead, h.chord, g.grader.drill, this.session.cfg.voicingRange, h.next, h.best, how);
      return;
    }
    if (g.mode === 'solo') {
      const h = g.grader.hintFor(this.session.hintTime());
      if (h.next) this.keyboard.showHints({ targets: [], notes: [h.next.midi], label: (m) => keyLabel(describe(m, h.chord).label), hand: g.lh ? 'R:' : '' });
      // Lines: no next notes on the card, they change every note, too fast to read (the score and the keys have them)
      $('targets').innerHTML = g.lh ? (this.chart ? soloHintHtml(h, this.chart) : '') + this.lhHint(g.lh) : '';
      return;
    }
    if (g.mode !== 'line') return;
    const h = g.grader.hintFor(this.session.hintTime());
    this.keyboard.showHints({ targets: h.targets, notes: h.nearest, label: (m) => keyLabel(describe(m, h.chord).label), hand: g.lh ? 'R:' : '' });
    if (h.want) { // Walking: what this beat asks for, and the notes that count
      const notes = h.targets.map((pc) => `<b>${noteLbl(describe(pc, h.next ?? h.chord).name)}</b>`).join(' · ');
      const step = h.nearest.length ? ` · from your last note: <b>${h.nearest.map((m) => noteLbl(spellIn(m, h.chord))).join(' / ')}</b>` : '';
      $('targets').innerHTML = `${pretty(h.chord.sym)}: ${pretty(h.want)}: ${notes}${step}`;
      return;
    }
    const lhText = g.lh ? this.lhHint(g.lh) : '';
    const names = h.chord.members
      .filter((mb) => h.targets.includes(mod(h.chord.root.pc + mb.semis, 12)))
      .map((mb) => `${noteLbl(mb.name)} (${pretty(mb.label)})`)
      .join(' · ');
    const near = h.nearest.length ? ` · nearest: <b>${h.nearest.map((m) => noteLbl(spellIn(m, h.chord))).join(' / ')}</b>` : '';
    $('targets').innerHTML = `Targets for ${pretty(h.chord.sym)}: ${names}${near}${lhText}`;
  }

  /** Exercises: one hit lit on the keys, each note by its hand, and named on the Chord card. */
  private showHit(h: EtudeHit, chord: Chord, ahead = false): void {
    const label = (m: number) => keyLabel(describe(m, chord).label);
    this.keyboard.addHints({ targets: [], notes: h.lh, label, hand: 'L:', ahead });
    this.keyboard.addHints({ targets: [], notes: h.rh, label, hand: 'R:', ahead });
    $('targets').innerHTML = `${pretty(chord.sym)}: ${hitText(h, chord)}`;
  }

  /** Hands together under a line or solo: the left hand's suggested voicing, lit on the keys, and its words for the card. */
  private lhHint(vg: VoicingGrader): string {
    const session = this.session!;
    const lh = vg.hintFor(session.hintTime(), this.settings.suggest);
    this.keyboard.addHints({ targets: lh.targets, notes: lh.best, label: (m) => keyLabel(describe(m, lh.chord).label), range: hintWindow(lh.best, session.cfg.voicingRange), hand: 'L:', ahead: lh.ahead });
    if (!lh.best.length) return '';
    const ab = abBadge(voicingForm(lh.best, lh.chord, vg.drill, lh.next));
    return ` · LH ${!lh.fromPrev ? 'start with' : 'next'} ${pretty(lh.chord.sym)}${ab ? ` ${ab}` : ''}: <b>${lh.best.map((m) => noteLbl(spellIn(m, lh.chord))).join(' ')}</b>`;
  }

  // ---------------------------------------------------------------- calibration
  private calibrate(): void {
    this.audio.ensure();
    if (this.session) this.stop(false);
    const c = new Calibration(this.audio);
    this.calib = c;
    $('calMsg').textContent = 'Play any key exactly on each click (12 clicks)…';
    setTimeout(() => {
      this.calib = null;
      const r = c.result();
      if (!r) { $('calMsg').textContent = 'Not enough taps landed near the clicks. Try again.'; return; }
      this.settings.cal = r.offsetMs;
      saveSettings(this.settings);
      $<HTMLInputElement>('cal').value = String(r.offsetMs);
      $('calMsg').textContent = `Offset set to ${r.offsetMs} ms. Positive means your notes register late.`;
    }, c.durationMs);
  }

  // ---------------------------------------------------------------- controls
  private readChart(): Chart | null {
    if (etudeOn(this.settings)) { // an exercise brings its own chords; the song picked waits as it was
      const c = etudeChart(this.etude(), this.settings.etudeKey);
      this.full = this.fullPlayed = this.written = c;
      return c;
    }
    try {
      const text = $<HTMLTextAreaElement>('chartText').value;
      const k = this.customKeys();
      const full = parseChartText(k ? chartTextInKey(text, k.written, k.play) : text);
      $('chartErr').textContent = '';
      this.full = full;
      const lp = this.activeLoop(), cut = (x: Chart) => (lp ? sliceChart(x, lp[0], lp[1]) : x);
      const c = cut(full), played = this.darkOn() ? this.darkened(full) : full;
      this.fullPlayed = played;
      this.written = c;
      const plain = this.withPractice(played === full ? c : cut(played));
      const voiced = this.dialOn() ? dialChart(plain, this.scaleChoices(plain), this.settings.thinkDial, this.homeKey()) : plain;
      if (voiced !== plain) this.undialled.set(voiced, plain);
      // the player's A/B picks, kept by position in the whole chart, on the chords as played
      const turns = this.settings.mode === 'comping' && isVoicingDrill(this.settings.exercise) && getVoicingDrill(this.settings.exercise).passing;
      return applyFormPicks(turns ? passingDims(voiced) : voiced, this.settings.formPicks[this.settings.preset], c, full, this.loopOffset().seg);
    } catch (e) {
      $('chartErr').textContent = (e as Error).message;
      this.showChartEditor(true);
      return null;
    }
  }

  /** Think's Darkest swaps chords, for the band too: not on Runs, Solo and Walking, which play the chart as written. */
  private darkOn(): boolean {
    const s = this.settings;
    return s.chartThink && s.thinkDial === 'darkest' && !runsOn(s) && !soloOn(s) && s.mode !== 'walking' && s.mode !== 'monitor';
  }

  /** Where the dial's colours could be voiced and graded: Comping, and the left hand under Together's Targets. */
  private dialDrill(): string | null {
    const s = this.settings;
    if (!s.chartThink || (s.thinkDial === 'mine' && (this.path?.activeLesson || this.lessons?.activeLesson))) return null; // a lesson's chords are its own
    return s.mode === 'comping' ? s.exercise : s.mode === 'together' && !runsOn(s) && !soloOn(s) ? s.togetherLh : null;
  }

  /** Whether they are: the drill has colours to play (guide tones and shells sound the same on any setting). */
  private dialOn(): boolean {
    const id = this.dialDrill();
    return !!id && isVoicingDrill(id) && tensionMatters(getVoicingDrill(id));
  }

  /** What Think's dial does to the chart's chords now: another value, another chart. */
  private dialKey(): string {
    const on = this.dialOn() && (this.settings.thinkDial !== 'mine' || this.insideColours());
    return `${this.darkOn() ? 'swaps' : ''} ${on ? this.settings.thinkDial : ''}`;
  }

  /** Whether Inside changes a chord here: a plain dominant into a minor one. */
  private insideColours(): boolean {
    const chart = this.chart && (this.undialled.get(this.chart) ?? this.chart);
    return !!chart && dialChart(chart, this.scaleChoices(chart), 'mine', this.homeKey()) !== chart;
  }

  /** The whole chart with Darkest's altered chords in, but where the player picked a scale for the chord as written. */
  private darkened(full: Chart): Chart {
    const s = this.settings, picks = s.scalePicks[s.preset];
    return darken(full, { loop: chorusCount(s) > 1, ...(picks && { keep: chartScales(full, picks).map((x) => x.overridden) }) });
  }

  /** What the band's piano voices: with Think on, each chord in the dial's colours, as the dial is now. A run, a solo or a bass line on Inside: the chart's. */
  private bandChords(chart: Chart): (seg: Segment) => Chord {
    const made = new Map<Dial, Chord[]>(); // worked out once a setting: the scales can't be picked anew while playing
    return (seg) => {
      const s = this.settings, dial = s.thinkDial;
      if (!s.chartThink || runsOn(s) || soloOn(s) || (dial === 'mine' && this.chartsOwn())) return seg.chord;
      if (!made.has(dial)) { const choices = this.scaleChoices(chart); const c = this.undialled.get(chart) ?? chart; made.set(dial, chart.segments.map((x, i) => voicedChord(x.chord, choices[i]!, dial, raises(c, i, this.homeKey()), oneScale(c, i, dial)))); }
      return made.get(dial)![seg.index] ?? seg.chord;
    };
  }

  /** After Think or its dial changed (`was`: `dialKey` before): new chords need the chart read again, the band stopped. */
  private thinkChanged(was: string): void {
    saveSettings(this.settings);
    this.closeScalePick();
    if (was !== this.dialKey()) { this.stop(false); this.endStep(); return this.refreshChart(); }
    const chart = this.session?.cfg.chart ?? this.chart;
    if (chart) { this.renderChart(chart); this.refreshStep(); }
  }

  /** Comping: the chart reharmonised for practice (Reharm: substitutions, approach chords, sus, 13 → alt). */
  private withPractice(c: Chart): Chart {
    const s = this.settings;
    if (s.mode !== 'comping') return c;
    const tension = s.tension && tensionMatters(getVoicingDrill(s.exercise));
    const subs = this.subOpts();
    if (!tension && s.approach === 'off' && !hasSubs(subs)) return c;
    return reharm(c, { ...subs, tension, alt: s.tensionAlt, override: s.tensionOver, at: s.tensionAt, which: s.tensionWhich, approach: s.approach, loop: chorusCount(s) > 1 });
  }

  /** Reharm's Substitute switches and sus, as the core takes them. */
  private subOpts(): SubOptions {
    const s = this.settings;
    return { secondary: s.secondary, domSub: s.domSub, minorIv: s.minorIv, sus: s.sus };
  }

  // ---------------------------------------------------------------- looping a section
  /** The section being looped, bars [from, to] of the whole chart (clamped to it), or null for the whole chart. */
  private activeLoop(): [number, number] | null {
    const lp = this.settings.loop, full = this.full;
    if (etudeOn(this.settings) || !lp || lp.prog !== this.settings.preset || !full || lp.from >= full.bars.length) return null;
    const to = Math.min(lp.to, full.bars.length - 1);
    return lp.from === 0 && to === full.bars.length - 1 ? null : [lp.from, to];
  }

  /** Where the looped section starts in the whole chart: its first bar and first chord. */
  private loopOffset(): { bar: number; seg: number } {
    const lp = this.activeLoop();
    return lp && this.full ? { bar: lp[0], seg: this.full.bars[lp[0]].segments[0].index } : { bar: 0, seg: 0 };
  }

  /** Loop bars from–to of the whole chart (null: the whole chart). A first loop that would play once plays until stopped. */
  setLoop(range: [number, number] | null): void {
    const s = this.settings;
    this.loopAnchor = null;
    if (etudeOn(s)) return; // an exercise is played whole
    const had = this.activeLoop() !== null;
    s.loop = range ? { prog: s.preset, from: Math.min(...range), to: Math.max(...range) } : null;
    if (range && !had && s.choruses === '1') {
      s.choruses = 'inf';
      $<HTMLSelectElement>('choruses').value = 'inf';
    }
    saveSettings(s);
    this.endStep();
    this.refreshChart();
    this.showSegs();
    this.showSummaries();
  }

  /** The loop pickers (a bar list of the whole chart) and the chart's "looping" banner. */
  private showLoop(): void {
    const full = this.full;
    const lp = this.activeLoop();
    // with repeats, a bar is named as on the page, and which time through: "3 (2/2)"
    const num = (i: number) => {
      const p = full?.form?.played[i];
      return p ? `${p.written + 1}${p.of > 1 ? ` (${p.pass}/${p.of})` : ''}` : String(i + 1);
    };
    const label = (i: number) => {
      const b = full!.bars[i];
      return `${num(i)} · ${pretty(b.segments.map((x) => x.sym).filter((x, k, a) => a.indexOf(x) === k).join(' '))}`;
    };
    const from = $<HTMLSelectElement>('loopFrom'), to = $<HTMLSelectElement>('loopTo');
    const n = full?.bars.length ?? 0;
    const opts = (lo: number) => Array.from({ length: n - lo }, (_, k) => `<option value="${lo + k}">${label(lo + k)}</option>`).join('');
    from.innerHTML = '<option value="">Whole chart</option>' + (full ? opts(0) : '');
    from.value = lp ? String(lp[0]) : '';
    to.innerHTML = full && lp ? opts(lp[0]) : '';
    if (lp) to.value = String(lp[1]);
    $('loopToWrap').hidden = !lp;
    $('loopTag').hidden = !lp;
    const pageN = full?.form?.written.length ?? n;
    $('loopTagText').textContent = lp ? `· looping bar${lp[1] > lp[0] ? `s ${num(lp[0])}–${num(lp[1])}` : ` ${num(lp[0])}`} of ${pageN}` : '';
    this.showLoopHint();
  }

  private showLoopHint(): void {
    const a = this.loopAnchor;
    $('loopHint').hidden = a === null;
    $('loopHint').textContent = a === null ? '' : `· loop from bar ${a + 1}: shift-click its last bar (Esc to cancel)`;
    document.querySelectorAll('#chart .bar.loop-anchor').forEach((b) => b.classList.remove('loop-anchor'));
    if (a !== null) document.getElementById('bar-' + (a - this.loopOffset().bar))?.classList.add('loop-anchor');
  }

  /** Shift-click on a bar of the chart shown: the first click marks the loop's start, the second its end. */
  private shiftPickBar(localBar: number): void {
    if (this.session) return;
    const bar = localBar + this.loopOffset().bar;
    if (this.loopAnchor === null) { this.loopAnchor = bar; this.showLoopHint(); return; }
    this.setLoop([this.loopAnchor, bar]);
  }

  /** 13 → alt does nothing for drills without colours (guide tones, shells): say so, and leave the chart alone. */
  private showTension(): void {
    const s = this.settings;
    const matters = s.mode === 'comping' && isVoicingDrill(s.exercise) && tensionMatters(getVoicingDrill(s.exercise));
    const locked = $<HTMLInputElement>('approach').disabled;
    $<HTMLInputElement>('tension').disabled = !matters || locked;
    for (const id of ['tensionAlt', 'tensionAt', 'tensionWhich']) $<HTMLSelectElement>(id).disabled = !matters || !s.tension || locked;
    $<HTMLInputElement>('tensionOver').disabled = !matters || !s.tension || locked;
    $('tensionRow').classList.toggle('off', !matters);
    $('tensionOpts').hidden = !matters || !s.tension; // 13 → alt's options only while it's on
    this.showSegs();
    this.showTensionList(matters);
  }

  /** The 13 → alt card's list: every dominant in the chart as written, and what happens to it (or why nothing does). */
  private showTensionList(matters: boolean): void {
    const s = this.settings, el = $('tensionList');
    if (s.mode !== 'comping') { el.innerHTML = ''; return; }
    if (!matters) { el.innerHTML = '<p class="tl-note">This drill has no colours: guide tones and shells sound the same natural or altered.</p>'; return; }
    const notes = this.written ? tensionReport(this.written, { ...this.subOpts(), alt: s.tensionAlt, override: s.tensionOver, at: s.tensionAt, which: s.tensionWhich, loop: chorusCount(s) > 1 }) : [];
    if (!notes.length) { el.innerHTML = '<p class="tl-note">No dominant chords in this chart.</p>'; return; }
    const p = (sym: string) => pretty(sym);
    const why = (n: TensionNote): [string, string] => {
      switch (n.why) {
        case 'split': return n.whole ? [p(n.whole), `${p(n.whole)} from its first beat`] : [`${p(n.halves![0])} → ${p(n.halves![1])}`, `${p(n.halves![0])} for ${n.lengths![0]}, then ${p(n.halves![1])} for ${n.lengths![1]}`];
        case 'noResolve': return [`doesn't resolve`, `Goes to ${p(n.next!)}, doesn't resolve${s.tensionWhich === 'resolving' ? ' (Every V splits it)' : ''}`];
        case 'lydian': return [p(n.whole!), `Not going down a 5th, and no ii before it: ${p(n.whole!)} all through`];
        case 'end': return ['last chord', 'Resolves only when the chart repeats (2+ choruses)'];
        case 'short': return ['1 beat', 'One beat: no room to split'];
        case 'slash': return ['slash chord', 'Slash chord: left as written'];
        case 'sus': return ['sus', 'Sus: no 3rd, left as written'];
        case 'altered': return ['as written', 'Written altered already: it stays so all through'];
        case 'written': return ['as written', 'Natural colours written: played as written (Override changes it)'];
      }
    };
    const split = notes.filter((n) => n.why === 'split').length;
    const head = `<p class="tl-head">${split}/${notes.length} dominants ${s.tension ? '' : 'would '}${s.tensionAt === 'whole' ? (s.tension ? 'altered' : 'be altered') : 'split'}</p>`;
    el.classList.toggle('off', !s.tension);
    el.innerHTML = head + '<ul>' + notes.map((n) => {
      const [text, tip] = why(n);
      return `<li class="${n.why === 'split' ? 'tl-split' : 'tl-skip'}" data-tip="${tip}"><span class="tl-bar">${n.bar + 1 + this.loopOffset().bar}</span><b>${p(n.sym)}</b><span class="tl-why">${text}</span></li>`;
    }).join('') + '</ul>';
  }

  private loadPresetIntoText(): void {
    const s = this.settings;
    const p = PRESETS.find((x) => x.id === s.preset);
    const mine = this.savedSelected();
    const text = p ? presetChartText(s.preset, p.fixed ? undefined : s.key === 'default' ? undefined : s.key) : mine ? mine.text : s.customChart;
    $<HTMLTextAreaElement>('chartText').value = text;
    this.showKeys();
    if (!p && !mine) this.showChartEditor(true);
    this.closeNameBox();
    this.showProgActions();
    this.refreshChart();
    this.showSummaries();
  }

  /**
   * Keys of the picked custom or saved chart: the key it's written in (stored, or guessed from its chords)
   * and the key to play it in. Null for a built-in, which uses the shared Key setting.
   */
  private customKeys(): { written: string; play: PlayKey } | null {
    const s = this.settings;
    if (PRESETS.some((p) => p.id === s.preset)) return null;
    const mine = this.savedSelected();
    return mine ? chartKeys(mine.text, mine.key, mine.play) : chartKeys(s.customChart, s.customKey, s.customPlay);
  }

  /** The key the player's own chart is in as played, for its scales: undefined in all 12 keys, or on a built-in (its cadences say). */
  private homeKey(): KeyContext | undefined {
    if (etudeOn(this.settings)) return { tonic: parseKey(this.settings.etudeKey)!.tonic.pc, minor: false };
    const k = this.customKeys(), key = k && k.play !== 'all' ? parseKey(k.play === 'default' ? k.written : k.play) : null;
    return key ? { tonic: key.tonic.pc, minor: key.minor } : undefined;
  }

  /** The key the song is in now (the Key picker's, not the written one) at a bar of the chart shown; null where it has none. */
  private songKeyAt(bar: number): Key | null {
    if (etudeOn(this.settings)) return parseKey(this.settings.etudeKey);
    const s = this.settings, k = this.customKeys(), p = PRESETS.find((x) => x.id === s.preset);
    const from = k ? k.written : p?.fixed ? p.home : p?.defaultKey ?? 'C';
    const play = k ? k.play : p?.fixed ? 'default' : s.key;
    if (!from) return null;
    // a built-in's key is a tonic only: minor if its chords end so
    const minor = !k && !p?.fixed ? parseKey(guessKey(presetChartText(s.preset)))!.minor : parseKey(from)!.minor;
    const key = (name: string): Key | null => { const x = parseKey(name); return x && { tonic: x.tonic, minor }; };
    if (play !== 'all') return key(play === 'default' ? from : play);
    // all 12 keys: the song written out twelve times, round the cycle of 4ths
    const time = Math.floor((this.loopOffset().bar + bar) / ((this.full?.bars.length ?? 12) / 12));
    return key(k ? keyWithTonic(parseKey(from)!.tonic.pc + 5 * time, minor) : CYCLE_KEYS[time] ?? 'C');
  }

  /** Store the custom or saved chart's keys. Picking a key to play in pins the written key, so later edits can't move it. */
  private setCustomKeys(patch: { key?: string; play?: string }): void {
    const k = this.customKeys();
    if (!k) return;
    const key = patch.key ?? k.written;
    const mine = this.savedSelected();
    if (mine) {
      this.saved = updateProgression(this.saved, mine.id, { key, ...(patch.play !== undefined && { play: patch.play }) });
      saveProgressions(this.saved);
    } else {
      this.settings.customKey = key;
      if (patch.play !== undefined) this.settings.customPlay = patch.play;
      saveSettings(this.settings);
    }
  }

  /** The key a built-in is showing in, for saving a copy: its tonic, in the mode its chords end in. */
  private presetWrittenKey(): string {
    const s = this.settings;
    const p = PRESETS.find((x) => x.id === s.preset);
    const text = $<HTMLTextAreaElement>('chartText').value;
    const guess = guessKey(text);
    if (!p || p.fixed) return guess;
    const tonic = s.key === 'all' ? CYCLE_KEYS[0] : s.key === 'default' ? p.defaultKey ?? 'C' : s.key;
    return keyWithTonic(parseKey(tonic)!.tonic.pc, parseKey(guess)!.minor);
  }

  /**
   * The Key picker, and Written in for a custom or saved chart. A built-in offers the cycle's keys and the shared setting;
   * the player's own chart offers its own: as written, all keys, or any key of its mode.
   */
  private showKeys(): void {
    this.showOneChord();
    const s = this.settings;
    const sel = $<HTMLSelectElement>('key');
    const written = $<HTMLSelectElement>('writtenKey');
    const opts = (items: [string, string][]) => items.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    const k = this.customKeys();
    $('writtenRow').hidden = !k;
    if (!k) {
      const p = PRESETS.find((x) => x.id === s.preset);
      sel.innerHTML = opts([['all', 'All 12 keys (cycle of 4ths)'], ['default', 'Default key'], ...CYCLE_KEYS.map((c): [string, string] => [c, noteLbl(c)])]);
      sel.value = s.key;
      sel.disabled = !!this.session || !!p?.fixed;
      return;
    }
    const minor = parseKey(k.written)!.minor;
    sel.innerHTML = opts([
      ['default', `As written (${keyLbl(k.written)})`],
      ['all', 'All 12 keys (cycle of 4ths)'],
      ...keysOfMode(minor).map((c): [string, string] => [c, keyLbl(c)]),
    ]);
    sel.value = k.play;
    sel.disabled = !!this.session;
    written.innerHTML = `<optgroup label="Major">${opts(MAJOR_KEYS.map((c) => [c, keyLbl(c)]))}</optgroup>`
      + `<optgroup label="Minor">${opts(MINOR_KEYS.map((c) => [c, keyLbl(c)]))}</optgroup>`;
    written.value = k.written;
    written.disabled = !!this.session;
  }

  /** The WJD solo the chart comes with (its `soloKey`), when that solo is the one to play (not a stitched one). */
  private ownSolo(): string | null {
    const k = this.savedSelected()?.wjd;
    return k && this.settings.soloTake === 'solo' ? k : null;
  }

  /** The solo card on Lines · Solo, for a chart that comes with its WJD solo: whose, and The solo / Stitched. */
  private showWjdTake(): void {
    if (!this.real) return; // not set up yet
    const k = this.savedSelected()?.wjd, s = this.settings;
    const box = $('wjdTake');
    box.hidden = !k;
    const own = !!k && s.soloTake === 'solo';
    $('soloBox').classList.toggle('own', own);
    if (!k) return;
    const solo = findSolo(this.real.wjd(), k);
    const [performer, title] = k.split('|');
    $('wjdWho').textContent = performer;
    $('wjdWhat').textContent = `${title}${solo ? ` · ${instrumentName(solo.instrument)} · ${Math.round(solo.tempo)} bpm` : ''}`;
    $('soloTakeSolo').textContent = `${performer.split(' ').pop()}'s solo`;
    for (const b of $('soloTakeSeg').querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.v === s.soloTake));
    if (own) this.real.closePanels();
  }

  /**
   * A WJD solo opened from the Changes card's Solos: its chart as one of the player's progressions, linked to it (the
   * same solo again selects the one saved), at the record's tempo, on Lines · Solo playing it.
   */
  private openWjdSolo(solo: WjdSolo): void {
    if (this.session) return;
    const bank = this.real.loaded();
    if (!bank) return;
    this.endStep();
    const same = this.saved.find((p) => p.wjd === solo.key);
    if (same) this.selectProgression(savedValue(same.id));
    else {
      const id = newId();
      this.storeProgressions(addProgression(this.saved, id, `${solo.title} (${solo.performer})`, soloChartText(bank, solo), { key: soloKeyGuess(bank, solo), play: 'default', wjd: solo.key }));
      this.selectProgression(savedValue(id));
    }
    const s = this.settings;
    s.soloTake = 'solo';
    const slider = $<HTMLInputElement>('tempo');
    const bpm = Math.min(+slider.max, Math.max(+slider.min, Math.round(solo.tempo)));
    if (bpm !== s.tempo) { slider.value = String(bpm); slider.dispatchEvent(new Event('input')); }
    if (s.instrument === 'piano' && !(s.mode === 'lines' && s.lineKind === 'solo' && !s.soloLicks)) { s.lineKind = 'solo'; s.soloLicks = false; this.setMode('lines'); }
    s.leadVoice = soloVoice(solo.instrument); // the solo heard in the nearest sound the mixer has
    this.showLeadVoice();
    saveSettings(s);
    this.showSolo();
    this.showSummaries();
  }

  /**
   * A lick opened from Lines · Licks: its bars as the chart, linked to its solo (`SavedProgression.lick`), in the one
   * progression Licks keeps (`settings.lickProg`: each lick opened over the last, the Key picked kept, so All 12 keys
   * stays on from lick to lick; Duplicate keeps one). The tempo stays yours: the record's is often too fast to learn at.
   */
  private openLick(l: Lick): void {
    if (this.session) return;
    const bank = this.real.loaded(), solo = this.real.wjd()[l.solo];
    if (!bank || !solo) return;
    this.endStep();
    this.stopHearing();
    $('nowChord').textContent = '—'; // not the chord the last lick stopped on
    $('nextChord').innerHTML = '&nbsp;';
    const s = this.settings;
    const old = find(this.saved, s.lickProg);
    const id = old?.lick ? old.id : newId();
    const text = unitsChartText(bank, l.unit, l.bars);
    if (s.loop?.prog === savedValue(id)) s.loop = null; // the last lick's bars
    this.storeProgressions(setProgression(this.saved, id, `Lick: ${solo.performer}, ${solo.title}`, text,
      { play: old?.lick ? old.play : 'default', wjd: solo.key, lick: { from: l.from, bars: l.bars } }));
    s.lickProg = id;
    s.soloTake = 'solo';
    s.leadVoice = soloVoice(solo.instrument);
    this.showLeadVoice();
    saveSettings(s);
    this.selectProgression(savedValue(id));
    this.showSolo();
    this.showSummaries();
  }

  /** A lick heard as its player played it, at the tempo set, with a click on each beat; its button again stops it. */
  private hearLick(l: Lick): void {
    const k = -1000 - l.unit; // never a piece of the ribbon
    const was = this.hearing?.k;
    this.stopHearing();
    this.stopMetronome();
    if (was === k) return;
    const bank = this.real.loaded();
    if (!bank) return;
    const heard = lickNotes(bank, l);
    if (!heard.notes.length) return;
    if (this.session) this.stop(false);
    const ctx = this.audio.ensure(), out = this.audio.createSessionOutput();
    const spb = 60 / this.settings.tempo, t0 = ctx.currentTime + 0.08;
    for (const n of heard.notes) this.audio.lead(this.settings.leadVoice, t0 + n.at * spb, n.pitch, Math.max(0.06, n.dur * spb), n.vel / 127, out.lead);
    for (let b = 0; b < heard.beats; b++) this.audio.click(t0 + b * spb, heard.bars.includes(b), out.click);
    const end = Math.max(heard.beats, heard.notes.reduce((a, n) => Math.max(a, n.at + n.dur), 0)) * spb;
    const timer = window.setTimeout(() => this.stopHearing(), (end + 0.4) * 1000);
    this.hearing = { k, stop: () => { clearTimeout(timer); out.kill(); this.licks.setHearing(null); } };
    this.licks.setHearing(l);
  }

  /** The saved progression picked, if one is. */
  private savedSelected(): SavedProgression | undefined {
    const id = savedId(this.settings.preset);
    return id !== null ? find(this.saved, id) : undefined;
  }

  /** The progression picker: built-ins, then the player's own, then the scratch chart. Names go in as text, not HTML. */
  private fillProgressions(): void {
    const sel = $<HTMLSelectElement>('preset');
    sel.replaceChildren();
    const opt = (value: string, label: string) => Object.assign(document.createElement('option'), { value, textContent: label });
    const group = (label: string, opts: HTMLOptionElement[]) => {
      const g = document.createElement('optgroup');
      g.label = label;
      g.append(...opts);
      sel.append(g);
    };
    group('Built-in', PRESETS.map((p) => opt(p.id, p.name)));
    if (this.saved.length) group('My progressions', this.saved.map((p) => opt(savedValue(p.id), p.name)));
    sel.append(opt('custom', 'Custom (edit below)'));
    sel.value = this.settings.preset;
    this.showSongList();
  }

  /** Save… for a built-in or the scratch chart; Rename, Duplicate and Delete for a saved one. */
  private showProgActions(): void {
    const mine = !!this.savedSelected();
    $('progSave').hidden = mine;
    $('progSave').title = this.settings.preset === 'custom' ? 'Save as one of my progressions' : 'Save a copy as one of my progressions';
    for (const id of ['progRename', 'progDup', 'progDelete']) $(id).hidden = !mine;
    this.showSongList();
  }

  /** Which list the Changes card shows: the player's sheets, or the standards of the iReal Pro playlist loaded. */
  private songSrc: SongSrc = (() => { try { const v = localStorage.getItem('driller-changes-src'); return v === 'std' || v === 'solos' ? v : 'mine'; } catch { return 'mine'; } })();

  /** The Solos list's sort and filters, kept between visits. */
  private soloOpts: { sort: SoloSort } & SoloFilter = (() => {
    try { return { sort: 'performer' as SoloSort, ...JSON.parse(localStorage.getItem('driller-solo-list') ?? '{}') }; } catch { return { sort: 'performer' as SoloSort }; }
  })();

  /** The Solos list's sort and filter menus, filled from the solos (each choice with its count) and set to soloOpts. */
  private showSoloOpts(ok: readonly WjdSolo[]): void {
    const o = this.soloOpts, sel = (id: string) => $<HTMLSelectElement>(id);
    fillSelect(sel('spSort'), optionsHtml(SOLO_SORTS), o.sort, o.sort !== 'performer');
    fillSelect(sel('spInst'), optionsHtml(counted(ok.map((x) => x.instrument), instrumentName), 'Any'), o.instrument ?? '');
    fillSelect(sel('spPlayer'), optionsHtml(counted(ok.map((x) => x.performer)), 'Any'), o.performer ?? '');
    const eras = ERAS as readonly string[];
    fillSelect(sel('spEra'), optionsHtml(counted(ok.map((x) => x.style), eraName, (a, b) => eras.indexOf(a) - eras.indexOf(b)), 'Any'), o.era ?? '');
    const bands = TEMPO_BANDS.map((b, i): [string, string] => [String(i), `${b[0]} (${ok.filter((x) => inBand(x, b)).length})`]);
    fillSelect(sel('spTempo'), optionsHtml(bands, 'Any'), o.tempo === undefined ? '' : String(o.tempo));
    $('spOptsClear').hidden = o.sort === 'performer' && !o.instrument && !o.performer && !o.era && o.tempo === undefined;
  }

  /** The Standards list's sort and filters, kept between visits. */
  private stdOpts: { sort: SongSort } & SongFilter = (() => {
    try { return { sort: 'title' as SongSort, ...JSON.parse(localStorage.getItem('driller-std-list') ?? '{}') }; } catch { return { sort: 'title' as SongSort }; }
  })();

  /** The form lengths the Standards list's Length menu offers for this playlist (ones at least 1% of its songs share, two at the least). */
  private stdLengths(bars: ArrayLike<number> | null, n: number): number[] {
    return bars ? formLengths(bars, Math.max(2, Math.round(n / 100))).sort((a, b) => a - b) : [];
  }

  /** The Standards list's sort and filter menus, filled from the playlist (each choice with its count), set to stdOpts. */
  private showStdOpts(songs: readonly IRealSong[], bars: Int16Array | null): void {
    const o = this.stdOpts, sel = (id: string) => $<HTMLSelectElement>(id);
    fillSelect(sel('stdSort'), optionsHtml(SONG_SORTS), o.sort, o.sort !== 'title');
    fillSelect(sel('stdStyle'), optionsHtml(counted(songs.map((x) => x.style)), 'Any'), o.style ?? '');
    fillSelect(sel('stdComposer'), optionsHtml(counted(songs.map((x) => x.composer)), 'Any'), o.composer ?? '');
    const minor = songs.filter((x) => x.key.endsWith('m')).length, major = songs.filter((x) => x.key && !x.key.endsWith('m')).length;
    const keys: [string, string][] = [['major', `Any major (${major})`], ['minor', `Any minor (${minor})`],
      ...counted(songs.map((x) => x.key), songKeyName, (a, b) => keyRank(a) - keyRank(b))];
    fillSelect(sel('stdKey'), optionsHtml(keys, 'Any'), o.key ?? '');
    const len = sel('stdBars');
    if (!bars) fillSelect(len, optionsHtml([], 'Counting…'), '', false);
    else {
      const lengths = this.stdLengths(bars, songs.length), n = new Map<number, number>();
      for (const b of bars) n.set(b, (n.get(b) ?? 0) + 1);
      const other = songs.length - lengths.reduce((a, l) => a + (n.get(l) ?? 0), 0);
      const items: [string, string][] = lengths.map((l) => [String(l), `${l} bars (${n.get(l)})`]);
      if (other) items.push(['other', `Other lengths (${other})`]);
      fillSelect(len, optionsHtml(items, 'Any'), o.bars ?? '');
    }
    len.disabled = !bars;
    $('stdOptsClear').hidden = o.sort === 'title' && !o.style && !o.composer && !o.key && !o.bars;
  }

  /** Whether the Standards list has asked irealpro.com for the main playlists' names (once a page visit). */
  private stdNamesAsked = false;

  /**
   * The Changes card's list, searched: My sheets (my progressions, the built-ins, the Custom chart; a click picks one, through the
   * hidden #preset select, so everything that drives it still does), or Standards (the iReal playlist's songs; a click opens one,
   * as the iReal dialog's Open does). The chart playing is lit.
   */
  private showSongList(): void {
    const std = this.songSrc === 'std', solos = this.songSrc === 'solos';
    $('spMine').setAttribute('aria-pressed', String(this.songSrc === 'mine'));
    $('spStd').setAttribute('aria-pressed', String(std));
    $('spSolos').setAttribute('aria-pressed', String(solos));
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const words = $<HTMLInputElement>('spSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (...t: string[]) => { const hay = t.join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); };
    const row = (attr: string, title: string, sub: string, on: boolean) => `<li ${attr} role="option" aria-selected="${on}"${on ? ' class="on"' : ''}>`
      + `<span class="irl-title">${esc(title)}</span>${sub ? `<span class="irl-sub">${esc(sub)}</span>` : ''}</li>`;
    const head = (t: string, extra = '') => `<li class="sp-group" role="presentation"><span>${esc(t)}</span>${extra}</li>`;
    const none = (t: string) => `<li class="sp-none" role="presentation">${esc(t)}</li>`;
    const list = this.ireal.playlist;
    const empty = std && !list;
    $('spList').hidden = empty;
    $('spStdEmpty').hidden = !empty;
    $('spStdOpts').hidden = !std || !list;
    if (empty) {
      // no playlist yet: Jazz 1460, fetched from irealpro.com; a failure says so, with Try again
      const st = this.ireal.mainState;
      if (st === 'idle') void this.ireal.loadDefault();
      $('spStdMsg').textContent = st === 'error'
        ? (navigator.onLine === false ? 'No connection: the playlists come from irealpro.com.' : 'Couldn\'t get the playlists from irealpro.com just now.')
        : 'Getting Jazz 1460 from irealpro.com…';
      $('spGet').hidden = st !== 'error';
    } else if (std && !this.ireal.mainNames.length && !this.stdNamesAsked) {
      // a playlist kept from before the names were: ask for them once, so the menu can offer the others
      this.stdNamesAsked = true;
      this.ireal.fetchMain().then(() => this.showSongList(), () => { /* the menu offers the one loaded */ });
    }
    $<HTMLInputElement>('spSearch').placeholder = std ? 'Search title, composer, style' : solos ? 'Search player, title, instrument' : 'Search my sheets';
    let html = '';
    // the list may be drawn before the solos' loader exists (the page opening on Solos): "Loading the solos…" till it loads
    const wjd = this.real?.wjd() ?? [];
    $('spSoloOpts').hidden = !solos || !wjd.length;
    if (solos) {
      const all = wjd;
      if (!all.length) {
        html = none('Loading the solos…');
        this.real?.load().then(() => this.showSongList()).catch((e: Error) => { $('spList').innerHTML = none(e.message); }); // no loader yet: drawn again once there is
      } else {
        const cur = this.savedSelected()?.wjd;
        const ok = all.filter((x) => x.playable);
        this.showSoloOpts(ok);
        const o = this.soloOpts;
        const filtered = !!(o.instrument || o.performer || o.era || o.tempo !== undefined);
        const rows = filterSortSolos(ok, o, o.sort).filter((x) => hit(x.performer, x.title, instrumentName(x.instrument), x.style, eraName(x.style)))
          .map((x) => row(`data-w="${x.id}"`, x.title, `${x.performer} · ${instrumentName(x.instrument)} · ${Math.round(x.tempo)} bpm · ${eraName(x.style)} · ${x.bars} bars`, x.key === cur));
        const count = words.length || filtered ? `${rows.length} of ${ok.length}` : `${ok.length} solos`;
        html = head(`Weimar Jazz Database · ${count}`) + (rows.length ? rows.join('') : none('No match'));
      }
    } else if (!std) {
      const cur = this.settings.preset;
      const mine = this.saved.filter((p) => hit(p.name)).map((p) => row(`data-v="${savedValue(p.id)}"`, p.name, p.key ? `in ${keyLbl(p.key)}` : '', savedValue(p.id) === cur));
      const built = PRESETS.filter((p) => hit(p.name)).map((p) => row(`data-v="${p.id}"`, p.name, '', p.id === cur));
      const custom = hit('Custom', 'scratch') ? row('data-v="custom"', 'Custom', 'your own chords: edit them with the pencil', cur === 'custom') : '';
      html += head('My progressions') + (mine.length ? mine.join('') : none(words.length ? 'No match' : 'None saved yet: save a chart, or open a standard'));
      if (built.length) html += head('Built-in') + built.join('');
      if (custom) html += head('Scratch') + custom;
    } else if (list) {
      const cur = this.savedSelected();
      const o = this.stdOpts;
      const bars = this.ireal.bars();
      this.showStdOpts(list.songs, bars);
      const filtered = !!(o.style || o.composer || o.key || (o.bars && bars));
      const order = filterSortSongs(list.songs, o, o.sort, bars, this.stdLengths(bars, list.songs.length));
      const rows = order.flatMap((i) => {
        const song = list.songs[i];
        if (!hit(song.title, song.composer, song.style)) return [];
        const sub = songSub(song) + (bars?.[i] ? ` · ${bars[i]} bars` : '');
        return [row(`data-s="${i}"`, song.title, sub, !!cur && (cur.name === song.title || cur.name.startsWith(`${song.title} (`)))];
      });
      const count = this.ireal.mainState === 'loading' ? 'Loading…' : words.length || filtered ? `${rows.length} of ${list.songs.length}` : `${list.songs.length} songs`;
      // the playlist menu: iReal Pro's main playlists (the one loaded picked), and a way to another by its link
      const names = this.ireal.mainNames;
      const pls: [string, string][] = names.map((p) => [`m:${p.name}`, p.name]);
      const isMain = names.some((p) => p.name === list.name);
      if (!isMain) pls.unshift(['cur', list.name]);
      pls.push(['dlg', 'Paste or drop a link…']);
      const menu = `<select data-pl class="sp-pl" aria-label="Playlist" title="Which iReal Pro playlist">`
        + pls.map(([v, t]) => `<option value="${esc(v)}"${v === (isMain ? `m:${list.name}` : 'cur') ? ' selected' : ''}>${esc(t)}</option>`).join('') + '</select>';
      html = `<li class="sp-group sp-plrow" role="presentation">${menu}<span>${esc(count)}</span></li>` + (rows.length ? rows.join('') : none('No match'));
    }
    const ul = $('spList');
    if (ul.innerHTML !== html) ul.innerHTML = html;
  }

  /** A row of the Changes card's list clicked: a sheet picked, or a standard opened. */
  private pickSongRow(li: HTMLElement): void {
    if (this.session) return;
    if (li.dataset.w !== undefined) {
      const solo = this.real.wjd()[+li.dataset.w];
      if (solo) this.openWjdSolo(solo);
      return;
    }
    if (li.dataset.v !== undefined) {
      const sel = $<HTMLSelectElement>('preset');
      if (sel.value === li.dataset.v) return;
      sel.value = li.dataset.v;
      sel.dispatchEvent(new Event('input'));
      return;
    }
    const i = +(li.dataset.s ?? -1);
    const song = this.ireal.playlist?.songs[i], text = this.ireal.textOf(i);
    if (!song) return;
    if (!text) { $('chartErr').textContent = `Can't read “${song.title}” from iReal Pro.`; return; }
    $('chartErr').textContent = '';
    this.openIRealSong(song, text);
  }

  private initSongList(): void {
    const setSrc = (src: SongSrc) => {
      if (this.songSrc === src) return;
      this.songSrc = src;
      try { localStorage.setItem('driller-changes-src', src); } catch { /* not kept */ }
      $<HTMLInputElement>('spSearch').value = '';
      this.showSongList();
      $('spList').scrollTop = 0;
    };
    $('spMine').addEventListener('click', () => setSrc('mine'));
    $('spStd').addEventListener('click', () => setSrc('std'));
    $('spSolos').addEventListener('click', () => setSrc('solos'));
    for (const b of $('soloTakeSeg').querySelectorAll<HTMLButtonElement>('button')) {
      b.addEventListener('click', () => {
        b.blur();
        if (this.session || this.settings.soloTake === b.dataset.v) return;
        this.settings.soloTake = b.dataset.v as 'solo' | 'stitched';
        saveSettings(this.settings);
        this.stopHearing();
        this.showSolo();
        this.showDice();
        this.showStitches();
      });
    }
    $('spSearch').addEventListener('input', () => { this.showSongList(); $('spList').scrollTop = 0; });
    const setSoloOpts = (next: { sort: SoloSort } & SoloFilter) => {
      this.soloOpts = next;
      try { localStorage.setItem('driller-solo-list', JSON.stringify(next)); } catch { /* not kept */ }
      this.showSongList();
      $('spList').scrollTop = 0;
    };
    const readSoloOpts = (): { sort: SoloSort } & SoloFilter => {
      const v = (id: string) => $<HTMLSelectElement>(id).value || undefined;
      const tempo = v('spTempo');
      return { sort: (v('spSort') ?? 'performer') as SoloSort, instrument: v('spInst'), performer: v('spPlayer'), era: v('spEra'), tempo: tempo === undefined ? undefined : +tempo };
    };
    for (const id of ['spSort', 'spInst', 'spPlayer', 'spEra', 'spTempo']) $(id).addEventListener('change', () => setSoloOpts(readSoloOpts()));
    $('spOptsClear').addEventListener('click', () => setSoloOpts({ sort: 'performer' }));
    $('spSearch').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const li = $('spList').querySelector<HTMLElement>('li[data-v], li[data-s], li[data-w]');
      if (li) this.pickSongRow(li);
    });
    $('spList').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const li = t.closest<HTMLElement>('li[data-v], li[data-s], li[data-w]');
      if (li) this.pickSongRow(li);
    });
    $('spGet').addEventListener('click', () => { this.ireal.mainState = 'idle'; this.showSongList(); });
    // the Standards list's playlist menu: a main playlist loads (fetched if need be); "Paste or drop a link…", the dialog
    $('spList').addEventListener('change', (e) => {
      const t = e.target as HTMLSelectElement;
      if (!t.matches('select[data-pl]')) return;
      const v = t.value;
      if (v === 'dlg') { this.showSongList(); $('irealBtn').click(); return; }
      if (v.startsWith('m:')) void this.ireal.loadMain(v.slice(2)).then(() => { $('spList').scrollTop = 0; });
    });
    const setStdOpts = (next: { sort: SongSort } & SongFilter) => {
      this.stdOpts = next;
      try { localStorage.setItem('driller-std-list', JSON.stringify(next)); } catch { /* not kept */ }
      this.showSongList();
      $('spList').scrollTop = 0;
    };
    const readStdOpts = (): { sort: SongSort } & SongFilter => {
      const v = (id: string) => $<HTMLSelectElement>(id).value || undefined;
      return { sort: (v('stdSort') ?? 'title') as SongSort, style: v('stdStyle'), composer: v('stdComposer'), key: v('stdKey'), bars: v('stdBars') };
    };
    for (const id of ['stdSort', 'stdStyle', 'stdComposer', 'stdKey', 'stdBars']) $(id).addEventListener('change', () => setStdOpts(readStdOpts()));
    $('stdOptsClear').addEventListener('click', () => setStdOpts({ sort: 'title' }));
    this.ireal.onChange = () => this.showSongList();
    this.showSongList();
  }

  private openNameBox(kind: 'save' | 'rename'): void {
    const s = this.settings;
    const mine = this.savedSelected();
    const p = PRESETS.find((x) => x.id === s.preset);
    const keyName = !p || p.fixed ? '' : s.key === 'all' ? ' (all keys)' : ` in ${noteLbl(s.key === 'default' ? p.defaultKey ?? 'C' : s.key)}`;
    const name = kind === 'rename' ? mine?.name ?? '' : p ? p.name + keyName : 'My progression';
    this.naming = kind;
    $('progNameRow').hidden = false;
    $('progNameOk').textContent = kind === 'rename' ? 'Rename' : 'Save';
    const box = $<HTMLInputElement>('progName');
    box.value = name;
    box.focus();
    box.select();
  }

  private closeNameBox(): void {
    this.naming = null;
    $('progNameRow').hidden = true;
  }

  private commitName(): void {
    const name = $<HTMLInputElement>('progName').value;
    const mine = this.savedSelected();
    if (this.naming === 'rename' && mine) {
      this.storeProgressions(updateProgression(this.saved, mine.id, { name }));
    } else if (this.naming === 'save') {
      const id = newId();
      const k = this.customKeys();
      const keys = k ? { key: k.written, play: k.play } : { key: this.presetWrittenKey(), play: 'default' };
      this.storeProgressions(addProgression(this.saved, id, name, $<HTMLTextAreaElement>('chartText').value, keys));
      this.selectProgression(savedValue(id));
    }
    this.closeNameBox();
    this.showSummaries();
  }

  /** An iReal Pro song picked: one of the player's progressions, in its key (the same song again is the one saved). */
  private openIRealSong(song: IRealSong, text: string): void {
    if (this.session) return;
    this.endStep();
    const same = this.saved.find((p) => p.text === text && (p.name === song.title || p.name.startsWith(`${song.title} (`)));
    if (same) this.selectProgression(savedValue(same.id));
    else {
      const id = newId();
      this.storeProgressions(addProgression(this.saved, id, song.title, text, { ...(song.key && { key: song.key }), play: 'default' }));
      this.selectProgression(savedValue(id));
    }
    this.showSummaries();
  }

  private duplicateSaved(): void {
    const mine = this.savedSelected();
    if (!mine) return;
    const id = newId();
    this.storeProgressions(duplicateProgression(this.saved, mine.id, id));
    this.selectProgression(savedValue(id));
    this.openNameBox('rename'); // the copy's name is the first thing you'd change
  }

  /** Delete after asking; its chords stay in the box as the Custom chart, so nothing is lost by a slip. */
  private deleteSaved(): void {
    const mine = this.savedSelected();
    if (!mine || !confirm(`Delete “${mine.name}”? Its chords stay in the Custom chart until you change them.`)) return;
    const k = chartKeys(mine.text, mine.key, mine.play);
    this.storeProgressions(removeProgression(this.saved, mine.id));
    Object.assign(this.settings, { customChart: mine.text, customKey: k.written, customPlay: k.play });
    this.selectProgression('custom');
  }

  private storeProgressions(list: SavedProgression[]): void {
    this.saved = list;
    saveProgressions(list);
    this.fillProgressions();
  }

  private selectProgression(value: string): void {
    this.settings.preset = value;
    saveSettings(this.settings);
    $<HTMLSelectElement>('preset').value = value;
    this.loadPresetIntoText();
  }

  private refreshChart(): void {
    const c = this.readChart();
    this.showPath();
    if (c) { this.chart = c; this.renderChart(c); }
    this.showLoop();
    this.showTension(); // the 13 → alt card lists this chart's dominants
    this.refreshStep(); // the chart redrew: light the stop again
    this.showRules(); // which of this chart's chords need an exception
  }

  // ---------------------------------------------------------------- the song's path
  /** The song open, whole and as written, for its path: in the key it's played in (all 12 keys: the one it's written in). */
  private pathSong(): Song | null {
    if (etudeOn(this.settings)) return null;
    const s = this.settings, p = PRESETS.find((x) => x.id === s.preset), k = this.customKeys();
    let chart = this.full;
    const all = k ? k.play === 'all' : !p!.fixed && s.key === 'all';
    try { if (all) chart = parseChartText(k ? this.savedSelected()?.text ?? s.customChart : presetChartText(s.preset)); } catch { return null; }
    return chart && { key: songKey(s.preset, s.customChart), preset: s.preset, chart, loop: chorusCount(s) > 1, picks: all ? undefined : s.scalePicks[s.preset], home: this.homeKey() };
  }

  /** The Path card and its button, for the song open. */
  private showPath(): void {
    $('pathBtn').setAttribute('aria-pressed', String(this.settings.songPath));
    this.path?.render();
    this.fitChart();
  }

  /** Line drills mark their target beats; voicing drills mark each chord change. */
  private renderChart(c: Chart): void {
    this.playedAt.clear(); // the beats were this chart's
    this.suggestCache = null;
    const id = this.settings.exercise;
    // each chord's scale under it, clicked for its notes or another: always on Runs (the run is in it), else the Modes switch
    const runs = runsOn(this.settings);
    $('scalesBtn').hidden = runs || this.settings.mode === 'monitor';
    $('scalesBtn').setAttribute('aria-pressed', String(this.settings.chartScales));
    let scale: Parameters<ChartView['render']>[2];
    if (runs || this.settings.chartScales) {
      const choices = this.scaleChoices(c);
      scale = (i) => {
        const ch = choices[i];
        const seg = c.segments[i];
        const shown = this.modeShown(c, i, ch), dialled = shown !== ch.scale;
        const title = `${noteLbl(seg.chord.root.name)} ${shown.name}: ${scaleNames(shown, seg.chord).map(noteLbl).join(' ')}`
          + (dialled ? ` (Think's dial; the chart's own is ${ch.scale.name})` : ch.overridden ? ' (your pick)' : ' (suggested)') + '. Click for its notes, or another.';
        return { name: shortName(shown.id), title, own: ch.overridden };
      };
    }
    // the shape to think of over each chord, and where it starts: the Think switch
    $('thinkBtn').hidden = this.settings.mode === 'monitor';
    $('thinkBtn').setAttribute('aria-pressed', String(this.settings.chartThink));
    $('thinkDial').hidden = $('thinkBtn').hidden || !this.settings.chartThink;
    $('dialInfo').hidden = $('thinkDial').hidden;
    $('dialNote').hidden = !this.dialDrill() || this.dialOn() || this.settings.thinkDial === 'mine';
    $<HTMLSelectElement>('thinkDial').value = this.settings.thinkDial;
    const choices = this.settings.chartThink ? this.scaleChoices(c) : null;
    const thinks = choices?.map((_, i) => this.thinkAt(c, i, choices));
    const keys = thinks && keyRuns(c, thinks);
    const blues = thinks && this.bluesAt(c);
    const think = thinks ? (i: number) => thinkTag(thinks[i]!, blues?.[i], scaleStart(c.segments[i]!.chord, thinks[i]!, keys?.[i])) : undefined;
    const degree = (i: number) => {
      const key = this.songKeyAt(c.segments[i]!.bar);
      return key ? chordRole(c, i, key) : { full: '', short: '', own: '' };
    };
    if (this.settings.mode === 'play') {
      this.chartView.render(c, () => false, scale, think, keys, degree); // Play: no target beats, only the changes
    } else if (runs) {
      this.chartView.render(c, () => true, scale, think, keys, degree); // every beat carries run notes
    } else if (etudeOn(this.settings)) {
      this.chartView.render(c, () => true, scale, think, keys, degree);
    } else if (isVoicingDrill(id)) {
      const starts = new Set(chartChanges(c).map((ch) => ch.start)); // every chord change and bar line
      this.chartView.render(c, (b) => starts.has(b), scale, think, keys, degree);
    } else if (isSoloDrill(id)) {
      this.chartView.render(c, () => true, scale, think, keys, degree); // the solo has notes on any beat
    } else {
      const step = getExercise(id).step;
      this.chartView.render(c, (b) => (b - c.barAt(b).bar.startBeat) % step === 0, scale, think, keys, degree);
    }
    this.showShapes();
  }

  // ---------------------------------------------------------------- runs (Lines · Runs, Hands together): chord scales
  /** Each chord's scale on this chart: suggested, or the player's pick for this progression. */
  /** A bar of the chart being played (a loop's, if one is on) as numbered on the page: a repeat's bars keep theirs. */
  private barLabel(index: number): string {
    const full = this.full;
    if (!full) return `Bar ${index + 1}`;
    const i = (this.activeLoop()?.[0] ?? 0) + index;
    const page = full.form ? full.form.played[i]?.written ?? i : i;
    return `Bar ${page + 1} / ${pageBars(full).length}`;
  }

  private scaleChoices(chart: Chart, s: Settings = this.settings): ScaleChoice[] {
    chart = this.undialled.get(chart) ?? chart;
    // Comping's practice chords (approach, 13 → alt) shift the positions picks are kept by: suggestions only
    if (chart.segments.some((sg) => sg.added && sg.added !== 'dark')) return chartScales(chart, {}, this.homeKey());
    const picks = etudeOn(s) ? undefined : s.scalePicks[s.preset];
    // picks are kept by position in the whole chart: a looped section reads its share, suggested in the whole chart's context
    if (!this.activeLoop() || !this.full) return chartScales(chart, picks, this.homeKey());
    const off = this.loopOffset().seg;
    return chartScales(this.fullPlayed ?? this.full, picks, this.homeKey()).slice(off, off + chart.segments.length);
  }

  /** The scales a run goes through: the chart's, or on a run of fewer notes (pentatonic, minor 6th, blues) those. */
  private runScales(chart: Chart): ScaleChoice[] {
    const all = this.scaleChoices(chart), id = this.settings.exercise;
    return runsOn(this.settings) && isRunDrill(id) && getRunDrill(id).notes ? all.map((c, i) => runScale(getRunDrill(id).notes, c, chart.segments[i]!.chord, (this.full ?? chart).segments[0]!.chord.root.pc)) : all;
  }

  /** Think's scale over a chord, as far out as the dial is set. */
  private dialled(chart: Chart, i: number, ch: ScaleChoice): Scale {
    if (this.settings.thinkDial === 'mine' && this.chartsOwn()) return ch.scale; // what is played there, and graded
    const c = this.undialled.get(chart) ?? chart;
    return dialScale(c.segments[i]!.chord, ch, this.settings.thinkDial, raises(c, i, this.homeKey()), oneScale(c, i, this.settings.thinkDial));
  }

  /** A run, a solo or a bass line: played on the chart's own scales, whatever the dial says. */
  private chartsOwn(): boolean { const s = this.settings; return runsOn(s) || soloOn(s) || s.mode === 'walking'; }

  /**
   * The mode named under a chord: with Think on, the one its scale is from the chord's root, so the two lines agree (Bm7b5
   * on the Colourful dial: Locrian ♮2, D melodic minor). The chart's own where the drill plays it: a run, a solo, a bass line.
   */
  private modeShown(chart: Chart, i: number, ch: ScaleChoice): Scale {
    return !this.settings.chartThink || this.chartsOwn() ? ch.scale : this.dialled(chart, i, ch);
  }

  /** The scale picker under a chord: the scales that fit it, the suggested one marked. */
  private openScalePick(i: number, anchor: HTMLElement): void {
    const chart = this.chart;
    const pop = $('scalePick');
    if (!chart) return;
    const segs = (this.undialled.get(chart) ?? chart).segments, seg = segs[i]!; // the chord before the dial's colours: every scale it takes, the pick kept by it
    const choices = this.scaleChoices(chart);
    const ch = choices[i], shown = this.modeShown(chart, i, ch);
    // what each chord gets with nothing picked: the dial's scale where the mode follows it, else the chart's
    const unpicked = (j: number) => this.modeShown(chart, j, { ...choices[j]!, scale: getScale(choices[j]!.suggested), overridden: false });
    const base = unpicked(i), dial = base.id === ch.suggested ? '' : DIALS.find((d) => d.id === this.settings.thinkDial)!.name;
    const inside = dialScale(seg.chord, { ...ch, scale: getScale(ch.suggested), overridden: false }, 'mine', raises(this.undialled.get(chart) ?? chart, i, this.homeKey())).id;
    // the dial's first, though it bends the chord (Lydian augmented over a plain maj7)
    const list = [base, ...scalesFor(seg.chord, ch.suggested).filter((sc) => sc !== base)];
    if (!list.includes(shown)) list.push(shown);
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    // while playing it's a reference: the notes, no picking (the session runs on the scales it started with)
    const added = segs.some((sg) => sg.added && sg.added !== 'dark');
    const playing = !!this.session || added;
    pop.setAttribute('aria-label', 'Scale');
    pop.innerHTML = `<h3>${esc(pretty(seg.sym))} · ${runsOn(this.settings) ? 'scale for the run' : 'scale'}${playing ? ` <small>${added ? 'suggested over the practice chords' : 'stop to pick another'}</small>` : ''}</h3>`
      + list.filter((sc) => !playing || sc === shown).map((sc) =>
        `<button type="button" data-scale="${sc.id}" class="${sc === shown ? 'on' : ''}"${playing ? ' disabled' : ''}>`
        + `<span class="nm">${noteLbl(seg.chord.root.name)} ${sc.name}${sc === base ? ` <small>suggested${dial && `, ${dial}`}</small>` : dial && sc.id === inside ? ' <small>Inside</small>' : ''}</span>`
        + `<span class="sp-deg">${degreeStrip({ labels: scaleLabels(sc) })}</span>`
        + `<span class="nt">${noteStrip(scaleNames(sc, seg.chord))}</span></button>`).join('');
    pop.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const top = r.bottom + 6 + h <= window.innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - h - 6);
    Object.assign(pop.style, { left: left + 'px', top: top + 'px' });
    pop.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-scale]');
      if (!b || playing) return;
      // the pick goes to the whole chord: every bar of it, when it's held over several
      let picks = this.settings.scalePicks[this.settings.preset] ?? {};
      for (let j = i; j < segs.length && segs[j]!.sym === seg.sym; j++) {
        picks = pickScale(picks, j + this.loopOffset().seg, segs[j]!, b.dataset.scale!, unpicked(j).id);
      }
      if (Object.keys(picks).length) this.settings.scalePicks[this.settings.preset] = picks;
      else delete this.settings.scalePicks[this.settings.preset];
      saveSettings(this.settings);
      this.closeScalePick();
      if (this.dialOn()) { this.endStep(); this.refreshChart(); } else this.renderChart(chart); // on the dial, the scale picked is in the chord
      this.showDice(); // the solo would be made over the new scale: the dice lights (Regular)
      this.showStitches(); // Fit: the same bars, their chord tones moved into it at once
    };
  }

  /** What to think of over a chord of the chart, as far out as the dial is set. */
  private thinkAt(chart: Chart, i: number, choices: ScaleChoice[], next?: Chord): Think {
    const c = chart.segments[i]!.chord, dial = this.settings.thinkDial;
    return thinkOf(c, this.dialled(chart, i, choices[i]!), next, localKey(chart, i, this.homeKey()), dial);
  }

  /** The one blues scale over a stretch, by segment; none where the chart's own scales are what's played and graded. */
  private bluesAt(chart: Chart): ReturnType<typeof bluesOver> | null {
    return this.chartsOwn() ? null : bluesOver(chart, this.settings.thinkDial, (i) => this.songKeyAt(chart.segments[i]!.bar)?.tonic.pc);
  }

  /** Think's card under a chord: the shape and scale to think of over it, and how each is reached. */
  private openThink(i: number, anchor: HTMLElement): void {
    const chart = this.session?.cfg.chart ?? this.chart, pop = $('scalePick'), seg = chart?.segments[i];
    if (!chart || !seg) return;
    const next = nextChord(chart, i);
    pop.setAttribute('aria-label', 'Think');
    const choices = this.scaleChoices(chart), run = keyRuns(chart, choices.map((_, k) => this.thinkAt(chart, k, choices)))[i];
    const to = next && !next.nc ? chart.segments.findIndex((s) => s.chord === next) : -1;
    const ways = to < 0 ? undefined : waysInto(next!, this.dialled(chart, to, choices[to]!));
    this.stopWay();
    pop.innerHTML = thinkCard(this.thinkAt(chart, i, choices, next), seg.chord, next, getInstrument(this.settings.instrument).family === 'piano', run, ways, !this.session, this.bluesAt(chart)?.[i]);
    pop.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-way]'), w = b && ways?.ways[Number(b.dataset.way)];
      if (!b || !w || !next) return;
      for (const x of pop.querySelectorAll('button[data-way]')) x.setAttribute('aria-pressed', String(x === b));
      const kbd = pop.querySelector('.th-way-kbd');
      if (kbd) kbd.innerHTML = wayKeyboard(w);
      this.stopWay();
      if (!this.session) this.wayTimers = heardWay(w, seg.chord, next, this.settings.tempo).map((s) => window.setTimeout(() => this.playNotes(s.notes, s.ms), s.at));
    };
    pop.hidden = false;
    this.placePop(pop, anchor);
    // the reading list makes the card taller: keep it on screen, and scroll to the list where the card can't show it all
    const read = pop.querySelector<HTMLDetailsElement>('.th-read')!;
    read.addEventListener('toggle', () => {
      if (anchor.isConnected) this.placePop(pop, anchor);
      if (read.open) pop.scrollTop += read.getBoundingClientRect().top - pop.getBoundingClientRect().top;
    });
  }

  private closeScalePick(): void { $('scalePick').hidden = true; this.stopWay(); }

  /** Think's way in being heard: its notes still to come. */
  private wayTimers: number[] = [];
  private stopWay(): void { for (const t of this.wayTimers) clearTimeout(t); this.wayTimers = []; }

  /** A popover under its anchor (above it if there's no room), kept on screen. */
  private placePop(pop: HTMLElement, anchor: HTMLElement): void {
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const top = r.bottom + 6 + h <= window.innerHeight - 8 ? r.bottom + 6 : Math.max(8, r.top - h - 6);
    Object.assign(pop.style, { left: left + 'px', top: top + 'px' });
  }

  /**
   * The A/B picker under a chord's shape: the chord's voicing as the plan would have it, in its A form and its B form,
   * each on a small keyboard; ▶ hears one, a click picks it for this chord in this progression (Auto: the plan
   * decides). The pick is this bar's alone (a chord repeated over bars takes a pick per bar), saved with the progression.
   */
  private openFormPick(beat: number, anchor: HTMLElement): void {
    const chart = this.chart, written = this.written, full = this.full;
    const s = this.settings;
    const id = s.mode === 'comping' ? s.exercise : s.mode === 'together' ? s.togetherLh : '';
    if (!chart || !written || !full || this.session || !isVoicingDrill(id)) return;
    const drill = getVoicingDrill(this.vid(id));
    const range = this.compRange();
    const seg = chart.segAt(beat);
    const idx = writtenIndexes(chart, written, this.loopOffset().seg);
    const at = idx[seg.index];
    if (at === null) return;
    // this bar's chord only: a chord repeated over bars is picked bar by bar
    const run = [at];
    const segsOf = chart.segments.filter((g) => idx[g.index] !== null && run.includes(idx[g.index]!));
    const change = chartChanges(chart).findIndex((ch) => ch.start === seg.startBeat);
    if (change < 0) return;
    // the plan with this chord in each form (and as the plan likes it)
    const saved = segsOf.map((g) => g.chord);
    const plan = (form: 'A' | 'B' | null): number[] => {
      segsOf.forEach((g, k) => { g.chord = form ? { ...saved[k], form } : (({ form: _f, ...rest }) => rest)(saved[k]); });
      const v = suggestedVoicings(chart, drill, range, s.suggest)[change] ?? [];
      segsOf.forEach((g, k) => { g.chord = saved[k]; });
      return v;
    };
    const opts = (['auto', 'A', 'B'] as const).map((f) => {
      const notes = plan(f === 'auto' ? null : f);
      const form = voicingForm(notes, seg.chord, drill);
      return { f, notes, form, ok: f === 'auto' || form === f };
    });
    const current = seg.chord.form ?? 'auto';
    const span = shapeSpan(opts.flatMap((o) => o.notes)); // the three on the same keys, to compare
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const label = { auto: 'Auto', A: 'A form', B: 'B form' };
    const words = { auto: 'the plan picks the smoother', A: 'the 3rd under the 7th', B: 'the 7th under the 3rd' };
    const pop = $('scalePick');
    pop.setAttribute('aria-label', 'Voicing form');
    pop.innerHTML = `<h3>${esc(pretty(seg.sym))} · voicing form</h3>` + opts.map((o) => {
      const kbd = o.notes.length ? shapeKeys(o.notes, seg.chord, false, null, o.form, span).html : '';
      const nm = `${label[o.f]}${o.f === 'auto' && o.form ? ` <small>${o.form} here</small>` : ''}`;
      return `<div class="fp-row${o.f === current ? ' on' : ''}${o.ok ? '' : ' none'}" data-row="${o.f}">`
        + `<button type="button" class="fp-pick" data-form="${o.f}"${o.ok ? '' : ' disabled'}><span class="nm">${nm}</span>`
        + `<span class="nt">${o.ok ? words[o.f] : `no ${o.f} form here`}</span></button>`
        + (o.ok && o.notes.length ? `<div class="fp-kbd shape">${kbd}</div><button type="button" class="fp-play" data-play="${o.f}" title="Hear it">▶</button>` : '')
        + '</div>';
    }).join('');
    // every pick in this progression back to Auto, from any chord's picker
    const picked = Object.keys(s.formPicks[s.preset] ?? {}).length;
    if (picked) pop.innerHTML += `<button type="button" class="fp-reset" data-reset data-tip="Every chord back to Auto: the plan picks A or B">${icon('repeat')}<span>Reset all A/B picks</span><small>${picked}</small></button>`;
    pop.hidden = false;
    this.placePop(pop, anchor);
    pop.onclick = (e) => {
      const t = e.target as HTMLElement;
      const play = t.closest<HTMLElement>('[data-play]');
      if (play) { const o = opts.find((x) => x.f === play.dataset.play); if (o) this.playNotes(o.notes); return; }
      if (t.closest('[data-reset]')) {
        delete s.formPicks[s.preset];
        saveSettings(s);
        this.closeScalePick();
        this.refreshChart();
        return;
      }
      const b = t.closest<HTMLButtonElement>('button[data-form]');
      const o = b && opts.find((x) => x.f === b.dataset.form);
      if (!o || !o.ok) return;
      let picks = s.formPicks[s.preset] ?? {};
      for (const k of run) picks = pickForm(picks, k, full.segments[k].sym, o.f === 'auto' ? null : o.f);
      if (Object.keys(picks).length) s.formPicks[s.preset] = picks;
      else delete s.formPicks[s.preset];
      saveSettings(s);
      this.closeScalePick();
      this.refreshChart();
      this.playNotes(o.notes);
    };
  }

  private setControlsLocked(on: boolean): void {
    for (const id of ['exercise', 'preset', 'key', 'writtenKey', 'chartText', 'progSave', 'progRename', 'progDup', 'progDelete', 'progName', 'progNameOk', 'hdrMetro', 'feel', 'choruses', 'calBtn', 'togetherLh', 'runTurn', 'runStart', 'runNotes', 'runSplit', 'runTop', 'handLeft', 'handWide', 'handEtude', 'lineTargets', 'lineRuns', 'lineSolo', 'lineLicks', 'compLevel', 'lhLevel', 'compRange', 'compLo', 'compHi', 'handSpan', 'split', 'tension', 'tensionOver', 'tensionAlt', 'tensionAt', 'tensionWhich', 'approach', 'secondary', 'domSub', 'minorIv', 'sus', 'soloEach', 'soloNew', 'soloStyle', 'soloMixBtn', 'soloSource', 'loopFrom', 'loopTo', 'loopOff', 'buildChords', 'irealBtn', 'rangeBtn', 'rangeMore', 'scalesBtn']) {
      ($(id) as HTMLInputElement).disabled = on;
    }
    // the tempo, the tabs and Walking bass stay live while the band plays; Auto-play too, but not while Stop & go waits on the player
    $<HTMLInputElement>('autoPlay').disabled = on && !!this.session?.stopsOn;
    for (const b of document.querySelectorAll<HTMLButtonElement | HTMLInputElement>('#soloDevices button, #soloMixRows input')) b.disabled = on;
    if (on) $('soloMixPanel').hidden = true;
    this.real.lock(on);
    this.licks.lock(on);
    if (on) { this.closeNameBox(); this.closeScalePick(); }
    $('spList').classList.toggle('locked', on);
    $<HTMLButtonElement>('spGet').disabled = on;
    if (!on) { this.showKeys(); this.showTension(); } else this.showOneChord();
    this.showHandsPreview();
    this.showSegs();
    this.showGraded(); // its switches wait while playing
  }

  private initControls(): void {
    const s = this.settings;
    const fill = (id: string, items: [string, string][]) => {
      $(id).innerHTML = items.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    };
    if (!EXERCISES[s.lineDrill]) s.lineDrill = 'guide-half';
    if (savedId(s.preset) !== null && !this.savedSelected()) s.preset = 'custom'; // deleted in another tab
    else if (savedId(s.preset) === null && s.preset !== 'custom' && !PRESETS.some((p) => p.id === s.preset)) s.preset = 'custom';
    this.fillProgressions();
    this.initSongList();
    fill('feel', FEELS.map((f): [string, string] => [f.id, f.name]));
    fill('soloStyle', SOLO_STYLES.map((st): [string, string] => [st.id, st.name]));
    fill('approach', APPROACHES.map((a): [string, string] => [a.id, a.name]));
    fill('tensionAlt', ALT_COLOURS.map((a): [string, string] => [a.id, a.name]));
    fill('tensionAt', SPLIT_ATS.map((a): [string, string] => [a.id, a.name]));
    $('tensionAltSeg').innerHTML = ALT_COLOURS.map((a) => `<button type="button" data-v="${a.id}" data-tip="${a.tip}">${a.name}</button>`).join('');
    fill('domSub', DOM_SUBS.map((a): [string, string] => [a.id, a.name]));
    $('domSubSeg').innerHTML = DOM_SUBS.map((a) => `<button type="button" data-v="${a.id}" data-tip="${a.tip}">${a.name}</button>`).join('');
    $('tensionAtSeg').innerHTML = SPLIT_ATS.map((a) => `<button type="button" data-v="${a.id}" data-tip="${a.tip}">${a.name}</button>`).join('');
    const helpOf = { fundamentals: 'lvFundHelp', beyond: 'lvBeyondHelp', mine: 'lvMineHelp' } as const;
    for (const l of LEVELS) $(helpOf[l.id]).textContent = l.blurb.replace(/^[^:]*:\s*/, '');
    this.fillDrills();
    this.initLevels();
    this.initWalkDrills();
    this.initOneChord();
    this.initEtudes();
    const notes = (ms: number[]) => ms.map((m): [string, string] => [String(m), noteLbl(midiName(m))]);
    fill('runSplit', notes(RUN_SPLITS));
    fill('runTop', notes(RUN_TOPS));
    this.chartView.onScale = (i, el) => this.openScalePick(i, el);
    this.chartView.onThink = (i, el) => this.openThink(i, el);
    this.chartView.onForm = (beat, el) => this.openFormPick(this.passOf(beat), el);
    document.addEventListener('pointerdown', (e) => {
      if (!(e.target as HTMLElement).closest?.('#scalePick, #dialInfo, button.sc, button.think, [data-ab]')) this.closeScalePick();
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.closeScalePick(); });
    this.fillRhythms();
    { // the Rhythm menu: the band's piano's on Play and Lines, else Auto-play's (asked as it goes: no restart)
      const sel = $<HTMLSelectElement>('autoRhythm');
      sel.addEventListener('input', () => { s[this.rhythmKey()] = sel.value; saveSettings(s); this.onSettingChanged('autoRhythm'); });
      sel.addEventListener('change', () => sel.blur());
    }

    const numeric = new Set(['soloSwing', 'soloTight', 'tempo', 'cal', 'midiOutVel', 'vBass', 'vComp', 'vDrums', 'vMe', 'vLead', 'vLeadVerb', 'runSplit', 'runTop']);
    const fmt: Record<string, (v: number | string) => string> = { tempo: (v) => v + ' bpm' };
    for (const id of ['exercise', 'preset', 'tempo', 'feel', 'choruses', 'cal', 'suggest', 'approach', 'domSub', 'tensionAlt', 'tensionAt', 'tensionWhich', 'spaceKey', 'midiOutVel', 'vBass', 'vComp', 'vDrums', 'vMe', 'vLead', 'vLeadVerb', 'togetherLh', 'runTurn', 'runStart', 'runNotes', 'runSplit', 'runTop', 'soloEach', 'soloStyle', 'soloSource', 'soloSwing', 'soloTight'] as const) {
      const el = $<HTMLInputElement>(id);
      el.value = String(s[id]);
      const label = document.getElementById(id + 'Val');
      const show = () => {
        if (label instanceof HTMLInputElement) label.value = String(s[id]); // a box to type in (tempo)
        else if (label) label.textContent = fmt[id]?.(s[id]) ?? String(s[id]);
      };
      show();
      el.addEventListener('input', () => {
        (s as unknown as Record<string, unknown>)[id] = numeric.has(id) ? +el.value : el.value;
        show();
        saveSettings(s);
        this.onSettingChanged(id);
      });
      if (el.tagName === 'SELECT') el.addEventListener('change', () => el.blur());
    }
    // Drums: a style per feel, and the swing; both read per window, so heard while playing
    const drumSel = $<HTMLSelectElement>('drumStyle');
    drumSel.addEventListener('change', () => {
      s.drums = { ...s.drums, [s.feel]: drumSel.value };
      saveSettings(s);
      drumSel.blur();
      this.showFeel();
    });
    const swingEl = $<HTMLInputElement>('drumSwing');
    swingEl.value = String(s.drumSwing);
    swingEl.addEventListener('input', () => { s.drumSwing = +swingEl.value; saveSettings(s); });
    // Invented solo: its vocabulary (with none on it's made from the scale alone), and another solo
    const devBox = $('soloDevices');
    const chip = (kind: 'notes' | 'rhythm') => DEVICES.filter((d) => d.kind === kind)
      .map((d) => `<button type="button" data-dev="${d.id}" data-tip="${d.tip.replace(/"/g, '&quot;')}">${d.name}</button>`).join('');
    devBox.innerHTML = `<div class="chips-row"><span class="chips-h">Notes</span>${chip('notes')}</div><div class="chips-row"><span class="chips-h">Rhythm</span>${chip('rhythm')}</div>`;
    devBox.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-dev]');
      if (!b || b.disabled) return;
      b.blur();
      const d = DEVICES.find((x) => x.id === b.dataset.dev)!.id;
      // off, or back on at the strength it had (half, if it never had one)
      if (s.soloMix[d] > 0) { this.lastStrength.set(d, s.soloMix[d]); s.soloMix = { ...s.soloMix, [d]: 0 }; }
      else s.soloMix = { ...s.soloMix, [d]: this.lastStrength.get(d) ?? 0.5 };
      saveSettings(s);
      this.onSettingChanged('soloMix');
    });
    // the mix: a slider for each device, in a dropdown like the mixer's
    const row = (d: (typeof DEVICES)[number]) => `<label class="row mix-row" data-tip="${d.tip.replace(/"/g, '&quot;')}"><span>${d.name}</span>`
      + `<input type="range" min="0" max="100" step="5" data-dev="${d.id}" aria-label="${d.name}"><b></b></label>`;
    $('soloMixRows').innerHTML = (['notes', 'rhythm'] as const).map((k) =>
      `<div class="chips-h">${k === 'notes' ? 'Notes' : 'Rhythm'}</div>` + DEVICES.filter((d) => d.kind === k).map(row).join('')).join('');
    $('soloMixRows').addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      const d = DEVICES.find((x) => x.id === el.dataset.dev)?.id;
      if (!d) return;
      s.soloMix = { ...s.soloMix, [d]: +el.value / 100 };
      saveSettings(s);
      this.onSettingChanged('soloMix');
    });
    const panel = $('soloMixPanel'), mixBtn = $('soloMixBtn');
    mixBtn.addEventListener('click', (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; mixBtn.blur(); });
    for (const el of [mixBtn, panel]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', () => { panel.hidden = true; });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.hidden = true; });
    this.real = new RealBars(s, {
      save: () => saveSettings(s),
      changed: () => { this.stopHearing(); this.showStitches(); },
      style: () => soloGenView(s).soloReal,
      current: () => { const chart = this.readChart(); return chart && { chart, o: this.realOpts(chart) }; },
      hear: (k) => this.hearPiece(k),
      sourcesShown: () => this.showHearing(),
      lock: (k) => this.lockPiece(k),
      pick: (k) => this.pickPiece(k),
      marks: () => this.pieceMarks(),
    });
    this.real.init();
    this.licks = new LickPanel(s, {
      bank: () => this.real.loaded(),
      solos: () => this.real.wjd(),
      load: () => this.real.load(),
      save: () => saveSettings(s),
      open: (l) => this.openLick(l),
      hear: (l) => this.hearLick(l),
      current: () => { const p = this.savedSelected(); return p?.wjd && p.lick ? { key: p.wjd, ...p.lick } : null; },
    });
    this.licks.init();
    this.real.onLoad = () => { this.showWjdTake(); if (this.songSrc === 'solos') this.showSongList(); this.licks.show(); };
    if (this.songSrc === 'solos') this.showSongList(); // the page opened on Solos: drawn before there was a loader, it starts loading now
    if (!s.soloGen) { s.soloGen = soloGenOf(s); saveSettings(s); }
    $('soloNew').addEventListener('click', () => {
      if (this.session) return;
      // another solo, from the settings as they are now, keeping the locked pieces (and, with pieces picked, all but those)
      const sh = this.soloShown();
      let fixed: SoloGen['fixed'] = null;
      if (sh) {
        const locked = new Set(soloLocked(s, sh.sig)), picked = this.pickedCells();
        const keep = picked.size ? sh.st.picks.map((_, t) => t).filter((t) => !picked.has(t) || locked.has(t)) : [...locked];
        // what's rerolled takes other bars where there's choice (a plain roll, nothing kept: just another seed)
        const kept = new Set(keep);
        const stale = keep.length ? sh.st.picks.filter((_, t) => !kept.has(t)).map(([i]) => i) : [];
        if (keep.length || stale.length) fixed = { sig: sh.sig, cells: keepCells(sh.st.picks, keep), ...(stale.length > 0 && { stale }) };
      }
      this.soloPicks = { built: -1, cells: new Set() };
      let seed = s.soloSeed;
      while (seed === s.soloSeed) seed = 1 + Math.floor(Math.random() * 999_983);
      s.soloSeed = seed;
      s.soloGen = { ...soloGenOf(s), fixed };
      saveSettings(s);
      this.onSettingChanged('soloSeed');
    });
    $('soloPickGo').addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); $('soloNew').click(); });
    $('soloPickClear').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.pickedCells().clear();
      this.showKeeps();
    });
    // Auto-play: one box for each tab's own switch
    const autoBox = $<HTMLInputElement>('autoPlay');
    autoBox.addEventListener('change', () => { setAutoOn(s, autoBox.checked); saveSettings(s); this.onSettingChanged('autoPlay'); });
    for (const id of ['hints', 'walking', 'stopGo', 'tension', 'tensionOver', 'secondary', 'minorIv', 'sus', 'midiOutMine', 'midiOutAuto', 'autoOctave'] as const) {
      const el = $<HTMLInputElement>(id);
      el.checked = s[id];
      el.addEventListener('change', () => { s[id] = el.checked; saveSettings(s); this.onSettingChanged(id); });
    }
    // Key: the shared setting for a built-in; the chart's own play key for a custom or saved one
    const key = $<HTMLSelectElement>('key');
    key.addEventListener('input', () => {
      if (this.customKeys()) this.setCustomKeys({ play: key.value });
      else { s.key = key.value; saveSettings(s); }
      this.onSettingChanged('key');
    });
    const written = $<HTMLSelectElement>('writtenKey');
    written.addEventListener('input', () => {
      const play = this.customKeys()?.play;
      // a key to play in keeps its tonic when the mode changes (Bb -> Bbm)
      this.setCustomKeys({ key: written.value, ...(play && play !== 'default' && play !== 'all' && { play: chartKeys('', written.value, play).play }) });
      this.onSettingChanged('key');
    });
    for (const el of [key, written]) el.addEventListener('change', () => el.blur());
    const split = $<HTMLSelectElement>('split');
    split.value = String(s.split);
    split.addEventListener('input', () => { s.split = +split.value; saveSettings(s); this.onSettingChanged('split'); });
    split.addEventListener('change', () => split.blur());
    this.initRangeControls();
    this.initRules();
    this.initGraded();
    this.initTapTempo();
    this.initMetronome();
    this.initTempoBox();
    this.initHeaderSong();
    this.initRangeCtl();
    this.initPictures();
    this.initHandsPreview();
    this.monitor = new ChordMonitor(s, {
      save: () => { saveSettings(s); this.showSummaries(); },
      keyChanged: () => { this.showMonitorScale(); this.showMonKey(); },
      play: (notes) => this.playNotes(notes),
    });
    this.showMonKey();
    // the header's key: opens the Key Signature card (the sidebar unfolded, the card open and in view)
    $('hdrMonKey').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      if (document.body.classList.contains('side-folded')) $('sideFold').click();
      const sec = $<HTMLDetailsElement>('secMonitor');
      sec.open = true;
      sec.querySelector('summary')!.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      sec.classList.remove('flash'); void sec.offsetWidth; sec.classList.add('flash');
    });
    this.showFeel();
    this.showRhythm();
    for (const [tab] of TAB_IDS) {
      $(tab).addEventListener('click', (e) => {
        (e.currentTarget as HTMLElement).blur();
        const mode = $(tab).dataset.mode as Mode;
        if (this.session && mode === this.settings.mode) return;
        if (this.session) this.stop(false); // another tab while the band plays: it stops there, and the tab opens
        this.setMode(mode);
      });
    }
    $('handEtude').addEventListener('click', () => {
      $('handEtude').blur();
      if (this.session) return;
      s.compEtudes = true;
      this.audio.ensure();
      void this.audio.preloadPiano(); // ready by the first Start
      this.endStep();
      this.setMode('comping');
    });
    for (const tab of ['handLeft', 'handWide']) {
      $(tab).addEventListener('click', (e) => {
        (e.currentTarget as HTMLElement).blur();
        if (this.session) return;
        if (s.compEtudes) { s.compEtudes = false; this.endStep(); }
        s.compHands = $(tab).dataset.hands as Reach;
        this.setMode('comping');
      });
    }
    for (const tab of ['lineTargets', 'lineRuns', 'lineSolo', 'lineLicks']) {
      $(tab).addEventListener('click', (e) => {
        (e.currentTarget as HTMLElement).blur();
        if (this.session) return;
        const kind = $(tab).dataset.kind as LineKind;
        // the same sub-tabs on Lines and Hands together, each tab keeping its own (Licks: Lines only, the solo tab's other face)
        if (s.mode === 'together') s.togetherKind = kind; else { s.lineKind = kind; s.soloLicks = !!$(tab).dataset.licks; }
        this.setMode(s.mode === 'together' ? 'together' : 'lines');
      });
    }
    const click = (id: string, f: () => void) => $(id).addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); f(); });
    this.initInstrument();
    this.initFretBar();
    this.initMixer();
    initPhoneMenu();
    this.initSettingsDialog();
    this.initRhythmEditor();
    this.initVoicer();
    this.initSections();
    this.lessons = new LessonsPanel({ apply: (l) => { this.path.leave(); this.applyLesson(l); }, beforeOpen: () => { $('mixPanel').hidden = true; this.stop(false); }, sound: (notes, ms) => this.playNotes(notes, ms) });
    this.path = new SongPathPanel({
      shown: () => s.songPath && s.instrument === 'piano' && s.mode !== 'monitor', song: () => this.pathSong(),
      apply: (l) => { this.lessons.leaveLesson(); this.applyLesson(l, true); }, learn: (m) => this.lessons.open('course', m),
    });
    $('pathBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      s.songPath = !s.songPath;
      if (s.songPath) s.foldedCards = s.foldedCards.filter((k) => k !== 'path'); // asked for: open, not folded
      saveSettings(s);
      this.initFoldsShow?.();
      this.showPath();
    });
    $<HTMLSelectElement>('midiInput').addEventListener('change', (e) => { this.midi.selected = (e.target as HTMLSelectElement).value; this.showMidiPill(); });
    $<HTMLSelectElement>('midiOutput').addEventListener('change', (e) => {
      s.midiOut = (e.target as HTMLSelectElement).value;
      saveSettings(s);
      this.connectMidiOut();
    });
    $('chartText').addEventListener('input', () => {
      const text = $<HTMLTextAreaElement>('chartText').value;
      const mine = this.savedSelected();
      if (mine) { // editing a saved progression saves it as you type
        this.saved = updateProgression(this.saved, mine.id, { text });
        saveProgressions(this.saved);
      } else { // editing a built-in turns it into the scratch chart, written in the key it was showing in
        if (s.preset !== 'custom') Object.assign(s, { customKey: this.presetWrittenKey(), customPlay: 'default' });
        s.preset = 'custom';
        s.customChart = text;
        $<HTMLSelectElement>('preset').value = 'custom';
        saveSettings(s);
        this.showProgActions();
      }
      this.showKeys(); // a guessed key follows the chords as they're typed
      this.refreshChart();
      this.showSummaries();
    });
    click('progSave', () => this.openNameBox('save'));
    click('progRename', () => this.openNameBox('rename'));
    click('progDup', () => this.duplicateSaved());
    click('progDelete', () => this.deleteSaved());
    click('progNameCancel', () => this.closeNameBox());
    $('progNameRow').addEventListener('submit', (e) => { e.preventDefault(); this.commitName(); });
    $('progName').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); this.closeNameBox(); } });
    $('startBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      if (this.session) this.stop(false); else this.start(); // stopped by hand: no evaluation (it opens when the chart is played to the end)
    });
    click('pauseBtn', () => this.togglePause());
    $('calBtn').addEventListener('click', () => this.calibrate());
    $('sumClose').addEventListener('click', () => $<HTMLDialogElement>('summary').close());
    $('sumAgain').addEventListener('click', () => { $<HTMLDialogElement>('summary').close(); this.start(); });
    // Sound needs a gesture the browser counts: iOS counts touchend and click, not pointerdown. Every gesture
    // tries until the context runs, and again whenever it stops (the phone locked, a call, another app's audio).
    const wake = () => {
      if (!this.audio.running) this.audio.ensure();
      void this.audio.preloadLead(this.settings.leadVoice); // a recorded voice loads on the first gesture, before it's needed
    };
    for (const ev of ['pointerdown', 'touchend', 'click', 'keydown'] as const) document.addEventListener(ev, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.audio.ready) this.audio.ensure(); });

    // Space starts, then pauses/resumes or stops (the Space bar setting); not while typing in the chart box
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || this.isTyping(e) || $<HTMLDialogElement>('settingsDlg').open || $<HTMLDialogElement>('lessons').open || $<HTMLDialogElement>('rulesDlg').open || $<HTMLDialogElement>('gradedDlg').open) return;
      e.preventDefault();
      if (e.repeat) return;
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (!this.session) this.start();
      else if (s.spaceKey === 'pause') this.togglePause();
      else this.stop(false);
    });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space' && !this.isTyping(e)) e.preventDefault(); });

    // the chord stepper, while the band is stopped: ‹ › or ← →; Escape leaves it
    $('stepPrev').addEventListener('click', () => this.stepBy(-1));
    $('stepNext').addEventListener('click', () => this.stepBy(1));
    window.addEventListener('keydown', (e) => {
      if (this.session || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || document.querySelector('dialog[open]')) return;
      if ((e.target as HTMLElement).matches?.('textarea, input, select')) return;
      if (e.key === 'Escape') { this.endStep(); return; }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      this.stepBy(e.key === 'ArrowRight' ? 1 : -1);
    });

    this.loadPresetIntoText();
    this.updateTimingZone();
    this.showInstrument();
    this.setMode(s.mode);
  }

  // ---------------------------------------------------------------- the instrument: which tools (tabs) there are

  /** The header's instrument picker: a button naming it, a dropdown of the others. */
  private initInstrument(): void {
    const panel = $('instPanel'), btn = $('instBtn');
    $('instOpts').innerHTML = INSTRUMENTS.map((i) =>
      `<button type="button" class="inst-opt" data-inst="${i.id}">${icon(instIcon(i.id))}<span>${i.name}</span></button>`).join('');
    btn.addEventListener('click', (e) => { e.stopPropagation(); if (this.session) return; panel.hidden = !panel.hidden; btn.blur(); });
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', () => { panel.hidden = true; });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.hidden = true; });
    $('instOpts').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-inst]');
      if (!b) return;
      panel.hidden = true;
      this.setInstrument(b.dataset.inst as InstrumentId);
    });
  }

  /** Switch instrument: its own tabs, opened on the one last used on it. */
  setInstrument(id: InstrumentId): void {
    const s = this.settings;
    if (this.session || id === s.instrument) return;
    const from = s.mode;
    switchInstrument(s, id);
    const to = s.mode;
    s.mode = from; // setMode leaves the old tab properly (the Monitor clears its hints)
    this.showInstrument();
    this.setMode(to);
  }

  /** The instrument on show: the header's button, which tabs exist, and a class on <body> per family and instrument. */
  private showInstrument(): void {
    const inst = getInstrument(this.settings.instrument);
    for (const i of INSTRUMENTS) {
      document.body.classList.toggle('inst-' + i.id, i.id === inst.id);
      document.body.classList.toggle('inst-' + i.family, i.family === inst.family);
    }
    const name = $('instName');
    name.innerHTML = icon(instIcon(inst.id)) + `<span>${inst.short}</span>`;
    $('instBtn').dataset.tip = `${inst.name}. Switch instrument: each has its own tools and settings.`;
    for (const b of $('instOpts').querySelectorAll<HTMLElement>('[data-inst]')) b.setAttribute('aria-pressed', String(b.dataset.inst === inst.id));
    for (const [id, m] of TAB_IDS) {
      $(id).hidden = !inst.tools.includes(m);
    }
    $('instCardName').textContent = inst.family === 'piano' ? 'Piano' : inst.family === 'bass' ? 'Neck' : inst.name; // a bass's 4 or 5 strings show on it
    $('monitorPane').querySelector('.card-name')!.textContent = inst.family === 'piano' ? 'Chord' : 'Notes';
    const view: InstrumentView = inst.family === 'piano' ? this.piano : this.fretboard;
    if (inst.family !== 'piano') this.fretboard.setInstrument(inst);
    if (view !== this.keyboard) { this.keyboard.clearHints(); this.keyboard = view; }
    this.monitor?.reset(); // its words are the instrument's ("Play a note")
    this.tuner?.instrumentChanged();
  }

  /** The fretboard's bar: a Neck button whose popover holds the settings (Monitor: hand position or whole neck, and which; Walking: the chord's scale). */
  private initFretBar(): void {
    const s = this.settings;
    $('fretBar').addEventListener('click', (e) => {
      const sb = (e.target as HTMLElement).closest<HTMLElement>('#fretSame');
      if (sb) { // Display identical notes: on = every place (all), off = the likeliest one
        sb.blur();
        const same = sb.getAttribute('aria-pressed') === 'true' ? 'one' : 'all';
        if (s.mode === 'walking') s.walkSame = same; else s.fretSame = same;
        saveSettings(s);
        this.showFretPitch();
        return;
      }
      const ws = (e.target as HTMLElement).closest<HTMLElement>('[data-wscale]');
      const wa = (e.target as HTMLElement).closest<HTMLElement>('[data-wahead]');
      const wn = (e.target as HTMLElement).closest<HTMLElement>('[data-wnotes]');
      if (ws || wa || wn) {
        (ws ?? wa ?? wn)!.blur();
        if (ws) s.walkScale = ws.dataset.wscale as Settings['walkScale'];
        if (wa) s.walkAhead = wa.dataset.wahead === 'on';
        if (wn) s.walkNotes = wn.dataset.wnotes as Settings['walkNotes'];
        saveSettings(s);
        this.showFretPitch();
        return;
      }
      const pb = (e.target as HTMLElement).closest<HTMLElement>('[data-fpitch]');
      if (pb) {
        pb.blur();
        s.fretPitch = pb.dataset.fpitch as Settings['fretPitch'];
        saveSettings(s);
        this.showFretPitch();
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-fshow]');
      if (!b) return;
      b.blur();
      s.fretShow = b.dataset.fshow as Settings['fretShow'];
      saveSettings(s);
      this.showMonitorScale();
    });
    const step = (by: number) => {
      const at = this.fretPositions();
      if (!at) return;
      const next = at.boxes[at.i + by];
      if (!next) return;
      s.fretBox = next.lo;
      saveSettings(s);
      this.showMonitorScale();
    };
    $('fretPrev').addEventListener('click', () => step(-1));
    $('fretNext').addEventListener('click', () => step(1));
    // wider or narrower: the box keeps its first fret where it can (near the top of the neck, the nearest that fits)
    const widen = (by: number) => {
      const at = this.fretPositions();
      s.fretWidth = Math.max(BOX_MIN, Math.min(BOX_MAX, s.fretWidth + by));
      if (at) s.fretBox = at.boxes[at.i].lo;
      saveSettings(s);
      this.showMonitorScale();
    };
    $('fretNarrow').addEventListener('click', () => widen(-1));
    $('fretWider').addEventListener('click', () => widen(1));
    // every setting behind one Neck button: a popover, closed by a click outside or Escape
    const panel = $('fretPanel'), more = $('fretMore');
    const open = (on: boolean) => { panel.hidden = !on; more.setAttribute('aria-expanded', String(on)); more.setAttribute('aria-pressed', String(on)); };
    open(false);
    more.addEventListener('click', (e) => { e.stopPropagation(); open(!!panel.hidden); more.blur(); });
    for (const el of [more, panel]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', () => open(false));
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
    this.showFretPitch();
  }

  /**
   * A note played on the neck: at every place it's played or one; snapped to the fret, or where it's heard. Walking
   * shows only the note being played, one dot where a hand would likely play it: no scale box, no targets.
   */
  private showFretPitch(): void {
    for (const b of $('fretBar').querySelectorAll<HTMLElement>('[data-fpitch]')) b.setAttribute('aria-checked', String(b.dataset.fpitch === this.settings.fretPitch));
    const walk = this.settings.mode === 'walking';
    // Walking keeps its own
    const same = walk ? this.settings.walkSame : this.settings.fretSame;
    $('fretSame').setAttribute('aria-pressed', String(same === 'all'));
    this.fretboard.setOneSpot(same === 'one');
    this.fretboard.setQuiet(walk);
    if (this.settings.mode !== 'monitor') this.fretboard.showScale(null); // the Monitor's key scale stays on the Monitor
    if (walk) this.showWalkNeck();
    else this.fretboard.showAhead(null);
    for (const b of $('fretBar').querySelectorAll<HTMLElement>('[data-wscale]')) b.setAttribute('aria-checked', String(b.dataset.wscale === this.settings.walkScale));
    for (const b of $('fretBar').querySelectorAll<HTMLElement>('[data-wnotes]')) b.setAttribute('aria-checked', String(b.dataset.wnotes === this.settings.walkNotes));
    for (const b of $('fretBar').querySelectorAll<HTMLElement>('[data-wahead]')) b.setAttribute('aria-checked', String((b.dataset.wahead === 'on') === this.settings.walkAhead));
    this.fretboard.setGlide(this.settings.fretPitch === 'heard');
  }

  // ---------------------------------------------------------------- Hands together: the hands' zones on the piano
  private handsPreview = false;

  /**
   * Hands together, not playing: the piano carries a handle at the split and one at the run's top, to drag (or press a
   * key to bring the nearer one there). Hovering the piano or the Hands row, or dragging, bands each hand's zone.
   */
  private initHandsPreview(): void {
    let hover = false, focus = false;
    const update = () => { this.handsPreview = hover || focus; this.showHandsPreview(); };
    const row = $('runHandsRow');
    row.addEventListener('pointerenter', () => { hover = true; update(); });
    row.addEventListener('pointerleave', () => { hover = false; update(); });
    const kbd = $('kbd');
    kbd.addEventListener('pointerenter', () => { this.pianoHover = true; this.showHandsPreview(); });
    kbd.addEventListener('pointerleave', () => { this.pianoHover = false; this.showHandsPreview(); });
    kbd.addEventListener('focusin', () => { focus = true; update(); });
    kbd.addEventListener('focusout', () => { focus = false; queueMicrotask(update); }); // not inside a grip's removal
    $('runHandsGo').addEventListener('click', () => {
      $('kbd').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      $('kbd').querySelector<HTMLElement>('.grip')?.focus({ preventScroll: true });
    });
  }

  private pianoHover = false;

  /** The Range control over the chart is on: the piano carries handles to drag. */
  private rangeEdit = false;

  /** Turn range editing on or off; on, the piano comes into view with a handle focused. */
  private setRangeEdit(on: boolean): void {
    const s = this.settings;
    this.rangeEdit = on;
    // Lines' targets with no split: editing starts one at middle C
    if (on && s.mode === 'lines' && s.lineKind !== 'runs' && s.split <= 0) {
      const sel = $<HTMLSelectElement>('split'); sel.value = '60'; sel.dispatchEvent(new Event('input'));
    }
    this.showHandsPreview();
    if (on) {
      $('kbd').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      $('kbd').querySelector<HTMLElement>('.grip')?.focus({ preventScroll: true });
    }
  }

  /** The select whose values the ▾ menu offers: Comping's range presets, or Lines' graded-from split (runs: none). */
  private rangeSource(): HTMLSelectElement | null {
    const s = this.settings;
    return s.mode === 'comping' ? $<HTMLSelectElement>('compRange') : s.mode === 'lines' && s.lineKind !== 'runs' ? $<HTMLSelectElement>('split') : null;
  }

  /** The Range control over the chart: the range in a word or two, pressed while editing, ▾ where there are presets. */
  private showRangeCtl(): void {
    const s = this.settings;
    const name = (m: number) => noteLbl(midiName(m));
    const k = this.rangeKind();
    const text = s.mode === 'comping' ? `${name(k.lo)}–${name(k.hi)}`
      : runsOn(s) ? `RH ${name(s.runSplit)}–${name(s.runTop)}`
      : s.mode === 'together' ? `split ${name(s.runSplit)}`
      : s.split > 0 ? `from ${name(s.split)}` : 'all notes';
    $('rangeVal').textContent = text;
    // on a neck there's no piano to drag a range on
    $('rangeCtl').hidden = s.mode === 'monitor' || getInstrument(s.instrument).family !== 'piano';
    $('rangeBtn').setAttribute('aria-pressed', String(this.rangeEdit));
    $('rangeMore').hidden = !this.rangeSource();
    $('rangeBtn').dataset.tip = s.mode === 'comping' ? `Range ${text}: click, then drag its ends on the piano`
      : runsOn(s) ? `Hands: click, then drag the split and the run's top on the piano`
      : s.mode === 'together' ? 'Hands: click, then drag the split between them on the piano' : `Graded ${text}: click, then drag the split on the piano`;
  }

  private initRangeCtl(): void {
    const menu = $('rangeMenu'), more = $('rangeMore');
    const close = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); };
    $('rangeBtn').addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); if (!this.session) this.setRangeEdit(!this.rangeEdit); });
    $('rangeBtn').addEventListener('pointerenter', () => { this.handsPreview = true; this.showHandsPreview(); });
    $('rangeBtn').addEventListener('pointerleave', () => { this.handsPreview = false; this.showHandsPreview(); });
    more.addEventListener('click', (e) => {
      e.stopPropagation();
      const src = this.rangeSource();
      if (!src || this.session || !menu.hidden) { close(); return; }
      menu.innerHTML = [...src.options].map((o) =>
        `<button type="button" role="menuitemradio" aria-checked="${o.value === src.value}" data-v="${o.value}">${o.textContent}</button>`).join('');
      menu.hidden = false;
      more.setAttribute('aria-expanded', 'true');
    });
    menu.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
      const src = this.rangeSource();
      if (!b || !src) return;
      close();
      src.value = b.dataset.v!;
      src.dispatchEvent(new Event('input'));
      if (b.dataset.v === 'custom') this.setRangeEdit(true); // Custom: drag the ends
      else this.showHandsPreview();
    });
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', close);
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }

  /** Not playing: Comping's range (each end, keeping the narrowest range), or Lines' graded-from split, set on the piano. */
  private pianoHandles(): Handle[] {
    const s = this.settings;
    const name = (m: number) => noteLbl(midiName(m));
    if (!this.rangeEdit || etudeOn(s)) return [];
    if (s.mode === 'comping' && !$<HTMLSelectElement>('compLo').disabled) {
      const k = this.rangeKind();
      const span = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
      return [
        { id: 'compLo', at: k.lo, edge: 'left', allowed: span(k.limits.lo, k.limits.hi - k.min), label: name(k.lo), aria: 'Bottom of the voicing range' },
        { id: 'compHi', at: k.hi, edge: 'right', allowed: span(k.limits.lo + k.min, k.limits.hi), label: name(k.hi), aria: 'Top of the voicing range' },
      ];
    }
    const split = $<HTMLSelectElement>('split');
    if (s.mode === 'lines' && s.lineKind !== 'runs' && s.split > 0 && !split.disabled) {
      const allowed = [...split.options].map((o) => +o.value).filter((m) => m > 0);
      return [{ id: 'split', at: s.split, edge: 'left', allowed, label: name(s.split), aria: 'Graded from: notes below are your left hand' }];
    }
    return [];
  }

  private showHandsPreview(): void {
    const s = this.settings;
    const together = runsOn(s) || s.mode === 'together'; // the run's range (or Together's split), with the left hand below it
    const editable = together && this.rangeEdit && !$<HTMLSelectElement>('runSplit').disabled;
    const handles = editable ? handHandles(s) : together ? [] : this.pianoHandles();
    this.showRangeCtl();
    const name = (m: number) => noteLbl(midiName(m));
    $('runSplitVal').textContent = name(s.runSplit);
    $('runTopVal').textContent = name(s.runTop);
    $('runHandsGo').hidden = !editable;
    // Lines' runs are the right hand alone: "RH C4 to C6", no left hand
    $('runHandsRow').classList.toggle('rh-only', s.mode !== 'together');
    $('runHandsRow').classList.toggle('no-top', !runsOn(s));
    $('runHandsGo').dataset.tip = s.mode === 'together'
      ? 'Drag the handles on the piano (or press a key) to set where the left hand stops and how high the run goes'
      : 'Drag the handles on the piano (or press a key) to set where the run starts and how high it goes';
    this.keyboard.setHandles(handles.length ? handles : null, {
      move: (id, m) => { const sel = $<HTMLSelectElement>(id); sel.value = String(m); sel.dispatchEvent(new Event('input')); this.showHandsPreview(); },
      end: () => this.showHandsPreview(),
    });
    const show = together && (this.handsPreview || (editable && (this.pianoHover || this.keyboard.isDragging)));
    this.keyboard.showZones(show ? handZones(s) : null);
  }

  // ---------------------------------------------------------------- pictures and icons in the sidebar
  /** Icons, the tabs' pictures, and the picture buttons standing in for the Feel and Choruses menus. */
  private initPictures(): void {
    fillIcons(document);
    initTips();
    setTipExtra((el, box, placed) => this.pieceScore(el, box, placed));
    $('artRh').innerHTML = artHands('right');
    $('artLh').innerHTML = artHands('left');
    $('handArtLeft').innerHTML = artHands('left');
    $('handArtWide').innerHTML = artHands('wide');
    $('feelSeg').innerHTML = FEELS.map((f) =>
      `<button type="button" data-v="${f.id}" data-tip="${f.description.replace(/"/g, '&quot;')}"><span class="art">${artFeel(f.id)}</span>${f.name.replace(/ \(.*\)$/, '')}</button>`).join('');
    for (const group of document.querySelectorAll<HTMLElement>('.seg[data-for]')) {
      const src = $<HTMLSelectElement>(group.dataset.for!);
      group.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-v]');
        if (!b || src.disabled) return;
        b.blur();
        src.value = b.dataset.v!;
        src.dispatchEvent(new Event('input'));
      });
    }
    $('artStopGo').innerHTML = artStopGo();
  }

  /** The picture buttons show their select's value, and lock with it. */
  private showSegs(): void {
    for (const group of document.querySelectorAll<HTMLElement>('.seg[data-for]')) {
      const src = $<HTMLSelectElement>(group.dataset.for!);
      for (const b of group.querySelectorAll<HTMLButtonElement>('button[data-v]')) {
        b.setAttribute('aria-pressed', String(b.dataset.v === src.value));
        b.disabled = src.disabled;
      }
    }
  }

  /** Pictures that show each setting's value, drawn small. */
  private showPictures(): void {
    const s = this.settings;
    const put = (id: string, html: string) => { const el = $(id); if (el.innerHTML !== html) el.innerHTML = html; };
    put('artRange', s.compHands === 'wide' ? artRange(s.wideLo, s.wideHi) : artRange(s.compLo, s.compHi));
    put('artSpan', artSpan(s.handSpan));
    put('artSplit', artSplit(s.split));
    put('artRunHands', artRunHands(s.mode === 'together' ? togetherLhLo(s) : s.runSplit, s.runSplit, s.runTop, false)); // Lines: no left hand
    put('artHints', artTargets(s.mode === 'comping'));
    put('artSuggest', artSuggest(s.suggest));
    put('artWalking', artWalking(s.walking));
    this.showSegs();
  }

  /** The settings a run starts with, as a lesson asks for them. */
  private runSetupNow(startBeat: number): RunSetup | null {
    const s = this.settings;
    if (s.mode !== 'lines' && s.mode !== 'comping' && s.mode !== 'together') return null;
    return {
      mode: s.mode, drill: s.exercise, lh: s.togetherLh, preset: s.preset, key: s.key, tempo: s.tempo, choruses: chorusCount(s), hints: s.hints,
      reharm: { sus: s.sus, tension: s.tension, secondary: s.secondary || this.darkOn() || (this.dialOn() && s.thinkDial !== 'mine'), minorIv: s.minorIv, domSub: s.domSub, approach: s.approach },
      run: { notes: s.runNotes, turn: s.runTurn },
      feel: s.feel, loop: this.activeLoop() !== null, fromTop: startBeat === 0, stopGo: s.mode === 'comping' && s.stopGo,
    };
  }

  /** Set the sidebar up for a lesson, through its own controls, then wait for Start. `here`: over the song open, in its key. */
  applyLesson(l: Lesson, here = false): void {
    this.stop(false);
    const u = l.setup;
    if (u.mode !== 'lines') this.settings.thinkDial = 'mine'; // a lesson's chords are its own
    else if (this.settings.thinkDial === 'darkest') this.settings.thinkDial = 'dark';
    queueMicrotask(() => this.refreshChart()); // once it's the active one (a path's step is set after this), its chords as written
    const set = (id: string, v: string) => { const el = $<HTMLSelectElement>(id); el.value = v; el.dispatchEvent(new Event('input')); };
    $({ lines: 'tabLines', comping: 'tabComping', together: 'tabTogether' }[u.mode]).click();
    if (u.mode === 'lines' || u.mode === 'together') $(isRunDrill(u.drill) ? 'lineRuns' : isSoloDrill(u.drill) ? 'lineSolo' : 'lineTargets').click();
    if (u.mode === 'comping') {
      const d = getVoicingDrill(u.drill);
      $(d.reach === 'wide' ? 'handWide' : 'handLeft').click();
      set('compLevel', d.level);
    }
    set('exercise', u.drill);
    if (u.mode === 'together' && u.lh) { set('lhLevel', getVoicingDrill(u.lh).level); set('togetherLh', u.lh); }
    if (isRunDrill(u.drill)) { const r = u.run ?? DEFAULT_RUN; set('runNotes', r.notes); set('runTurn', r.turn); set('runStart', 'up'); }
    if (!here) { set('preset', u.preset); set('key', u.key); }
    set('tempo', String(u.tempo));
    set('choruses', u.choruses);
    set('feel', u.feel ?? 'swing');
    const tick = (id: string, on: boolean) => { const el = $<HTMLInputElement>(id); if (el.checked !== on) { el.checked = on; el.dispatchEvent(new Event('change')); } };
    tick('hints', u.hints);
    tick('autoPlay', false); // the player plays it (Auto-play is never graded)
    if (u.mode === 'comping') {
      tick('stopGo', false);
      const r = { ...NO_REHARM, ...u.reharm }; // what the lesson asks for, and nothing left over from before
      for (const id of ['sus', 'tension', 'secondary', 'minorIv'] as const) tick(id, r[id]);
      set('domSub', r.domSub);
      set('approach', r.approach);
      if (r.tension) { set('tensionWhich', u.tensionWhich ?? 'resolving'); if (this.settings.tensionAt === 'whole') set('tensionAt', 'half'); } // natural, then altered
    }
    this.setLoop(null);
    this.finishSetup();
    this.setFeedback({ tone: 'miss', main: l.title, sub: l.goal + ' Press Start or Space when you are ready.', log: '' });
  }

  /** After a lesson's setup: fold the sidebar to its one-line summaries (what was just set) and wait for Start. */
  private finishSetup(): void {
    for (const el of document.querySelectorAll<HTMLDetailsElement>('details.sec')) el.open = false;
    this.settings.openSecs = []; // now, not when the toggle events arrive
    saveSettings(this.settings);
    this.setFeedback({ tone: 'miss', main: 'Ready', sub: 'Press Start or Space when you are.', log: '' });
  }

  /** The feel's description; walking bass only applies to swing. */
  // ---------------------------------------------------------------- Auto-play rhythms of the player's own
  /**
   * Which rhythm the Rhythm row edits here: on Play and Lines the band's piano comps (`bandRhythm`), elsewhere
   * Auto-play's left hand (`autoRhythm`).
   */
  private rhythmKey(): 'autoRhythm' | 'bandRhythm' {
    return this.settings.mode === 'play' || this.settings.mode === 'lines' ? 'bandRhythm' : 'autoRhythm';
  }
  /** A rhythm setting as played: the player's own (as edited right now), a built-in, or the default. */
  private currentRhythm(key = this.rhythmKey()): Rhythm {
    const v = this.settings[key];
    const id = customId(v);
    if (id !== null) return findRhythm(this.rhythms, id) ?? DEFAULT_RHYTHM;
    return isRhythm(v) ? v : DEFAULT_RHYTHM;
  }
  /** The band's piano's rhythm: Mixed is bossa in a Brazilian feel, as the band always played it. */
  private bandRhythmNow(): Rhythm {
    const r = this.currentRhythm('bandRhythm');
    return r === 'mixed' && this.settings.feel === 'brazilian' ? 'bossa' : r;
  }
  private customSelected(): CustomRhythm | undefined {
    const id = customId(this.settings[this.rhythmKey()]);
    return id === null ? undefined : findRhythm(this.rhythms, id);
  }

  /** The Rhythm menu: the built-ins, then the player's own. A rhythm that's gone falls back to the default. */
  private fillRhythms(): void {
    const s = this.settings;
    for (const k of ['autoRhythm', 'bandRhythm'] as const) { // a rhythm that's gone: the default
      const id = customId(s[k]);
      if (id !== null && !findRhythm(this.rhythms, id)) { s[k] = k === 'bandRhythm' ? 'mixed' : DEFAULT_RHYTHM; saveSettings(s); }
    }
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    const sel = $<HTMLSelectElement>('autoRhythm');
    sel.innerHTML = COMP_RHYTHMS.map((r) => `<option value="${r.id}">${r.name}</option>`).join('')
      + (this.rhythms.length ? `<optgroup label="My rhythms">${this.rhythms.map((r) => `<option value="${customValue(r.id)}">${esc(r.name)}</option>`).join('')}</optgroup>` : '');
    sel.value = s[this.rhythmKey()];
  }

  private storeRhythms(list: CustomRhythm[], select?: string): void {
    this.rhythms = list;
    saveRhythms(list);
    if (select !== undefined) { this.settings[this.rhythmKey()] = select; saveSettings(this.settings); }
    this.fillRhythms();
    this.showRhythm();
    this.showSummaries();
  }

  private initRhythmEditor(): void {
    const click = (id: string, fn: () => void) => $(id).addEventListener('click', fn);
    click('rhythmNew', () => {
      const mine = this.customSelected();
      const from = this.currentRhythm();
      const id = newId();
      const bars = mine ? mine.bars.map((b) => [...b]) : rhythmAsGrid(from as Exclude<Rhythm, CustomRhythm>);
      const name = mine ? mine.name : `My ${rhythmName(from as string)}`;
      this.storeRhythms(addRhythm(this.rhythms, id, name, bars), customValue(id));
      const box = $<HTMLInputElement>('rhythmName');
      box.focus(); box.select();
    });
    click('rhythmDelete', () => {
      const mine = this.customSelected();
      if (!mine || !confirm(`Delete the rhythm “${mine.name}”?`)) return;
      this.storeRhythms(removeRhythm(this.rhythms, mine.id), DEFAULT_RHYTHM);
    });
    $<HTMLInputElement>('rhythmName').addEventListener('change', (e) => {
      const mine = this.customSelected();
      if (mine) this.storeRhythms(renameRhythm(this.rhythms, mine.id, (e.target as HTMLInputElement).value));
    });
    $<HTMLInputElement>('rhythmTwo').addEventListener('change', (e) => {
      const mine = this.customSelected();
      if (mine) this.storeRhythms(setBarCount(this.rhythms, mine.id, (e.target as HTMLInputElement).checked));
    });
    $('rhythmGrid').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button.rstep');
      const mine = this.customSelected();
      if (!b || !mine) return;
      this.storeRhythms(toggleStep(this.rhythms, mine.id, +b.dataset.bar!, +b.dataset.step!));
    });
  }

  // ---------------------------------------------------------------- the player's own voicings

  private voicer!: VoicingBuilder;
  /** Where a voicing being built goes when saved: Comping's drill, or Together's left hand. */
  private voicerFor: 'comp' | 'together' = 'comp';

  private initVoicer(): void {
    this.voicer = new VoicingBuilder({
      chords: () => {
        const cs = (this.chart ?? this.full)?.segments.map((g) => g.chord) ?? [];
        return cs.length ? cs : ['Dm7', 'G7', 'Cmaj7'].map(parseChord);
      },
      range: (hands) => {
        const s = this.settings;
        return hands === 2 ? { lo: s.wideLo, hi: s.wideHi } : { lo: s.compLo, hi: s.compHi, reach: s.handSpan };
      },
      play: (notes) => this.playNotes(notes),
      save: (spec) => this.saveSpec(spec),
      remove: (id) => this.removeSpec(id),
    });
    $('vbNew').addEventListener('click', () => {
      if (this.session) return;
      this.openVoicer(null, this.settings.compHands === 'wide' ? 2 : 1, 'comp');
    });
    $('vbDel').addEventListener('click', () => {
      // one of the player's own voicings, gone (asked first); the sub-tab falls back to its default drill
      if (this.session) return;
      const sid = specIdOf(this.settings.exercise);
      const spec = sid !== null && this.specs.find((x) => x.id === sid);
      if (!spec || !confirm(`Delete the voicing “${spec.name}”?`)) return;
      this.removeSpec(spec.id);
    });
    $('vbEdit').addEventListener('click', () => {
      if (this.session) return;
      const id = this.settings.exercise;
      const sid = specIdOf(id);
      const spec = sid !== null && this.specs.find((x) => x.id === sid);
      if (spec) { this.openVoicer(spec, spec.hands, 'comp'); return; }
      // a built-in: its rules as a copy of the player's own (the preset itself stays as it is)
      const base = drillBaseId(id);
      const copy = presetSpec(base, newId());
      if (copy) { this.voicerFor = 'comp'; this.voicer.open(copy.spec, true, presetNote(base, copy.missing, copy.differs)); }
    });
  }

  /** Open the builder: on one of the player's voicings, or a new one for one hand or two. */
  private openVoicer(spec: VoicingSpec | null, hands: 1 | 2, target: 'comp' | 'together'): void {
    this.voicerFor = target;
    this.voicer.open(spec ?? defaultSpec(newId(), target === 'together' ? 1 : hands), !spec);
  }

  /** The builder's Save: store the rules, re-register, and practise them (in the sub-tab their hands belong to). */
  private saveSpec(spec: VoicingSpec): void {
    const s = this.settings;
    this.specs = registerSpecs(putSpec(this.specs, spec));
    saveVoicingSpecs(this.specs);
    const id = specDrillId(spec.id);
    const wide = spec.hands === 2;
    // a voicing that changed hands can't stay where it was
    if (wide && s.compDrill === id) s.compDrill = DEFAULTS.compDrill;
    if (wide && s.togetherLh === id) s.togetherLh = DEFAULTS.togetherLh;
    if (!wide && s.wideDrill === id) s.wideDrill = DEFAULTS.wideDrill;
    if (this.voicerFor === 'together' && !wide) s.togetherLh = id;
    else {
      if (wide) s.wideDrill = id; else s.compDrill = id;
      if (s.mode === 'comping') { s.compHands = wide ? 'wide' : 'left'; s.compEtudes = false; }
    }
    this.afterSpecs();
  }

  private removeSpec(specId: string): void {
    const s = this.settings;
    this.specs = registerSpecs(removeSpec(this.specs, specId));
    saveVoicingSpecs(this.specs);
    const id = specDrillId(specId);
    if (s.compDrill === id) s.compDrill = DEFAULTS.compDrill;
    if (s.wideDrill === id) s.wideDrill = DEFAULTS.wideDrill;
    if (s.togetherLh === id) s.togetherLh = DEFAULTS.togetherLh;
    this.afterSpecs();
  }

  /** The drills changed under their ids: forget their voicings, and show the drill now picked. */
  private afterSpecs(): void {
    const s = this.settings;
    this.suggestCache = null;
    this.shapeCache = null;
    this.setMode(s.mode); // picks the open sub-tab's drill, and redraws the lists, rules and chart
    this.fillDrills();
    this.showDrill();
    this.refreshChart();
    this.showSummaries();
  }

  private renderRhythmGrid(r: CustomRhythm): void {
    const lab = (k: number) => (k % 2 ? '&' : String(k / 2 + 1));
    const word = ['off', 'short', 'held'];
    $('rhythmGrid').innerHTML = r.bars.map((bar, bi) =>
      `<div class="rbar">${Array.from({ length: STEPS }, (_, k) => `<span class="rlab">${lab(k)}</span>`).join('')}`
      + bar.map((st, k) => `<button type="button" class="rstep s${st}${k % 2 ? '' : ' beat'}" data-bar="${bi}" data-step="${k}" `
        + `title="Bar ${bi + 1}, ${lab(k) === '&' ? `the "and" of ${(k - 1) / 2 + 1}` : `beat ${lab(k)}`}: ${word[st]}" aria-label="Bar ${bi + 1} step ${k + 1}: ${word[st]}">${st === 2 ? '—' : st === 1 ? '•' : ''}</button>`).join('')
      + '</div>').join('');
  }

  private showRhythm(): void {
    const mine = this.customSelected();
    $('rhythmEdit').hidden = !mine;
    $('rhythmDelete').hidden = !mine;
    const newBtn = $('rhythmNew');
    newBtn.title = mine ? 'Duplicate this rhythm' : 'A rhythm of your own, starting from this one';
    newBtn.setAttribute('aria-label', mine ? 'Duplicate' : 'New rhythm from this');
    newBtn.innerHTML = icon(mine ? 'copy' : 'plus');
    $('artRhythm').hidden = !!mine; // its grid is right there
    if (mine) {
      const box = $<HTMLInputElement>('rhythmName');
      if (document.activeElement !== box) box.value = mine.name;
      $<HTMLInputElement>('rhythmTwo').checked = mine.bars.length === 2;
      this.renderRhythmGrid(mine);
      $('autoRhythmHelp').textContent = 'Your own rhythm: edit it below.';
      return;
    }
    const r = this.settings[this.rhythmKey()];
    $('autoRhythmHelp').textContent = COMP_RHYTHMS.find((x) => x.id === r)?.description ?? '';
    $('artRhythm').innerHTML = isRhythm(r) ? artRhythm(rhythmAsGrid(r, r === 'mixed' ? 2 : undefined)) : '';
  }

  private showFeel(): void {
    const s = this.settings;
    $('feelHelp').textContent = FEELS.find((f) => f.id === s.feel)?.description ?? '';
    const walking = $<HTMLInputElement>('walking');
    walking.disabled = s.feel !== 'swing';
    $('walkingHelp').textContent = s.feel === 'swing' ? '' : 'Off here: walking bass is a swing feel. The Brazilian bass plays its own two-feel pattern.';
    $('walkingRow').classList.toggle('off', s.feel !== 'swing');
    const styles = DRUM_STYLES.filter((d) => d.feel === s.feel);
    const sel = $<HTMLSelectElement>('drumStyle');
    sel.innerHTML = styles.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
    sel.value = s.drums[s.feel];
    $('drumsHelp').textContent = styles.find((d) => d.id === s.drums[s.feel])?.description ?? '';
    $('drumSwingRow').classList.toggle('off', s.feel !== 'swing');
    $<HTMLInputElement>('drumSwing').disabled = s.feel !== 'swing';
  }

  /** The bpm box: type a tempo; it takes on Enter or leaving the box (clamped to the slider's range), Escape undoes. */
  private initTempoBox(): void {
    const box = $<HTMLInputElement>('tempoVal');
    const slider = $<HTMLInputElement>('tempo');
    box.addEventListener('change', () => {
      const v = Math.round(+box.value);
      if (!box.value.trim() || !Number.isFinite(v)) { box.value = slider.value; return; }
      const bpm = Math.min(+slider.max, Math.max(+slider.min, v));
      box.value = String(bpm);
      if (bpm === +slider.value) return;
      slider.value = String(bpm);
      slider.dispatchEvent(new Event('input')); // the slider's own handler saves and shows it
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') box.blur(); // blurring fires change
      if (e.key === 'Escape') { box.value = slider.value; box.blur(); }
    });
    box.addEventListener('focus', () => box.select());
  }

  /** The header's song (a click opens Changes) and tempo box (typed in, it drives the Feel card's slider). */
  private initHeaderSong(): void {
    const box = $<HTMLInputElement>('hdrTempo');
    const slider = $<HTMLInputElement>('tempo');
    box.value = slider.value;
    box.addEventListener('change', () => {
      const v = Math.round(+box.value);
      if (!box.value.trim() || !Number.isFinite(v)) { box.value = slider.value; return; }
      const bpm = Math.min(+slider.max, Math.max(+slider.min, v));
      box.value = String(bpm);
      if (bpm === +slider.value) return;
      slider.value = String(bpm);
      slider.dispatchEvent(new Event('input'));
    });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') box.blur();
      if (e.key === 'Escape') { box.value = slider.value; box.blur(); }
    });
    box.addEventListener('focus', () => { if (!box.readOnly) box.select(); });
    // the metronome swaps the box for a slider (the number stays, as its readout) and back
    const slide = $<HTMLInputElement>('hdrTempoSlide');
    const mode = $('hdrTempoMode');
    const showMode = () => {
      const on = this.settings.tempoSlide;
      slide.hidden = !on;
      box.readOnly = on;
      box.tabIndex = on ? -1 : 0;
      $('hdrBpm').classList.toggle('sliding', on);
      mode.setAttribute('aria-pressed', String(on));
      slide.value = slider.value;
    };
    // the pill opening and closing: its width eased from the old to the new (layout settles at once; the animation only draws it)
    const pill = $('hdrBpm');
    let grow: Animation | null = null;
    mode.addEventListener('click', () => {
      const from = pill.getBoundingClientRect().width;
      grow?.cancel();
      this.settings.tempoSlide = !this.settings.tempoSlide;
      saveSettings(this.settings);
      showMode();
      if (this.settings.tempoSlide) slide.focus({ preventScroll: true }); else box.focus({ preventScroll: true });
      const to = pill.getBoundingClientRect().width;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');
      if (still || Math.abs(to - from) < 2 || !pill.animate) return;
      grow = pill.animate([{ width: `${from}px`, flex: 'none', overflow: 'hidden' }, { width: `${to}px`, flex: 'none', overflow: 'hidden' }],
        { duration: 220, easing: 'cubic-bezier(.2, .7, .3, 1)' });
      grow.onfinish = grow.oncancel = () => { grow = null; };
    });
    slide.addEventListener('input', () => {
      if (slide.value === slider.value) return;
      slider.value = slide.value;
      slider.dispatchEvent(new Event('input')); // the Feel card's slider: the setting, the header's number
    });
    showMode();
    this.initSongPop();
  }

  /**
   * The Changes popover: the header's song pill opens it under itself (the progression, its key, the chord text and
   * the builder, iReal and saving buttons), closed by the pill again, Escape or a press outside it (a dialog it opens
   * included). Fixed to the screen, so the header's layout never moves for it.
   */
  private initSongPop(): void {
    const pop = $('songPop'), btn = $('hdrSong'), line = $('songLine');
    const place = () => {
      // under the song's line where it has one (a phone), else under the pill
      const r = (line.offsetParent ? line : btn).getBoundingClientRect(), w = pop.offsetWidth;
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left));
      Object.assign(pop.style, { left: left + 'px', top: r.bottom + 8 + 'px', maxHeight: `${window.innerHeight - r.bottom - 16}px` });
    };
    const show = (on: boolean) => {
      if (on === !pop.hidden) return;
      pop.hidden = !on;
      for (const b of [btn, line]) { b.setAttribute('aria-expanded', String(on)); b.classList.toggle('open', on); }
      if (on) place();
    };
    this.showSongPop = show;
    for (const b of [btn, line]) b.addEventListener('click', (e) => {
      e.stopPropagation();
      b.blur();
      const on = !!pop.hidden;
      show(on);
      // the search, with a mouse (a finger: no keyboard popping up over the list)
      if (on && !this.session && matchMedia('(pointer: fine)').matches) $('spSearch').focus({ preventScroll: true });
      if (on) $('spList').querySelector('li.on')?.scrollIntoView({ block: 'nearest' });
    });
    for (const el of [btn, line, pop]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', () => show(false));
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden && !document.querySelector('dialog[open]')) show(false); });
    window.addEventListener('resize', () => { if (!pop.hidden) place(); });
    // the chord text opening or closing changes its height: keep it on screen
    new ResizeObserver(() => { if (!pop.hidden) place(); }).observe(pop);
  }

  /** Opens or closes the Changes popover (set by initSongPop). */
  private showSongPop: (on: boolean) => void = () => {};

  /** Tap tempo: each tap sets the slider from the taps so far; a pause of 2 s starts a new count. */
  private initTapTempo(): void {
    // the Feel card's Tap and the header's (in the tempo pill, while its slider is closed): one count between them
    const btns = [$<HTMLButtonElement>('tapBtn'), $<HTMLButtonElement>('hdrTap')];
    const slider = $<HTMLInputElement>('tempo');
    let taps: number[] = [];
    let idle: ReturnType<typeof setTimeout> | undefined;
    const label = (on: boolean, text: string) => { for (const b of btns) { b.classList.toggle('on', on); b.textContent = text; } };
    const tap = (t: number, btn: HTMLElement) => {
      taps = addTap(taps, t);
      // every tap answers: the key flashes and gives (the animation restarted, however fast the taps come)
      btn.classList.remove('hit');
      void btn.offsetWidth;
      btn.classList.add('hit');
      label(true, `Tap ${taps.length}`);
      clearTimeout(idle);
      idle = setTimeout(() => { taps = []; label(false, 'Tap'); }, TAP_RESET_MS);
      const bpm = tapBpm(taps, +slider.min, +slider.max, +slider.step);
      if (bpm !== null && bpm !== +slider.value) {
        slider.value = String(bpm);
        slider.dispatchEvent(new Event('input')); // the slider's own handler saves and shows it
      }
    };
    // pointerdown, not click: a click lands when the button is released, which drifts with how long you hold it
    for (const btn of btns) {
      btn.addEventListener('pointerdown', (e) => { if (e.button === 0) { e.preventDefault(); tap(e.timeStamp, btn); } });
      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.repeat) return;
        e.preventDefault();
        tap(e.timeStamp, btn);
      });
    }
  }

  /** The header's metronome: Play in the tempo pill starts a click a beat at the tempo set (changes heard from the next
   * beat), Stop ends it. Its own, apart from the transport: Start, or hearing a phrase, stops it. */
  private initMetronome(): void {
    const btn = $<HTMLButtonElement>('hdrMetro');
    btn.addEventListener('click', () => { if (this.metro?.running) this.stopMetronome(); else this.startMetronome(); btn.blur(); });
    this.showMetronome();
  }

  private startMetronome(): void {
    if (this.session || this.metro?.running) return;
    const ctx = this.audio.ensure();
    const out = this.audio.createSessionOutput();
    this.metroOut = out;
    const btn = $('hdrMetro');
    this.metro = new Metronome({
      now: () => ctx.currentTime,
      click: (t, accent) => this.audio.click(t, accent, out.click),
      bpm: () => this.settings.tempo,
      // the button flashes as each click is heard (the bar's first brighter)
      beat: (t, accent) => {
        window.setTimeout(() => {
          if (!this.metro?.running) return;
          btn.classList.remove('tick', 'down'); void btn.offsetWidth; btn.classList.add('tick'); btn.classList.toggle('down', accent);
        }, Math.max(0, this.audio.heardToPerf(t) - performance.now()));
      },
    });
    this.metro.start();
    this.showMetronome();
  }

  private stopMetronome(): void {
    if (!this.metro?.running) return;
    this.metro.stop();
    this.metroOut?.kill();
    this.metroOut = null;
    this.showMetronome();
  }

  private showMetronome(): void {
    const btn = $('hdrMetro'), on = !!this.metro?.running;
    btn.classList.toggle('on', on);
    btn.classList.remove('tick', 'down');
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Metronome: stop' : 'Metronome: play');
    btn.innerHTML = on ? '<i class="sq"></i>' : '<i class="tri"></i>';
  }

  /** Switch tabs: Lines (single-note drills) or Comping (voicing drills). Each tab keeps its own drill and split. */
  setMode(mode: Mode): void {
    if (this.session) return;
    const s = this.settings;
    mode = toolFor(s.instrument, mode); // a tab this instrument lacks (a lesson): its home instead
    if (s.mode === 'monitor' && mode !== 'monitor') { this.monitor.reset(); this.keyboard.clearHints(); }
    s.mode = mode;
    this.showFretPitch(); // what the neck shows depends on the tab
    const comping = mode === 'comping';
    const together = mode === 'together';
    const runs = runsOn(s); // Lines · Runs or Hands together
    // First the tab itself and which cards show: plain DOM that can't fail, so the sidebar is never left showing
    // every tab's cards at once if a later step throws.
    document.body.classList.toggle('play', mode === 'play');
    document.body.classList.toggle('lines', mode === 'lines');
    document.body.classList.toggle('comping', comping);
    document.body.classList.toggle('together', together);
    document.body.classList.toggle('walking', mode === 'walking');
    document.body.classList.toggle('monitor', mode === 'monitor');
    for (const [id, m] of TAB_IDS) $(id).setAttribute('aria-selected', String(m === mode));
    for (const [id, h] of [['handLeft', 'left'], ['handWide', 'wide']] as const) $(id).setAttribute('aria-selected', String(h === s.compHands && !s.compEtudes));
    $('handEtude').setAttribute('aria-selected', String(s.compEtudes));
    document.body.classList.toggle('etude', etudeOn(s));
    const licks = licksOn(s);
    for (const [id, k] of [['lineTargets', 'targets'], ['lineRuns', 'runs'], ['lineSolo', 'solo']] as const) $(id).setAttribute('aria-selected', String(k === lineKindOf(s) && !licks));
    $('lineLicks').setAttribute('aria-selected', String(licks));
    $('lineLicks').hidden = together; // Lines only
    $('lineTargets').title = together ? 'Targets: guide tones and chord tones on the beat in the right hand, over the left hand\'s voicings' : 'Targets: guide tones and chord tones, on the beat';
    $('lineRuns').title = together ? 'Runs: the right hand through each chord\'s scale, over the left hand\'s voicings' : 'Runs: the right hand through each chord\'s scale: steps, 3rds, triads, 7ths';
    $('lineSolo').title = together ? 'Solo: the right hand plays a solo built from real bars of jazz solos, over the left hand\'s voicings' : 'Solo: a whole solo over the changes, built from real bars of jazz solos. Listen, then play it back';
    $('compLevelSeg').style.display = comping ? '' : 'none';
    $('runBox').style.display = runs ? '' : 'none';
    $('togetherBox').style.display = together ? '' : 'none';
    $('soloBox').style.display = 'none'; // showSolo opens it for the solo drill
    $('rhHead').style.display = together ? '' : 'none';
    $('runHandsRow').style.display = runs || together ? '' : 'none';
    $('splitRow').style.display = comping || runs || together || mode === 'walking' || mode === 'play' ? 'none' : '';
    $('walkingRow').style.display = mode === 'walking' ? 'none' : ''; // you are the walking bass
    $('suggestRow').style.display = comping || together ? '' : 'none';
    $('stopGoRow').style.display = comping || mode === 'walking' ? '' : 'none';
    $('stopGoHelp').style.display = comping || mode === 'walking' ? '' : 'none';
    $('stopGoHelp').textContent = mode === 'walking'
      ? 'The band waits on each beat until you play its note. Play it right (by MIDI, or with Listen on) and the line goes on; play it in time and the band never stops. A wrong note is graded, then it keeps waiting.'
      : STOP_GO_HELP;
    $('secTension').style.display = comping ? '' : 'none';
    $('approachRow').style.display = comping ? '' : 'none';
    $('vCompRow').title = comping || together ? 'No backing piano here: you are the piano' : '';
    // Then the rest, step by step: one that throws is logged and the others still run.
    const steps: (() => void)[] = [
      () => { s.exercise = activeDrill(s); saveSettings(s); },
      () => this.syncFold(),
      () => this.fillDrills(),
      () => this.showSolo(),
      () => this.showRange(),
      () => this.showTension(),
      () => this.showAuto(),
      () => this.showSuggestHelp(),
      () => this.keyboard.markSplit(comping || mode === 'walking' || mode === 'play' ? 0 : runs ? s.runSplit : s.split),
      () => this.showHandsPreview(),
      () => this.showDrill(),
      () => this.refreshChart(),
      () => this.showBeatDots(4, -1),
      () => this.renderStats(),
      () => this.showSummaries(),
      () => this.setFeedback({ tone: 'miss', main: '', sub: 'You get one bar of count-in, then play along.', log: '' }),
      () => { if (mode === 'play') { this.endStep(); this.keyboard.clearHints(); } },
      () => { if (mode === 'monitor') { this.endStep(); this.keyboard.markSplit(0); this.showMonitorScale(); this.monitor.renderStaff(); } },
    ];
    for (const step of steps) {
      try { step(); } catch (e) { console.error('setMode:', e); }
    }
  }

  /** Monitor: the key's scale dotted on the piano (nothing with no key). */
  /** The Monitor's key and scale in the header: "E♭ Melodic minor", or "No key" and the scale. */
  private showMonKey(): void {
    const { tonic, scale } = this.monitor.keyLabel();
    $('hdrMonTonic').textContent = tonic || 'No key';
    $('hdrMonTonic').classList.toggle('none', !tonic);
    $('hdrMonMode').textContent = scale;
  }

  private showMonitorScale(): void {
    if (this.keyboard === this.fretboard) { this.showFretScale(); return; }
    const scale = this.monitor.scale();
    if (scale) this.keyboard.showHints({ targets: scale, notes: [] }); else this.keyboard.clearHints();
  }

  /** The key's scale's positions up the neck, and which one is shown (null: no key). */
  private fretPositions(): { boxes: Box[]; i: number } | null {
    const k = this.monitor.key();
    if (!k) return null;
    const inst = getInstrument(this.settings.instrument), semis = keyScale(k.mode).semis;
    const w = this.settings.fretWidth;
    const boxes = neckBoxes(inst, k.tonic, semis, w);
    const box = boxNear(boxes, this.settings.fretBox, scaleBoxes(inst, k.tonic, semis, w)[0]);
    return { boxes, i: boxes.indexOf(box) };
  }

  /** Monitor on a neck: the key's scale labelled by degree, in one box (‹ › move it down and up the neck), over the whole neck, or off. */
  private showFretScale(): void {
    const s = this.settings, k = this.monitor.key(), at = this.fretPositions();
    const off = s.fretShow === 'off';
    $('fretNoKey').hidden = !!k || off;
    $('fretPos').hidden = $('fretWide').hidden = !at || s.fretShow !== 'box';
    for (const b of $('fretBar').querySelectorAll<HTMLElement>('[data-fshow]')) {
      b.setAttribute('aria-checked', String(b.dataset.fshow === s.fretShow));
      b.toggleAttribute('disabled', !k && b.dataset.fshow !== 'off');
    }
    if (!k || !at || off) { this.fretboard.showScale(null); return; }
    const sc = keyScale(k.mode), box = at.boxes[at.i];
    this.fretboard.showScale({ tonic: k.tonic, semis: sc.semis, labels: sc.labels, box: s.fretShow === 'box' ? box : null });
    $('fretPosName').textContent = `Frets ${box.lo}–${box.hi}`;
    $<HTMLButtonElement>('fretPrev').disabled = at.i === 0;
    $<HTMLButtonElement>('fretNext').disabled = at.i === at.boxes.length - 1;
    $('fretWidthName').textContent = `${s.fretWidth} frets`;
    $<HTMLButtonElement>('fretNarrow').disabled = s.fretWidth <= BOX_MIN;
    $<HTMLButtonElement>('fretWider').disabled = s.fretWidth >= BOX_MAX;
    $('fretPosName').dataset.tip = `Position ${at.i + 1} of ${at.boxes.length} up the neck`;
  }

  /** Sound a chord briefly (the Monitor's history, a concept page's examples), where the player's own notes go. A note struck again is let go by its own strike, not the one before. */
  private playNotes(notes: number[], ms = 900): void {
    const strike = ++this.strikes;
    for (const m of notes) this.struck.set(m, strike);
    this.audio.ensure();
    for (const m of notes) if (this.sendMine()) this.midiOut.noteOn(m, 80); else this.audio.monitorOn(m, 80);
    setTimeout(() => { for (const m of notes) { if (this.struck.get(m) !== strike) continue; if (this.sendMine()) this.midiOut.noteOff(m); this.audio.monitorOff(m); } }, ms);
  }

  /**
   * The drill lists. Voicing drills come in two levels, picked apart from the list (Fundamentals / Beyond): the list
   * holds every drill of the sub-tab but shows only the current drill's level, so setting any drill shows its level.
   */
  private fillDrills(): void {
    const s = this.settings;
    const opt = (d: { id: string; name: string }, hide = false) => `<option value="${d.id}"${hide ? ' hidden' : ''}>${d.name}</option>`;
    const levelOf = (id: string): Level => (isVoicingDrill(id) ? getVoicingDrill(id).level : 'fundamentals');
    const voicingList = (reach: Reach, lv: Level) =>
      LEVELS.flatMap((l) => this.levelDrills(reach, l.id).map((d) => opt(d, l.id !== lv))).join('');
    const set = (id: string, html: string, value: string) => {
      const sel = $<HTMLSelectElement>(id);
      if (sel.innerHTML !== html) sel.innerHTML = html;
      sel.value = value;
    };
    if (s.mode === 'comping') {
      const lv = levelOf(s.exercise);
      set('exercise', voicingList(s.compHands, lv), s.exercise);
      $<HTMLSelectElement>('compLevel').value = lv;
    } else if (s.mode === 'walking') {
      set('exercise', WALK_GROUPS.map((g) => `<optgroup label="${g.name}">${WALK_DRILLS.filter((d) => d.group === g.id).map((d) => opt(d)).join('')}</optgroup>`).join(''), s.exercise);
      this.showWalkDrills();
    } else {
      set('exercise', (runsOn(s) ? RUN_DRILLS : soloOn(s) ? SOLO_DRILLS : LINE_DRILLS).map((d) => opt(d)).join(''), s.exercise);
    }
    const lhLv = levelOf(s.togetherLh);
    set('togetherLh', voicingList('left', lhLv), s.togetherLh);
    $<HTMLSelectElement>('lhLevel').value = lhLv;
    this.showSegs();
  }

  /** Walking: the kind of drill browsed (null: the drill's own), and the drill last picked of each kind. */
  private walkGroup: WalkGroup | null = null;
  private lastWalk = new Map<WalkGroup, string>();

  /** Walking's drills: the kinds as buttons, the browsed kind's drills as rows, each with its pattern drawn. */
  private showWalkDrills(): void {
    const s = this.settings;
    const cur = isWalkDrill(s.exercise) ? getWalkDrill(s.exercise) : null;
    if (cur) this.lastWalk.set(cur.group, cur.id);
    const g = this.walkGroup ?? cur?.group ?? 'time';
    $('walkGroups').innerHTML = WALK_GROUPS.map((x) => `<button type="button" data-wg="${x.id}" aria-pressed="${x.id === g}" data-tip="${attr(x.tip)}">${icon(x.icon as IconName)}<span>${x.name}</span></button>`).join('');
    // Mixed patterns: the techniques in it, each in its colour on the staff, and the dice
    const mix = s.exercise === 'walk-mix';
    $('walkMixBox').hidden = !mix;
    // a skip drill: which beat's "and" it skips on
    // a skip drill, or a mix with a skip in it: which beat's "and" it skips on
    $('walkSkipBox').hidden = !(isSkipDrill(s.exercise) || (mix && mixHasSkip(s.walkMix)));
    const skipAt = mix ? s.walkMixSkip : s.walkSkip;
    for (const b of $('walkSkipAt').querySelectorAll<HTMLElement>('[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === String(skipAt)));
    if (mix) {
      const on = s.walkMix ?? WALK_MOVES.map((m) => m.id);
      $('walkMoves').innerHTML = WALK_MOVES.map((m) => `<button type="button" data-wm="${m.id}" aria-pressed="${on.includes(m.id)}" style="--ink:${wordInk(moveWord(m.id))}" data-tip="${attr(m.name)}"><i></i><span class="wd-pat">${walkTokens(m.tokens)}</span></button>`).join('');
      // All greys out when every technique is in, Clear when none is
      ($('walkAll') as HTMLButtonElement).disabled = !s.walkMix;
      ($('walkClear') as HTMLButtonElement).disabled = !!s.walkMix && !s.walkMix.length;
    }
    $('walkList').innerHTML = WALK_DRILLS.filter((d) => d.group === g).map((d) =>
      `<button type="button" class="walk-drill" data-wd="${d.id}" aria-pressed="${d.id === s.exercise}" data-tip="${attr(d.name + ': ' + d.description)}"><span class="wd-name">${d.name}</span><span class="wd-pat" aria-hidden="true">${walkTokens(d.tokens)}</span></button>`).join('');
  }

  private initWalkDrills(): void {
    const pick = (id: string) => {
      if (this.session) return;
      const sel = $<HTMLSelectElement>('exercise');
      sel.value = id;
      sel.dispatchEvent(new Event('input'));
    };
    $('walkGroups').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-wg]');
      if (!b || this.session) return;
      const g = b.dataset.wg as WalkGroup;
      this.walkGroup = g;
      pick(this.lastWalk.get(g) ?? WALK_DRILLS.find((d) => d.group === g)!.id); // the one last used there, else its first
    });
    $('walkList').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-wd]');
      if (b) pick(b.dataset.wd!);
    });
    // the vocabulary used: a technique in or out, all of them, none, another roll
    const mixed = () => { saveSettings(this.settings); this.showWalkDrills(); this.showStitches(); this.updateHints(); };
    $('walkMoves').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-wm]');
      if (!b || this.session) return;
      const s = this.settings, all = WALK_MOVES.map((m) => m.id);
      const on = new Set(s.walkMix ?? all);
      if (on.has(b.dataset.wm!)) on.delete(b.dataset.wm!); else on.add(b.dataset.wm!);
      s.walkMix = on.size === all.length ? null : all.filter((m) => on.has(m));
      mixed();
    });
    $('walkAll').addEventListener('click', () => { if (this.session) return; this.settings.walkMix = null; mixed(); });
    $('walkClear').addEventListener('click', () => { if (this.session) return; this.settings.walkMix = []; mixed(); });
    $('walkSkipAt').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
      if (!b || this.session) return;
      const at = b.dataset.v === 'each' ? 'each' : (+b.dataset.v! as 1 | 2 | 3);
      if (this.settings.exercise === 'walk-mix') this.settings.walkMixSkip = at; else this.settings.walkSkip = at;
      mixed();
    });
    $('walkDice').addEventListener('click', () => { if (this.session) return; this.settings.walkSeed = this.settings.walkSeed % 9999 + 1; mixed(); });
  }

  /**
   * Drop 2 inversions: the chord to practice, picked under the drill. A root and a kind are the Key and a one-chord
   * chart, so nothing else is stored; other changes light neither.
   */
  private showOneChord(): void {
    this.showEtudes();
    const s = this.settings, on = s.mode === 'comping' && isVoicingDrill(s.exercise) && ['wide-drop2-inv', 'wide-drop2-dim'].includes(drillBaseId(s.exercise));
    $('onePick').hidden = !on;
    if (!on) return;
    $('oneDim').setAttribute('aria-pressed', String(drillBaseId(s.exercise) === 'wide-drop2-dim'));
    $<HTMLButtonElement>('oneDim').disabled = !!this.session;
    const kind = ONE_CHORDS.find((k) => k.preset === s.preset), root = kind ? this.oneRoot() : null;
    const off = this.session ? ' disabled' : '';
    $('oneRoots').innerHTML = [...CYCLE_KEYS, 'all'].map((k) =>
      `<button type="button" data-root="${k}" aria-pressed="${k === root}"${k === 'all' ? ' data-tip="All 12 roots, round the cycle of 4ths"' : ''}${off}>${k === 'all' ? 'All 12' : noteLbl(k)}</button>`).join('');
    $('oneKinds').innerHTML = ONE_CHORDS.map((k) =>
      `<button type="button" data-kind="${k.preset}" aria-pressed="${k === kind}" data-tip="${attr(k.name)}"${off}>${pretty(k.quality)}</button>`).join('');
  }

  /** The root a one-chord chart is on: the Key, or the chart's own where the Key is Default. */
  private oneRoot(): string {
    const s = this.settings;
    return s.key === 'default' ? PRESETS.find((p) => p.id === s.preset)?.defaultKey ?? 'C' : s.key;
  }

  private initOneChord(): void {
    const set = (id: string, v: string) => {
      const sel = $<HTMLSelectElement>(id);
      sel.value = v;
      sel.dispatchEvent(new Event('input'));
    };
    $('oneDim').addEventListener('click', () => { // a drill of its own: the same inversions, the diminished between
      if (!this.session) set('exercise', drillBaseId(this.settings.exercise) === 'wide-drop2-dim' ? 'wide-drop2-inv' : 'wide-drop2-dim');
    });
    $('onePick').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-root], [data-kind]');
      if (!b || this.session) return;
      const { root, kind } = b.dataset;
      const one = ONE_CHORDS.some((k) => k.preset === this.settings.preset);
      const to = root ?? (one ? this.oneRoot() : 'C'); // a new kind keeps the root; from other changes, C
      const chart = kind ?? (one ? this.settings.preset : ONE_CHORDS[0]!.preset);
      if (chart !== this.settings.preset) set('preset', chart); // first: the Key list is the chart's
      if (to !== this.settings.key) set('key', to);
      $('onePick').querySelector<HTMLElement>(root ? `[data-root="${root}"]` : `[data-kind="${kind}"]`)?.focus(); // drawn again
    });
  }

  // ---------------------------------------------------------------- Comping · Exercises
  private etudes: Etude[] = loadEtudes();
  /** The exercise open (one that's gone: the first). */
  private etude(): Etude { return this.etudes.find((e) => e.id === this.settings.etude) ?? this.etudes[0]!; }
  private etudeHits(): EtudeHit[] { return etudeHits(this.etude(), this.settings.etudeKey); }

  /** The exercise's panel, as it is now; a field being typed in is left alone. */
  private showEtudes(): void {
    const e = this.etude(), s = this.settings;
    const pick = $<HTMLSelectElement>('etudePick');
    pick.replaceChildren(...this.etudes.map((x) => new Option(x.name, x.id)));
    pick.value = e.id;
    $('etudeDesc').textContent = describeEtude(e);
    $<HTMLSelectElement>('etudeKey').value = s.etudeKey;
    for (const [id, v] of [['etudeName', e.name], ['etudeNote', e.note]] as const) {
      const el = $<HTMLInputElement>(id);
      if (document.activeElement !== el) el.value = v;
    }
    for (const el of $('etudeRules').querySelectorAll<HTMLSelectElement>('[data-rule]')) el.value = String(e[el.dataset.rule as keyof EtudeRules]);
    for (const el of $('etudeBox').querySelectorAll<HTMLInputElement>('select, input, button')) el.disabled = !!this.session;
    if (this.etudes.length < 2) $<HTMLButtonElement>('etudeDel').disabled = true; // there's always one
  }

  /** Keep the exercise's changes, and play them from the next Start. */
  private saveEtude(e: Etude): void {
    this.etudes = putEtude(this.etudes, e);
    saveEtudes(this.etudes);
    this.openEtude(e.id);
  }

  private openEtude(id: string): void {
    this.settings.etude = id;
    saveSettings(this.settings);
    this.showEtudes();
    this.scoreHits.clear();
    this.scoreMarks.clear();
    this.setFeedback({ tone: 'miss', main: '', sub: '', log: '' });
    this.refreshChart();
    this.renderStats();
    this.showSummaries();
  }

  private initEtudes(): void {
    $('etudeKey').innerHTML = MAJOR_KEYS.map((k) => `<option value="${k}">${noteLbl(k)}</option>`).join('');
    $('etudePick').addEventListener('input', () => this.openEtude($<HTMLSelectElement>('etudePick').value));
    $('etudeKey').addEventListener('input', () => { this.settings.etudeKey = $<HTMLSelectElement>('etudeKey').value; this.openEtude(this.etude().id); });
    $('etudeRules').addEventListener('input', (ev) => {
      const el = ev.target as HTMLSelectElement, rule = el.dataset.rule;
      if (rule) this.saveEtude({ ...this.etude(), [rule]: rule === 'outside' || rule === 'ending' ? el.value : Number(el.value) });
    });
    $('etudeName').addEventListener('change', () => this.saveEtude({ ...this.etude(), name: $<HTMLInputElement>('etudeName').value }));
    $('etudeNote').addEventListener('input', () => { // as it's typed, while playing too
      this.etudes = putEtude(this.etudes, { ...this.etude(), note: $<HTMLTextAreaElement>('etudeNote').value });
      saveEtudes(this.etudes);
    });
    $('etudeNew').addEventListener('click', () => {
      this.saveEtude({ ...this.etude(), id: newId(), note: '' });
      $<HTMLDetailsElement>('etudeRules').open = true;
      $<HTMLInputElement>('etudeName').select();
    });
    $('etudeDel').addEventListener('click', () => {
      const e = this.etude();
      if (this.session || this.etudes.length < 2 || !confirm(`Delete the exercise “${e.name}”?`)) return;
      this.etudes = removeEtude(this.etudes, e.id);
      saveEtudes(this.etudes);
      this.openEtude(this.etudes[0]!.id);
    });
  }

  /** One sub-tab's voicing drills at one level, in list order. */
  private levelDrills(reach: Reach, level: Level): VoicingDrill[] {
    return allVoicingDrills().filter((d) => d.reach === reach && d.level === level);
  }

  /** The last drill picked at each level (per sub-tab), so switching level and back returns to it. */
  private lastAtLevel = new Map<string, string>();
  /** Invented solo: a device's strength before it was switched off, to switch it back on at. */
  private lastStrength = new Map<Device, number>();

  /** The level switches: show that level's drills and pick the one last used there (else its first). */
  private initLevels(): void {
    const s = this.settings;
    const pick = (levelSel: string, listSel: string, reach: () => Reach) => {
      $(levelSel).addEventListener('input', () => {
        if (this.session) return;
        const lv = $<HTMLSelectElement>(levelSel).value as Level;
        const ids = this.levelDrills(reach(), lv).map((d) => d.id);
        if (!ids.length) { // Mine, with nothing built yet for these hands: build one
          this.fillDrills(); // the level stays where it was
          this.openVoicer(null, reach() === 'wide' ? 2 : 1, levelSel === 'lhLevel' ? 'together' : 'comp');
          return;
        }
        const last = this.lastAtLevel.get(`${listSel}:${reach()}:${lv}`);
        const list = $<HTMLSelectElement>(listSel);
        list.value = last && ids.includes(last) ? last : ids[0];
        list.dispatchEvent(new Event('input')); // the list then shows this level
      });
    };
    pick('compLevel', 'exercise', () => s.compHands);
    pick('lhLevel', 'togetherLh', () => 'left');
  }


  /** Auto-play: this tab's switch, what it plays here, and the rhythm where there are voicings to strike. */
  private showAuto(): void {
    const s = this.settings;
    $<HTMLInputElement>('autoPlay').checked = autoOn(s);
    // a rhythm wherever there are voicings to strike: Auto-play's left hand, or on Play and Lines the band's piano
    const voicings = s.mode !== 'walking';
    for (const id of ['autoRhythmRow', 'artRhythm', 'rhythmEdit']) $(id).style.display = voicings ? '' : 'none';
    $('autoRhythmSub').style.display = voicings && !(s.mode === 'comping' && s.compHands === 'wide') ? '' : 'none'; // Two hands strikes both
    $('autoRhythmSub').textContent = this.rhythmKey() === 'bandRhythm' ? 'Piano Rhythm' : 'Left Hand Rhythm';
    this.fillRhythms(); this.showRhythm(); // this tab's rhythm: the band's piano or Auto-play's
    const what = etudeOn(s)
      ? 'the exercise, both hands, exactly as written'
      : s.mode === 'walking'
      ? 'a walking line on the bass that keeps the drill\'s rules: the root on each chord, the pattern\'s tones, approach notes leading into the next chord'
      : s.mode === 'lines' && isSoloDrill(s.exercise)
      ? 'the invented solo, swung, every note named for what it does (a target, an enclosure into one, a bebop scale…)'
      : s.mode === 'lines' && runsOn(s)
      ? 'the run through each chord\'s scale, from where the hint says to start'
      : s.mode === 'lines'
      ? 'the line the targets point to: guide tones moving to the nearest at each change, chord tones up and down'
      : s.mode === 'together' && soloOn(s)
      ? 'the generated solo in the right hand and the left hand\'s suggested voicings, in the rhythm below'
      : s.mode === 'together' && !runsOn(s)
      ? 'the line the targets point to in the right hand and the left hand\'s suggested voicings, in the rhythm below'
      : s.mode === 'together'
      ? 'the run through each chord\'s scale (from where the hint says to start) and the left hand\'s suggested voicings, in the rhythm below'
      : 'on every chord, the voicing it suggests (as set under Playing › Suggest), in the rhythm below';
    $('autoPlayHelp').textContent = s.mode === 'walking'
      ? `Listen instead of playing: the app plays ${what}, lit on the neck and every note explained. What you play isn't graded and there's no summary. Its volume is the Bass slider. Stop & go is off while it's on.`
      : `Listen instead of playing: the app plays ${what}, with the keys lit and every note explained. `
      + 'Your own keys aren\'t graded and there\'s no summary. Its volume is the Comping piano slider'
      + (s.mode === 'comping' ? '. Stop & go is off while it\'s on.' : '.');
  }

  private showSuggestHelp(): void {
    const s = this.settings;
    $('suggestHelp').style.display = s.mode !== 'lines' && s.mode !== 'walking' ? '' : 'none';
    $('suggestHelp').textContent = s.suggest === 'plan'
      ? 'Looks a few chords ahead and weighs how each voicing sounds: a smooth top note, the style\'s register, colours that suit where the chord goes (♭9 ♭13 into a minor chord). May move a little more now; grading credits it.'
      : 'Shows exactly the voicing your move is measured against: follow it and every move is the smoothest.';
  }

  /** The Range row's presets and From / To limits: the left hand's, or (Two hands) the two-hand range's. */
  private rangeKind() {
    const s = this.settings;
    return this.twoHands()
      ? { presets: WIDE_RANGE_PRESETS, lo: s.wideLo, hi: s.wideHi, min: MIN_WIDE_SPAN, limits: WIDE_LIMITS, custom: this.customWide }
      : { presets: LH_RANGE_PRESETS, lo: s.compLo, hi: s.compHi, min: MIN_RANGE_SPAN, limits: { lo: 40, hi: 84 }, custom: this.customRange };
  }

  /** Fill the Range row's selects for the current hand(s), when they change. */
  private fillRangeOptions(): void {
    const k = this.rangeKind(), preset = $<HTMLSelectElement>('compRange');
    const html = k.presets.map((p) => `<option value="${p.id}">${p.name}</option>`).join('') + '<option value="custom">Custom…</option>';
    if (preset.innerHTML === html) return;
    preset.innerHTML = html;
    // From and To leave the narrowest range between them, so widening a too-narrow range (fixRange) always lands on a listed note
    const opts = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
      .map((m) => `<option value="${m}">${noteLbl(midiName(m))}</option>`).join('');
    $('compLo').innerHTML = opts(k.limits.lo, k.limits.hi - k.min);
    $('compHi').innerHTML = opts(k.limits.lo + k.min, k.limits.hi);
  }

  /** Comping range: a preset, or Custom with From / To; the left hand's, or the two-hand range under Two hands. */
  private initRangeControls(): void {
    const s = this.settings;
    const preset = $<HTMLSelectElement>('compRange');
    this.fillRangeOptions();
    const apply = (r: Range) => {
      if (this.twoHands()) { s.wideLo = r.lo; s.wideHi = r.hi; } else { s.compLo = r.lo; s.compHi = r.hi; }
      saveSettings(s);
      this.showRange();
      this.keyboard.markRange(this.compRange());
      this.showSummaries();
    };
    preset.addEventListener('input', () => {
      const p = this.rangeKind().presets.find((x) => x.id === preset.value);
      if (this.twoHands()) this.customWide = !p; else this.customRange = !p;
      if (p) apply(p.range);
      else { this.showRange(); this.setRangeEdit(true); } // Custom: drag the ends on the piano
    });
    preset.addEventListener('change', () => preset.blur());
    const span = $<HTMLSelectElement>('handSpan');
    span.innerHTML = HAND_SPANS.map((h) => `<option value="${h.semis}">${h.label} (${h.semis})</option>`).join('');
    if (!HAND_SPANS.some((h) => h.semis === s.handSpan)) s.handSpan = DEFAULT_HAND_SPAN;
    span.value = String(s.handSpan);
    span.addEventListener('input', () => { s.handSpan = +span.value; saveSettings(s); this.showRange(); this.showSummaries(); });
    span.addEventListener('change', () => span.blur());
    for (const end of ['lo', 'hi'] as const) {
      const el = $<HTMLSelectElement>(end === 'lo' ? 'compLo' : 'compHi');
      el.addEventListener('input', () => {
        const k = this.rangeKind();
        apply(fixRange(end === 'lo' ? +el.value : k.lo, end === 'hi' ? +el.value : k.hi, end, k.min));
      });
      el.addEventListener('change', () => el.blur());
    }
  }

  /** Custom was picked, even if the From / To happen to match a preset. */
  private customRange = false;
  private customWide = false;

  /** Reflect the comping range in its controls and help text. */
  private showRange(): void {
    const s = this.settings;
    this.fillRangeOptions();
    const k = this.rangeKind();
    const p = k.presets.find((x) => x.range.lo === k.lo && x.range.hi === k.hi);
    const custom = k.custom || !p;
    const wide = s.mode === 'comping' && this.twoHands();
    $<HTMLSelectElement>('compRange').value = custom ? 'custom' : p!.id;
    $('compRangeRow').style.display = s.mode === 'comping' ? '' : 'none';
    $('compCustomRow').style.display = 'none'; // a custom range is dragged on the piano
    $('handSpanRow').style.display = $('handSpanHead').style.display = (s.mode === 'comping' && !wide) || s.mode === 'together' ? '' : 'none';
    this.showHandsPreview(); // the range's handles
    this.keyboard.markRange(s.mode === 'comping' && !etudeOn(s) ? this.compRange() : null);
    $<HTMLSelectElement>('compLo').value = String(k.lo);
    $<HTMLSelectElement>('compHi').value = String(k.hi);
    const name = (m: number) => noteLbl(midiName(m));
    const r = this.compRange();
    $('splitHelp').textContent = s.mode === 'together' && !runsOn(s)
      ? `Your left hand voices the chords between ${name(r.lo)} and ${name(r.hi)}; your right hand plays ${soloOn(s) ? 'the solo' : 'the targets'} from ${name(s.runSplit)} up. Bigger left-hand voicings need room: if no voicing is suggested, move the split up.`
      : s.mode === 'together'
      ? `Your left hand voices the chords between ${name(r.lo)} and ${name(r.hi)}; your right hand runs from ${name(s.runSplit)} up to ${name(s.runTop)}, turning around at both. Bigger left-hand voicings (shells with the root, 4-note rootless) need room: if no voicing is suggested, move the split up.`
      : runsOn(s)
      ? `Your right hand runs from ${name(s.runSplit)} up to ${name(s.runTop)}, turning around at both. Notes below ${name(s.runSplit)} aren't graded: your left hand can comp there.`
      : wide
      ? `Two-hand voicings sit between ${name(r.lo)} and ${name(r.hi)}: every note there is graded, both hands together, and nothing outside it is suggested or accepted. Suggestions sit where the style likes them.`
      : s.mode === 'comping'
      ? `Voicings should sit between ${name(s.compLo)} and ${name(s.compHi)}: suggestions stay there, and lower is marked "too low". Notes above ${name(s.compHi)} are your right hand and aren't graded. Your hand reaches ${handSpanName(s.handSpan)}: nothing wider is suggested or accepted.`
      : 'Only notes from the split up are graded, so your left hand can comp underneath. Off = every note counts.';
  }

  /** The mixer: a dropdown that stays open while you play, closed by Mix again, Escape or a click elsewhere. */
  private initMixer(): void {
    const panel = $('mixPanel');
    const btn = $('mixBtn');
    btn.addEventListener('click', (e) => { e.stopPropagation(); panel.hidden = !panel.hidden; btn.blur(); });
    // Pressing Mix mustn't count as a click elsewhere, or it would close the panel and then reopen it.
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.addEventListener('pointerdown', () => { panel.hidden = true; });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.hidden = true; });
  }

  private initSettingsDialog(): void {
    const dlg = $<HTMLDialogElement>('settingsDlg');
    const open = () => { $('mixPanel').hidden = true; dlg.showModal(); };
    $('settingsBtn').addEventListener('click', open);
    $('midiStatus').addEventListener('click', open);
    $('settingsClose').addEventListener('click', () => dlg.close());
    // A press on the backdrop (outside the dialog's box) closes it. Checked on pointerdown so
    // dragging a slider out of the box doesn't count.
    dlg.addEventListener('pointerdown', (e) => {
      if (e.target !== dlg) return;
      const r = dlg.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) dlg.close();
    });
  }

  /** Sidebar sections fold to one line; remember which are open. (Their help is on hover: tips.ts.) */
  private initSections(): void {
    const s = this.settings;
    for (const el of document.querySelectorAll<HTMLDetailsElement>('details.sec')) {
      const sec = el.dataset.sec!;
      el.open = s.openSecs.includes(sec);
      el.addEventListener('toggle', () => {
        s.openSecs = SECTIONS.filter((x) => (x === sec ? el.open : s.openSecs.includes(x)));
        saveSettings(s);
      });
    }
    // Fold all / open all: one icon in the sidebar's head (and C), showing what a click will do.
    // only the cards this tab shows (the Monitor's card on its tab, the others elsewhere)
    // (by the summary: an open card on a phone lays out as its parts, so the <details> itself has no box)
    const secs = (): HTMLDetailsElement[] => [...document.querySelectorAll<HTMLDetailsElement>('details.sec')].filter((el) => el.querySelector('summary')!.offsetParent !== null);
    // a phone: the cards are a strip of tabs (styles.css), one open at a time; the strip's end tabs marked for their corners
    const phone = matchMedia(PHONE);
    const oneOpen = (keep?: HTMLDetailsElement): void => {
      if (!phone.matches) return;
      const open = secs().filter((el) => el.open);
      const stay = keep?.open ? keep : open[0];
      for (const el of open) if (el !== stay) el.open = false;
    };
    const markEnds = (): void => {
      const shown = secs();
      for (const el of document.querySelectorAll<HTMLDetailsElement>('details.sec')) {
        el.classList.toggle('tab-first', el === shown[0]);
        el.classList.toggle('tab-last', el === shown[shown.length - 1]);
      }
    };
    for (const el of document.querySelectorAll<HTMLDetailsElement>('details.sec')) el.addEventListener('toggle', () => { if (el.open) oneOpen(el); });
    phone.addEventListener('change', () => { oneOpen(); markEnds(); });
    this.markSecEnds = () => { oneOpen(); markEnds(); };
    const foldBtn = $('collapseAll');
    const syncFold = (): void => {
      const anyOpen = secs().some((el) => el.open);
      foldBtn.dataset.icon = anyOpen ? 'fold' : 'unfold';
      foldBtn.dataset.tip = anyOpen ? 'Fold every card to its one-line summary (C)' : 'Open every card (C)';
      foldBtn.setAttribute('aria-label', anyOpen ? 'Fold all cards' : 'Open all cards');
      fillIcons(foldBtn.parentElement!);
    };
    const toggleAll = (): void => {
      const open = !secs().some((el) => el.open);
      for (const el of phone.matches && open ? secs().slice(0, 1) : secs()) el.open = open; // a phone opens the first tab
      syncFold();
    };
    for (const el of document.querySelectorAll('details.sec')) el.addEventListener('toggle', syncFold);
    // WebKit's multi-column sidebar (narrow screens) keeps a folded card's old height, leaving a gap the page under it
    // never moves up into: take it out of the layout for a moment so it measures again (the scroll kept)
    const sideEl = document.querySelector('aside')!;
    const remeasure = (): void => {
      if (getComputedStyle(sideEl).columnWidth === 'auto') return;
      const y = window.scrollY;
      sideEl.style.display = 'none';
      void sideEl.offsetHeight;
      sideEl.style.display = '';
      window.scrollTo(0, y);
    };
    for (const el of document.querySelectorAll('details.sec')) el.addEventListener('toggle', remeasure);
    this.syncFold = () => { syncFold(); this.markSecEnds(); }; // a tab change shows other cards
    syncFold();
    oneOpen();
    markEnds();
    foldBtn.addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); toggleAll(); });
    // Compact the sidebar to its icons whenever the player likes (only then: playing leaves it as it is): a button in its head, or [
    const sideBtn = $('sideFold');
    // a phone: no compacting at all (the cards are a strip of tabs on top); the setting stays for a wider screen
    const syncSide = (): void => {
      const folded = this.settings.sideFolded && !phone.matches;
      document.body.classList.toggle('side-folded', folded);
      sideBtn.setAttribute('aria-pressed', String(!folded)); // lit while the whole sidebar shows, plain when compacted
      sideBtn.dataset.tip = folded ? 'Show the whole sidebar ([)' : 'Compact the sidebar to its icons ([)';
      sideBtn.setAttribute('aria-label', folded ? 'Show the whole sidebar' : 'Compact the sidebar');
    };
    // Folded, the sidebar opens over the page while peeked: with a mouse while the pointer is
    // over it; on a touch screen a tap on the strip opens it and a tap anywhere else closes it (no hover to go by)
    // The tap that opens it does only that: the strip opens under the finger, so it would land on whatever appears there.
    const aside = document.querySelector('aside')!;
    const folded = (): boolean => this.settings.sideFolded && !phone.matches;
    const unpeek = (): void => {
      aside.classList.remove('peek');
      const f = document.activeElement;
      if (f instanceof HTMLElement && aside.contains(f)) f.blur(); // a focused control would keep it open
    };
    let touch = false;
    aside.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') aside.classList.add('peek'); });
    aside.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') aside.classList.remove('peek'); });
    document.addEventListener('pointerdown', (e) => {
      touch = e.pointerType !== 'mouse';
      if (!aside.contains(e.target as Node)) unpeek();
    }, true);
    aside.addEventListener('click', (e) => {
      if (!touch || !folded() || aside.classList.contains('peek') || (e.target as Element).closest('#sideFold')) return;
      e.preventDefault();
      e.stopPropagation();
      aside.classList.add('peek');
    }, true);
    const toggleSide = (): void => {
      if (phone.matches) return;
      this.settings.sideFolded = !this.settings.sideFolded;
      saveSettings(this.settings);
      unpeek(); // folding shows the strip at once, though the pointer is still over it
      syncSide();
    };
    syncSide();
    phone.addEventListener('change', syncSide);
    sideBtn.addEventListener('click', (e) => { (e.currentTarget as HTMLElement).blur(); toggleSide(); });
    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      const k = e.key.toLowerCase();
      if ((k !== 'c' && k !== '[') || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || document.querySelector('dialog[open]')) return;
      if (k === '[') { toggleSide(); return; }
      toggleAll();
    });
    $('irealBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      if (this.session) return;
      this.ireal.open();
    });
    // iReal Pro pasted into the chord box: a link opens its songs; its notation goes in as the app's chart text
    $('chartText').addEventListener('paste', (e) => {
      const t = e.clipboardData?.getData('text') ?? '';
      if (hasIRealLink(t)) { e.preventDefault(); this.ireal.open(t); return; }
      if (!looksLikeIReal(t)) return;
      let text: string;
      try { text = irealToChartText(t); } catch { return; }
      e.preventDefault();
      const box = e.currentTarget as HTMLTextAreaElement;
      box.setRangeText(text, box.selectionStart, box.selectionEnd, 'end');
      box.dispatchEvent(new Event('input'));
    });
    $('buildChords').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      if (this.session) return;
      this.endStep();
      const box = $<HTMLTextAreaElement>('chartText');
      this.builder.open(box.value, (text) => {
        box.value = text;
        box.dispatchEvent(new Event('input')); // as if typed: a built-in becomes Custom, a saved one is saved
      });
    });
    $<HTMLSelectElement>('loopFrom').addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      el.blur();
      if (el.value === '') { this.setLoop(null); return; }
      const from = +el.value, cur = this.activeLoop();
      const last = (this.full?.bars.length ?? 1) - 1;
      // keep the loop's length where it fits; a new loop takes up to 4 bars
      const len = cur ? cur[1] - cur[0] : 3;
      this.setLoop([from, Math.min(last, from + len)]);
    });
    $<HTMLSelectElement>('loopTo').addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      el.blur();
      const cur = this.activeLoop();
      if (cur) this.setLoop([cur[0], +el.value]);
    });
    $('loopOff').addEventListener('click', () => this.setLoop(null));
    $('stitchBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.settings.chartStitches = !this.settings.chartStitches;
      saveSettings(this.settings);
      this.showStitches();
    });
    const showZoom = () => {
      document.body.classList.toggle('chart-big', this.settings.chartBig);
      $('zoomBtn').setAttribute('aria-pressed', String(this.settings.chartBig));
      $('zoomBtn').setAttribute('aria-label', this.settings.chartBig ? 'Smaller bars' : 'Larger bars');
      $('zoomBtn').dataset.tip = this.settings.chartBig ? 'Smaller bars: four to a row' : 'Larger bars: two to a row instead of four';
    };
    // bars to a row as laid out (styles.css: two on a phone with the bars larger, else four): a held chord's joined
    // tile never crosses a row, so the chart regroups when that changes
    const narrow = matchMedia('(max-width: 560px)');
    const syncRow = () => {
      const per = narrow.matches && this.settings.chartBig ? 2 : 4;
      if (this.chartView.perRow === per) return;
      this.chartView.perRow = per;
      const chart = this.session?.cfg.chart ?? this.chart;
      if (chart) { this.renderChart(chart); this.refreshStep(); this.showStitches(); }
    };
    showZoom(); syncRow();
    narrow.addEventListener('change', syncRow);
    this.initLeadVoice();
    this.initFolds();
    this.initCardOrder();
    $('zoomBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.settings.chartBig = !this.settings.chartBig;
      saveSettings(this.settings);
      showZoom(); syncRow();
    });
    $('scalesBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.settings.chartScales = !this.settings.chartScales;
      saveSettings(this.settings);
      this.closeScalePick();
      const chart = this.session?.cfg.chart ?? this.chart;
      if (chart) { this.renderChart(chart); this.refreshStep(); }
    });
    $('thinkDial').innerHTML = DIALS.map((d) => `<option value="${d.id}">${d.name}</option>`).join('');
    $('thinkDial').addEventListener('change', (e) => {
      const el = e.currentTarget as HTMLSelectElement;
      el.blur();
      const was = this.dialKey();
      this.settings.thinkDial = el.value as Dial;
      this.thinkChanged(was);
    });
    $('dialInfo').addEventListener('click', (e) => { // the dial's rules, in the same popover as a chord's card
      const pop = $('scalePick'), b = e.currentTarget as HTMLElement;
      b.blur();
      if (!pop.hidden && pop.querySelector('.th-dial')) return this.closeScalePick();
      this.stopWay();
      pop.setAttribute('aria-label', 'What the dial\'s settings mean');
      pop.innerHTML = dialCard(this.settings.thinkDial);
      pop.onclick = null;
      pop.hidden = false;
      pop.scrollTop = 0;
      this.placePop(pop, b);
    });
    $('thinkBtn').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      const was = this.dialKey();
      this.settings.chartThink = !this.settings.chartThink;
      this.thinkChanged(was);
    });
    $('shapesBtn').addEventListener('click', () => {
      this.settings.chartShapes = !this.settings.chartShapes;
      saveSettings(this.settings);
      this.showShapes();
    });
    this.chartView.onBarShift = (bar) => this.shiftPickBar(bar);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.loopAnchor !== null) { this.loopAnchor = null; this.showLoopHint(); }
    });
    $('editChords').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.showChartEditor($('chartEditor').hidden === true);
    });
  }

  /** The chord text box: hidden unless asked for, a custom chart, or a typo to fix. */
  private showChartEditor(on: boolean): void {
    $('chartEditor').hidden = !on;
    $('editChords').title = on ? 'Hide the chord text' : 'Edit the chords';
    $('editChords').setAttribute('aria-expanded', String(on));
    $('editChords').setAttribute('aria-pressed', String(on));
  }

  /**
   * The rule chips: the comping drill's rules (Comping) or the left hand's (Together), a few words each, read off
   * the drill and the range it's graded in. A chip opens the rules dialog at its examples.
   */
  private showRules(): void {
    const s = this.settings;
    const chips = (el: string, id: string | null) => {
      $(el).hidden = !id;
      if (!id) return;
      const drill = asWritten(getVoicingDrill(id)); // the rules as written; what bends is in What's graded
      const range = this.compRange();
      const ex = this.chart ? chartExceptions(this.chart.segments.map((g) => g.chord), drill, range).length : 0;
      const html = ruleChips(drillRules(drill, range), drill, ex)
        .map((c) => `<button type="button" class="rchip rc-${c.kind}${c.warn ? ' warn' : ''}" data-sec="${c.sec}" data-drill="${id}" data-tip="${c.tip}">${c.text}</button>`).join('')
        + `<button type="button" class="rchip more" data-sec="shapes" data-drill="${id}" data-tip="The rules, by example">examples ›</button>`;
      if ($(el).innerHTML !== html) $(el).innerHTML = html;
    };
    chips('exRules', s.mode === 'comping' && isVoicingDrill(s.exercise) ? this.vid(s.exercise) : null);
    chips('lhRules', s.mode === 'together' && isVoicingDrill(s.togetherLh) ? this.vid(s.togetherLh) : null);
    this.showGraded();
    this.showShapes(); // the drill, range or chart may have changed
  }

  /**
   * Under each chord on the chart, its suggested voicing on a small keyboard (as the hints would lead into it: from a
   * fresh start, or from the voicing you played on the change before; a change you played shows yours; every keyboard spans all the chart's voicings, so they line up key for key): Comping's drill, or Together's left hand. Off with the Shapes switch, or on Lines.
   */
  private showShapes(): void {
    this.showStitches();
    const s = this.settings;
    const id = s.mode === 'comping' ? s.exercise : s.mode === 'together' ? s.togetherLh : '';
    const on = isVoicingDrill(id) && !etudeOn(s);
    $('shapesBtn').hidden = !on;
    $('shapesBtn').setAttribute('aria-pressed', String(s.chartShapes));
    const chart = this.session?.cfg.chart ?? this.chart;
    if (!on || !s.chartShapes || !chart) { this.chartView.setShapes(null); return; }
    const drill = getVoicingDrill(this.vid(id));
    const range = this.session?.cfg.voicingRange ?? this.compRange();
    const changes = chartChanges(chart);
    // where you played a valid voicing, the chart shows yours, and the changes after it lead on from it, as the hints do
    const mine = this.playedVoicings(changes);
    const played = changes.map((_, k) => mine(k)?.join(' ') ?? '').join('|');
    const key = [drill.id, range.lo, range.hi, range.reach, s.suggest, played].join();
    if (this.shapeCache?.chart !== chart || this.shapeCache.key !== key) {
      const plan = suggestedVoicings(chart, drill, range, s.suggest, mine);
      this.shapeCache = { chart, key, voicings: plan.map((v, k) => mine(k) ?? v) };
    }
    const all = this.shapeCache.voicings;
    const at = new Map(changes.map((ch, i) => [ch.start, { ch, i }]));
    const span = shapeSpan(all.flat()); // one keyboard for the whole chart: same length, keys lined up
    this.chartView.setShapes((beat) => {
      const c = at.get(passBeat(chart, beat, this.chartView.playedBar));
      if (!c) return null;
      const held = c.i > 0 && all[c.i].join() === all[c.i - 1].join();
      const notes = all[c.i] ?? [];
      const next = nextChordOf(changes, c.i);
      // the A/B badge picks the form here (not while playing)
      const pick = this.session ? undefined : { pinned: !!c.ch.seg.chord.form };
      const bends = drill.bendAt !== undefined && notes.length ? checkVoicing(notes, c.ch.seg.chord, drill, range, next).bends : [];
      const k = shapeKeys(notes, c.ch.seg.chord, held, voicingTriad(notes, c.ch.seg.chord, drill, next), voicingForm(notes, c.ch.seg.chord, drill, next), span, pick, bends);
      // the chord the voicing actually sounds (F A B E over G7: G13), under its keys
      const sym = !k.html ? '' : c.ch.passing ? c.ch.seg.chord.sym : voicedSymbol(notes, c.ch.seg.chord);
      return sym ? { html: k.html + `<div class="vsym${sym === c.ch.seg.chord.sym ? '' : ' more'}">${pretty(sym)}</div>`, title: k.title + ` · sounds as ${pretty(sym)}` } : k;
    });
  }

  /**
   * Lines · Invented solo from real bars: where each bar comes from, as a ribbon under the bars (the chorus being
   * played, else the first), with the Stitches switch. The solo is built a moment after the settings stop changing.
   */
  private showStitches(): void {
    this.updateScore();
    const s = this.settings;
    if (s.mode === 'walking') { this.showWalkPhrases(); return; }
    $('stitchBtn').textContent = 'Stitches';
    $('stitchBtn').dataset.tip = STITCH_TIP;
    const on = soloOn(s) && isSoloDrill(s.exercise) && s.soloSource === 'real';
    $('stitchBtn').hidden = !on;
    $('stitchBtn').setAttribute('aria-pressed', String(s.chartStitches));
    const chart = this.session?.cfg.chart ?? this.chart;
    if (this.stitchTimer) { clearTimeout(this.stitchTimer); this.stitchTimer = 0; }
    this.stitchPiece = null;
    if (!on || !chart || (!s.chartStitches && !this.session)) { this.chartView.setStitches(null); return; }
    const o = this.realOpts(chart);
    const st = this.real.built(chart, o);
    if (!st) {
      // the solo before, over the same chart: its ribbon stays, the pieces being made anew scrambling in place
      const prev = this.real.shown();
      if (prev && prev.sig === soloSig(chart, o.choruses) && s.chartStitches && !this.session) {
        this.drawStitches(chart, prev.stitched, new Set((o.fixed ?? []).map(([t]) => t)));
        this.scrambleSince ||= performance.now();
      } else this.chartView.setStitches(null);
      if (this.session) return; // it was built at Start; this is a solo for other settings
      this.stitchTimer = window.setTimeout(() => {
        this.stitchTimer = 0;
        const key = JSON.stringify([o, s.soloReal, chart.bars.length, chart.totalBeats]);
        if (this.stitchFailed === key) return;
        this.real.make(chart, o)
          // the scramble shows a moment at least, so a quick build doesn't flicker
          .then(() => window.setTimeout(() => this.showStitches(), Math.max(0, this.scrambleSince + 700 - performance.now())))
          .catch(() => { this.stitchFailed = key; this.scrambleSince = 0; this.showStitches(); });
      }, 250);
      return;
    }
    this.scrambleSince = 0;
    this.drawStitches(chart, st);
  }

  /**
   * Walking: the line's phrases as a ribbon under the bars (the Phrases switch, `settings.chartStitches`), as the
   * generated solo's stitches are: each chord within a bar a cell in its technique's colour, its words as chips under
   * it, the phrase being played lit; hovered, its notes on a staff (`pieceScore`).
   */
  private showWalkPhrases(): void {
    const s = this.settings, chart = this.session?.cfg.chart ?? this.chart;
    // another line (drill, mix, skip, chart): a phrase being heard was of the one before
    const sig = JSON.stringify([this.walkId(), s.tempo, chart?.totalBeats, chart?.segments.map((g) => g.sym)]);
    if (sig !== this.phraseSig) { this.phraseSig = sig; this.stopHearing(); }
    const btn = $('stitchBtn');
    btn.hidden = false;
    btn.textContent = 'Phrases';
    btn.dataset.tip = 'Phrases: under the bars, each phrase of the bass line in the colour of its technique, with its words. Hover one to see its notes; click it to hear it alone, with the metronome.';
    btn.setAttribute('aria-pressed', String(s.chartStitches));
    if (this.stitchTimer) { clearTimeout(this.stitchTimer); this.stitchTimer = 0; }
    this.stitchPieces = [];
    this.srcShown = -2;
    if (!chart || this.noVocab()) { this.stitchPiece = null; this.chartView.setStitches(null); return; }
    const ps = walkPhrases(chart, getWalkDrill(this.walkId()));
    this.stitchPiece = (beat) => ps.findIndex((p) => beat >= p.start - 1e-9 && beat < p.start + p.beats - 1e-9);
    if (!s.chartStitches) { this.chartView.setStitches(null); return; }
    const now = this.session && this.lastBeat !== null ? this.stitchPiece(mod(this.lastBeat, chart.totalBeats)) : -1;
    const byBar = new Map<number, number[]>();
    ps.forEach((p, k) => byBar.set(p.bar, [...(byBar.get(p.bar) ?? []), k]));
    this.chartView.setStitches((bar) => (byBar.get(bar) ?? []).map((k) => {
      const p = ps[k], main = p.words[0];
      return {
        colour: 0, ink: main ? wordInk(main.word) : '#8a93a3', kind: 'start', rest: false, piece: k, beats: p.beats,
        label: p.words.map((w) => w.label).join(' · '),
        head: `${pretty(p.chord.sym)}: ${p.words.length ? p.words.map((w) => w.label).join(', then ') : 'chord tones'}`,
        body: (p.words.map((w) => pretty(WALK_WORDS[w.word] ?? w.label)).join('\n') || 'Chord tones, the root first.') + (this.session ? '' : '\nClick: hear it alone, with the metronome.'),
        now: now === k, words: p.words.map((w) => w.word),
      };
    }));
  }

  /**
   * The ribbon of stitched solo `st` (and what the chart and Feedback card need to follow it). `keep`: a new solo is
   * being stitched, these cells stay; the others scramble in place.
   */
  private drawStitches(chart: Chart, st: Stitched, keep?: Set<number>): void {
    const s = this.settings;
    // cells: a bar of up to 4 beats is one, a longer one two or three (core/stitch cellsOf)
    const n = chart.bars.length, T = chart.totalBeats, cells = st.cells;
    const choruses = Math.floor(cells[cells.length - 1].start / T) + 1;
    const c = this.session ? this.chorus % choruses : 0;
    const pieceAt: number[] = [];
    st.pieces.forEach((p, k) => { for (let t = p.first; t <= p.last; t++) pieceAt[t] = k; });
    const byBar = new Map<number, number[]>();
    cells.forEach((cell, t) => { const list = byBar.get(cell.bar) ?? []; list.push(t); byBar.set(cell.bar, list); });
    /** The cell sounding at a chart-local beat of the chorus in view. */
    const cellAt = (beat: number) => {
      const g = c * T + beat;
      for (const t of byBar.get(c * n + chart.barAt(beat).bar.index) ?? []) if (g >= cells[t].start - 1e-9 && g < cells[t].start + cells[t].beats - 1e-9) return t;
      return -1;
    };
    this.stitchPiece = (beat) => { const t = cellAt(beat); return t < 0 ? -1 : pieceAt[t]; };
    this.stitchPieces = st.pieces;
    this.srcShown = -2;
    const nowPiece = this.session && this.lastBeat !== null ? this.stitchPiece(mod(this.lastBeat, T)) : this.session ? -1 : this.hearing?.k ?? -1;
    if (this.session) this.showSrc(nowPiece);
    if (!s.chartStitches) { this.chartView.setStitches(null); return; }
    const hear = this.session ? '' : st.pieces.some((p) => p.phrase) ? '\nClick: hear this phrase as it was played.' : '\nClick: hear it as it was played.';
    const sc = this.scaleChoices(chart), scaleName = (i: number) => sc[i].scale.name;
    const cm = this.cellMarks(), own = !!this.ownSolo(); // the chart's own solo: nothing to lock or reroll
    this.chartView.setStitches((bar) => (byBar.get(c * n + bar) ?? []).map((t) => {
      const k = pieceAt[t], p = st.pieces[k], j = st.joins[t];
      return {
        // every cell its own lock and dice (while a new solo stitches: only the locks of the cells locked)
        cell: t, locked: cm.locked.has(t), picked: !own && !keep && cm.picked.has(t), buttons: !own && (!keep || cm.locked.has(t)),
        scramble: !!keep && !keep.has(t),
        colour: p.colour, kind: t === p.first && (p.phrase ?? 1) > 1 && j.kind === 'continues' ? 'breath' : j.kind, rest: p.rest, piece: k, beats: cells[t].beats, label: t === p.first ? pieceLabel(p) : '',
        head: pieceHead(p), body: [pieceWords(p), ...joinWords(j, t, cells, chart, p), fitWords(st.fitted.filter((m) => m.cell === t), chart, scaleName)].filter(Boolean).join('\n')
          + (p.rest || !hear ? '' : st.fitted.some((m) => m.cell >= p.first && m.cell <= p.last) ? hear.replace('.', ', with the notes moved to fit.') : hear),
        now: nowPiece === k, adjusted: st.fitted.some((m) => m.cell === t), words: WORDS.filter((w) => st.bars[t].words.includes(w)),
      };
    }));
  }

  /**
   * Invented solo is followed, not graded: the Feedback card shows the solo on a staff, the line being played on top
   * and the next under it, turning as the band plays; before Start, the solo Start would play, from its first bar.
   */
  private updateScore(): void {
    this.showDice();
    const s = this.settings;
    // Walking: the Feedback card is the bass line on a staff, each note lit as it's graded
    const walk = s.mode === 'walking';
    const etude = etudeOn(s);
    const on = (soloOn(s) && isSoloDrill(s.exercise)) || walk || etude;
    // Lines: the Feedback card becomes the Solo card. Hands together: the solo has a card of its own, over the Chord
    // and Feedback cards, which keep the left hand's words
    const own = on && s.mode === 'together';
    document.body.classList.toggle('follow', on && !own && !walk && !etude);
    document.body.classList.toggle('walk-score', walk || etude);
    document.querySelector('.feedback .card-name')!.textContent = walk ? 'Bass line' : etude ? 'Exercise' : on && !own ? 'Solo' : 'Feedback';
    document.body.classList.toggle('solo-own', own);
    // the solo's staff, its Vocabulary switch and the source line move together
    if (own && $('fbScore').parentElement !== $('soloCard')) $('soloCard').append($('scoreWords'), $('fbScore'), $('fbSrc'));
    if (!own && $('fbScore').parentElement === $('soloCard')) {
      document.querySelector('.feedback .card-name')!.after($('scoreWords'));
      $('timing').before($('fbScore'), $('fbSrc'));
    }
    $('soloCard').hidden = !own;
    $('scoreWords').hidden = !on || etude;
    $('scoreWords').setAttribute('aria-pressed', String(s.scoreWords));
    $('scoreTab').hidden = !walk;
    $('scoreTab').setAttribute('aria-pressed', String(s.scoreTab));
    const el = $('fbScore');
    el.hidden = !on;
    const chart = this.session?.cfg.chart ?? this.chart;
    if (!on || !chart) { this.scoreKey = ''; this.scoreSolo = null; this.scoreTall = null; el.style.minHeight = ''; el.classList.remove('building'); return; }
    if (walk && this.noVocab()) {
      el.textContent = 'Enable at least 1 vocabulary device to generate a bassline.';
      el.classList.remove('building'); el.style.minHeight = '';
      this.scoreKey = ''; this.scoreSolo = null; this.scoreTall = null; this.walkShown = null;
      return;
    }
    const shown = walk ? this.walkToShow(chart) : etude ? this.etudeToShow(chart) : this.soloToShow(chart);
    if (!shown) {
      // a new solo stitching: the one before stays up, dimmed, so nothing jumps
      if (s.soloSource === 'real' && el.querySelector('svg') && this.scoreTall?.sig === soloSig(chart, this.realChoruses())) el.classList.add('building');
      else { el.textContent = s.soloSource === 'real' ? 'Building a solo from real bars…' : ''; el.style.minHeight = ''; this.scoreTall = null; }
      this.scoreKey = '';
      return;
    }
    el.classList.remove('building');
    const tab = walk && s.scoreTab ? this.walkTab(chart) : undefined;
    const n = chart.bars.length, T = chart.totalBeats;
    const perLine = scorePerLine(el.clientWidth); // as many bars to a line as the width holds well
    // the solo: two lines, the one being played and the next. Walking: one line, so the row stays short; it turns
    // a bar early (each page starts on the last bar of the one before), so a bar ahead is always in sight
    const lines = walk || etude ? 1 : 2;
    const step = lines === 1 && perLine > 1 ? perLine - 1 : perLine;
    let g = 0;
    if (this.session && this.lastBeat !== null && this.lastBeat >= 0) g = Math.floor(this.lastBeat / T) * n + chart.barAt(mod(this.lastBeat, T)).bar.index;
    const span = this.stepSpan();
    if (span) g = chart.barAt(span.from).bar.index; // stepping: the score scrubs to the stop's bar
    this.scoreStep = [];
    if (span) for (let k = 0, ns = shown.solo.chorus(0); k < ns.length; k++) if (ns[k].beat >= span.from - 1e-6 && ns[k].beat < span.to - 1e-6) this.scoreStep.push(k);
    const all = shown.choruses * n;
    const from = Math.min(Math.floor(g / step) * step, Math.max(0, all - 1));
    const bars = Math.max(1, Math.min(lines * perLine, all - from));
    const key = this.writtenKey();
    const id = JSON.stringify([shown.id, from, bars, perLine, el.clientWidth, key, s.scoreWords, tab && s.instrument]);
    this.scoreSolo = shown.solo;
    if (id === this.scoreKey) { this.lightScore(); return; } // the same window: the stop stepped on may have moved
    this.scoreKey = id;
    if (etude) {
      const hand = (h: 'lh' | 'rh') => notateSolo({ solo: this.etudeSolo(chart, h), chart, fromBar: from, bars, total: shown.total, key, chords: true });
      const rh = hand('rh'), lh = hand('lh');
      void loadVexFlow().then((vf) => {
        if (this.scoreKey !== id) return;
        el.style.minHeight = '';
        drawScore(vf, el, rh, { perLine, key, lower: lh });
        this.lightScore();
      }).catch((e) => { console.error('score', e); el.textContent = "Couldn't draw the exercise."; });
      return;
    }
    const main = notateSolo({ solo: shown.solo, chart, fromBar: from, bars, total: shown.total, key });
    let notation = main;
    // at the end, the window fills up with what comes round next (the solo again from its top, or the next chorus), so
    // the card keeps its height: those notes are counted past the solo's end, never lit as the ones being played
    const want = lines * perLine;
    if (bars < want && all > want) {
      notation = [...notation, ...notateSolo({ solo: shown.solo, chart, fromBar: all, bars: want - bars, total: shown.solo.firstOf(shown.choruses + 1), key })];
    }
    // the words in each part (the solo's window, and what comes round after it), read apart
    const spansOf = (part: NotationBar[]) => {
      const idxs = part.flatMap((b) => b.pieces.filter((p) => p.idx >= 0).map((p) => p.idx));
      if (!idxs.length) return [];
      // Walking: each bar's technique (its shape, its approach into the next chord), read off the drill's roles
      return walk ? walkWordSpans(chart, getWalkDrill(this.walkId()), Math.min(...idxs), Math.max(...idxs)) : wordSpans(shown.solo, Math.min(...idxs), Math.max(...idxs));
    };
    const words = s.scoreWords ? [...spansOf(main), ...spansOf(notation.slice(main.length))] : undefined;
    const wordName = (w: string) => (walk ? WALK_WORDS[w] : undefined) ?? DEVICES.find((d) => d.id === w)?.name ?? w;
    void loadVexFlow().then((vf) => {
      if (this.scoreKey !== id) return; // something newer is on its way
      try {
        drawScore(vf, el, notation, { perLine, key, words, wordName, clef: walk ? 'bass' : 'treble', tab });
        // another solo over the same layout never shrinks the card (the staves' height varies with the notes)
        const layout = JSON.stringify([perLine, notation.length, el.clientWidth, chart.bars.length, s.scoreWords, tab && s.instrument]);
        if (this.scoreTall?.layout !== layout) { el.style.minHeight = ''; this.scoreTall = { layout, px: 0, sig: '' }; }
        this.scoreTall.sig = soloSig(chart, this.realChoruses());
        this.scoreTall.px = Math.max(this.scoreTall.px, el.offsetHeight);
        el.style.minHeight = `${this.scoreTall.px}px`;
        this.markMoved(el, shown.solo, chart);
        this.lightScore();
      } catch (e) { console.error('score', e); el.textContent = "Couldn't draw the solo."; }
    }).catch(() => { el.textContent = "Couldn't load the notation."; });
  }

  /**
   * A stitched piece's ribbon hovered: its bars as written, on a staff in the card (the solo the score shows, so the
   * same notes Start plays). False for anything else, or a rest.
   */
  private pieceScore(el: HTMLElement, box: HTMLElement, placed: () => void): boolean {
    if (!el.matches('.stitches .st[data-piece], .stwords .sw[data-piece]') || el.classList.contains('rest')) return false;
    const chart = this.session?.cfg.chart ?? this.chart;
    if (!chart) return false;
    if (this.settings.mode === 'walking') return this.phraseScore(chart, Number(el.dataset.piece), box, placed);
    if (!el.matches('.stitches .st')) return false;
    const st = this.real.built(chart, this.realOpts(chart));
    const p = st?.pieces[Number(el.dataset.piece)];
    const shown = this.soloToShow(chart);
    if (!st || !p || p.rest || !shown) return false;
    const first = st.cells[p.first].bar, last = st.cells[p.last].bar;
    const bars = Math.min(8, last - first + 1), perLine = Math.min(4, bars);
    const key = this.writtenKey();
    const notation = notateSolo({ solo: shown.solo, chart, fromBar: first, bars, total: shown.total, key });
    const idxs = notation.flatMap((b) => b.pieces.filter((x) => x.idx >= 0).map((x) => x.idx));
    if (!idxs.length) return false;
    const words = this.settings.scoreWords ? wordSpans(shown.solo, Math.min(...idxs), Math.max(...idxs)) : undefined;
    const wordName = (w: string) => DEVICES.find((d) => d.id === w)?.name ?? w;
    box.classList.add('score');
    const width = Math.min(window.innerWidth - 40, Math.max(240, scoreWidth(notation, perLine, key)));
    box.style.width = `${width}px`;
    void loadVexFlow().then((vf) => {
      if (!box.isConnected) return;
      try { drawScore(vf, box, notation, { perLine, key, words, wordName, width }); this.markMoved(box, shown.solo, chart); this.markCarried(box); } catch (e) { console.error('score', e); box.remove(); }
      placed();
    }).catch(() => box.remove());
    return true;
  }

  /** Walking: a phrase of the line hovered on the ribbon: its bar on a bass staff, its techniques banded, its notes lit. */
  private phraseScore(chart: Chart, k: number, box: HTMLElement, placed: () => void): boolean {
    const d = getWalkDrill(this.walkId()), p = walkPhrases(chart, d)[k];
    if (!p) return false;
    const shown = this.walkToShow(chart), key = this.writtenKey();
    const c = this.session ? this.chorus % shown.choruses : 0, per = walkSlots(chart, d).length;
    const notation = notateSolo({ solo: shown.solo, chart, fromBar: c * chart.bars.length + p.bar, bars: 1, total: shown.total, key });
    const first = c * per + p.first, last = c * per + p.last;
    const words = this.settings.scoreWords ? walkWordSpans(chart, d, first, last + 1).filter((w) => w.first <= last) : undefined;
    box.classList.add('score');
    const width = Math.min(window.innerWidth - 40, Math.max(240, scoreWidth(notation, 1, key)));
    box.style.width = `${width}px`;
    void loadVexFlow().then((vf) => {
      if (!box.isConnected) return;
      try {
        const tab = this.settings.scoreTab ? this.walkTab(chart) : undefined;
        drawScore(vf, box, notation, { perLine: 1, key, words, wordName: (w) => WALK_WORDS[w] ?? w, width, clef: 'bass', tab });
        // the phrase's own notes lit, the rest of the bar (another chord's) dimmed
        for (const g of box.querySelectorAll<SVGElement>('.vf-stavenote, .vf-tabnote')) {
          const m = /\bn(\d+)\b/.exec(g.getAttribute('class') ?? '');
          if (m && (+m[1] < first || +m[1] > last)) g.classList.add('other');
        }
      } catch (e) { console.error('score', e); box.remove(); }
      placed();
    }).catch(() => box.remove());
    return true;
  }

  /** The solo's settings were frozen afresh (the smoke's hook): show the solo they make. */
  refreshSolo(): void { this.showStitches(); }

  /** Notes moved to fit the chord scale (Fit), marked on a drawn score, each with a hover saying what was played. */
  /** A note ringing into the first bar shown from the bar before: greyed, and says so (it isn't this phrase's). */
  private markCarried(el: HTMLElement): void {
    for (const g of el.querySelectorAll<SVGElement>('.vf-stavenote.carried')) {
      g.dataset.tip = 'Held over from the bar before';
      g.dataset.tipBody = 'The line before still sounding, tied into this bar: not a note of this phrase, so it isn\'t heard when the phrase is played alone.';
    }
  }

  private markMoved(el: HTMLElement, solo: Solo, chart: Chart): void {
    const sc = this.scaleChoices(chart, soloGenView(this.settings)), T = chart.totalBeats;
    for (const g of el.querySelectorAll<SVGElement>('.vf-stavenote')) {
      const m = /\bn(\d+)\b/.exec(g.getAttribute('class') ?? '');
      const n = m ? solo.note(+m[1]) : undefined;
      if (n?.moved === undefined) continue;
      g.classList.add('moved');
      g.dataset.tip = 'Moved to fit the scale';
      g.dataset.tipBody = movedWords(n.moved, n.midi, mod(n.beat, T), chart, (i) => sc[i].scale.name);
    }
  }

  /** The dice lights when the settings would make another solo than the one shown: a roll makes it. */
  private showDice(): void {
    const due = soloGenDue(this.settings), b = $('soloNew');
    const sh = this.settings.soloSource === 'real' ? this.soloShown() : null;
    const cm = this.cellMarks(sh), picked = cm.picked.size, locked = cm.locked.size;
    const pieces = (x: number) => (x === 1 ? '1 bar' : `${x} bars`); // cells: a bar, or part of a long one
    b.classList.toggle('some', picked > 0);
    b.dataset.count = picked ? String(picked) : '';
    b.dataset.tip = (picked ? `Reroll the ${pieces(picked)} picked; the rest stays as it is` : due ? 'Settings changed: roll for a solo made with them' : 'Make another solo')
      + (locked && !picked ? ` (${pieces(locked)} locked stay${locked === 1 ? 's' : ''})` : '');
    $('soloPickClear').hidden = !picked;
    $('soloPickGo').hidden = !picked;
    $('soloPickN').textContent = `Reroll ${pieces(picked)}`;
    b.classList.toggle('due', due);
    b.hidden = picked > 0; // pieces picked: the Reroll button under it stands in for it
  }

  /** The key the header names ("in B♭"), for the key signature (undefined: all keys, or none to name). */
  private writtenKey(): string | undefined {
    if (etudeOn(this.settings)) return this.settings.etudeKey;
    const m = /^in (.+)$/.exec(songInfo(this.settings, this.saved).key);
    const k = m?.[1].replace('♭', 'b').replace('♯', '#');
    return k && parseKey(k) ? k : undefined;
  }

  /** One hand of the exercise as the staff takes it. */
  private etudeSolo(chart: Chart, hand: 'lh' | 'rh'): Solo { return soloFromChoruses([etudeNotes(this.etudeHits(), hand)], chart.totalBeats); }

  /** Exercises: the right hand (the left is drawn under it), for as many times round as will be played. */
  private etudeToShow(chart: Chart): { solo: Solo; total: number; choruses: number; id: string } {
    const c = chorusCount(this.settings), k = Number.isFinite(c) ? c : 999, solo = this.etudeSolo(chart, 'rh');
    return { solo, total: solo.firstOf(k), choruses: k, id: JSON.stringify([this.etude(), this.settings.etudeKey, chart.segments.map((g) => g.sym)]) };
  }

  /** The solo the score shows: the one playing, else the one Start would play (null: a real-bars solo not built yet). */
  private soloToShow(chart: Chart): { solo: Solo; total: number; choruses: number; id: string } | null {
    const g = this.session?.grading, s = this.settings;
    if (this.session && g?.mode === 'solo') {
      const c = this.session.cfg.choruses, k = Number.isFinite(c) ? c : 8;
      return { solo: g.solo, total: g.solo.firstOf(k), choruses: k, id: 'session' + this.sessionStartedAt };
    }
    if (s.soloSource === 'real') {
      const made = this.real.cached(chart, this.realOpts(chart));
      if (!made) return null;
      const solo = soloFromChoruses(made, chart.totalBeats);
      return { solo, total: solo.firstOf(made.length), choruses: made.length, id: 'real' + this.real.builtCount };
    }
    const v = soloGenView(s);
    const opts = { chart, scales: this.scaleChoices(chart, v), mix: v.soloMix, seed: v.soloSeed, fresh: v.soloEach === 'new', ...this.soloRangeOf(v), style: getSoloStyle(v.soloStyle) };
    const id = JSON.stringify(['inv', v.soloMix, v.soloSeed, v.soloEach, v.split, v.soloStyle, chart.segments.map((x) => [x.sym, x.startBeat]), opts.scales.map((c) => c.scale.id)]);
    const solo = createSolo(opts);
    return { solo, total: solo.firstOf(1), choruses: 1, id };
  }

  /** Walking: the drill's line written out (as Auto-play plays it), an octave up as bass is written; kept till it changes. */
  private walkShown: { solo: Solo; total: number; choruses: number; id: string } | null = null;
  /** Walking: the drill as played (Mixed patterns: with your mix and the dice in its id). */
  /** Walking · Mixed patterns with every technique cleared: no line to make till one is picked. */
  private noVocab(): boolean {
    const s = this.settings;
    return s.mode === 'walking' && s.exercise === 'walk-mix' && !!s.walkMix && !s.walkMix.length;
  }
  private walkId(): string {
    const s = this.settings;
    return s.exercise === 'walk-mix' ? mixId(s.walkMix, s.walkSeed, s.walkMixSkip) : isSkipDrill(s.exercise) ? skipId(s.exercise, s.walkSkip) : s.exercise;
  }
  private walkToShow(chart: Chart): { solo: Solo; total: number; choruses: number; id: string } {
    const s = this.settings;
    const c = this.session?.cfg.choruses ?? chorusCount(s), k = Number.isFinite(c) ? c : 8;
    const shift = getInstrument(s.instrument).writtenUp;
    const id = JSON.stringify(['walk', this.walkId(), k, shift, chart.bars.map((b) => [b.beats, b.segments.map((x) => [x.sym, x.startBeat])])]);
    if (this.walkShown?.id !== id) {
      if (!this.session) { this.scoreHits.clear(); this.scoreMarks.clear(); } // marks of another line
      const solo = walkSolo(chart, this.walkId(), k, shift);
      this.walkShown = { solo, total: solo.firstOf(k), choruses: k, id };
    }
    return this.walkShown;
  }

  /**
   * Walking on a neck, as the line goes (or the stop stepped on): the chord's scale by degree (Scale: in a box where
   * the line is played over that chord, or over the neck), and the line's next note, a dotted outline where the tab has it.
   */
  /** Stop & go: the waited beat the Next note was last drawn for. */
  private aheadWait: number | null = null;
  private showWalkNeck(): void {
    const s = this.settings, fb = this.fretboard;
    const chart = this.session?.cfg.chart ?? this.chart;
    const on = s.mode === 'walking' && this.keyboard === fb && !!chart;
    // the note being played: in a session, the one under the beat; stepping, the stop's first; else none
    const k = !on ? -2 : this.session ? this.scoreNow : this.step !== null && this.scoreStep.length ? this.scoreStep[0] : -2;
    if (k === -2 || !chart) { fb.showScale(null); fb.showAhead(null); return; }
    const shown = this.walkToShow(chart), solo = shown.solo, T = chart.totalBeats;
    this.walkTab(chart);
    const spots = this.walkTabbed?.spots ?? [];
    // the chord: the note's (before the first note, the first one's)
    const cur = Math.max(0, k);
    if (cur >= shown.total) { fb.showScale(null); fb.showAhead(null); return; }
    const beat = solo.note(cur).beat;
    const seg = chart.segAt(mod(beat, T));
    if (s.walkScale === 'off') fb.showScale(null);
    else {
      const sc = this.scaleChoices(chart)[seg.index];
      if (sc) {
        let box: Box | null = null;
        // the phrase: this chord within this bar (as the Phrases ribbon cuts it), its notes and where the tab plays them
        const bar = chart.barAt(mod(beat, T)).bar, base = beat - mod(beat, T);
        const from = base + Math.max(seg.startBeat, bar.startBeat), to = base + Math.min(seg.startBeat + seg.beats, bar.startBeat + bar.beats);
        const pcs = new Set<number>(), places = new Set<string>();
        for (let j = Math.max(0, cur - 12); j < Math.min(shown.total, cur + 12); j++) {
          const n = solo.note(j), sp = spots[j];
          if (n.beat < from - 1e-6 || n.beat >= to - 1e-6) continue;
          pcs.add(mod(n.midi, 12));
          if (sp) places.add(sp.string + ':' + sp.fret);
        }
        if (s.walkScale === 'box') {
          box = this.walkBox(cur);
        }
        const show: ScaleShow = { tonic: seg.chord.root.pc, semis: sc.scale.rels, labels: scaleLabels(sc.scale), box };
        if (s.walkNotes === 'phrase') {
          // only the phrase's notes; those off the scale (approaches) by their degree over the chord
          const inScale = new Set(sc.scale.rels.map((r) => mod(seg.chord.root.pc + r, 12)));
          show.only = pcs;
          show.at = places; // where the tab plays them, nowhere else
          show.loose = true; // all of them, the ones the hand isn't over yet too
          show.outside = new Map([...pcs].filter((pc) => !inScale.has(pc)).map((pc) => [pc, OUTSIDE_DEGREES[mod(pc - seg.chord.root.pc, 12)]]));
        }
        fb.showScale(show);
      }
    }
    // the next note: after the one being played (stepping: the stop's first note, the one to play); Stop & go: the
    // one the band waits for (or will), not yet played right
    const wb = this.aheadWait = this.session?.lineWaitBeat() ?? null;
    let next = this.session ? k + 1 : cur;
    if (wb !== null) for (let j = Math.max(0, cur - 2); j < Math.min(shown.total, cur + 8); j++) if (Math.abs(solo.note(j).beat - wb) < 1e-6) { next = j; break; }
    // in a session, where it will be played: the tab's place while you follow the tab, else by your hand (FretboardView.aheadOf)
    // (counting in, the line's first note, where the tab has it, whatever's heard)
    const sp = !s.walkAhead || next >= shown.total ? null : this.session && k >= 0 ? fb.aheadOf(next) : spots[next];
    fb.showAhead(sp ? { string: sp.string, fret: sp.fret } : null);
  }

  /**
   * Walking, Scale in a box: the box is the hand: where the tab has it at note `j`, its four frets (and the fret a
   * stretch reaches); an open string leaves it where it is.
   */
  private walkBox(j: number): Box {
    const inst = getInstrument(this.settings.instrument);
    const lo = Math.max(1, this.walkTabbed?.pos[j] ?? 1), at = this.walkTabbed?.spots[j]?.fret ?? 0;
    return { lo, hi: Math.min(inst.frets, Math.max(lo + HAND_FRETS - 1, at)), deg: 0 };
  }

  /**
   * Walking, Scale in a box, playing: in the last moment before the next note, if the hand shifts for it, the box
   * stretches toward where it's going (then slides there on the note).
   */
  private reachWalkBox(): void {
    const s = this.session, solo = this.walkShown?.solo;
    if (!s || !solo || s.paused || this.settings.walkScale !== 'box' || this.keyboard !== this.fretboard || this.scoreNow < 0) return;
    const next = this.scoreNow + 1;
    if (next >= (this.walkShown?.total ?? 0) || !this.walkTabbed) return;
    const at = s.tempoMap.beatToTime(solo.note(next).beat), ms = (at - this.audio.heardNow()) * 1000;
    // the lead: a share of the gap between the notes, so at any tempo it's the end of the note, not all of it
    const lead = Math.min(WALK_REACH_MS, 0.4 * (at - s.tempoMap.beatToTime(solo.note(this.scoreNow).beat)) * 1000);
    if (ms > 0 && ms <= lead) this.fretboard.reachBox(this.walkBox(next), ms);
  }

  /** Walking on a neck: the line to be played, fingered as the tab has it, sounding (null on other tabs or a piano). */
  private walkPlan(chart: Chart): (Spot | null)[] | null {
    if (this.settings.mode !== 'walking' || this.keyboard !== this.fretboard) return null;
    this.walkTab(chart);
    return this.walkTabbed?.spots ?? null;
  }

  /** Walking as tab: where each note of the line shown is played on the neck (`tabLine`, over the whole line at once). */
  private walkTab(chart: Chart): NonNullable<ScoreLayout['tab']> {
    const shown = this.walkToShow(chart), inst = getInstrument(this.settings.instrument);
    if (this.walkTabbed?.id !== shown.id || this.walkTabbed.inst !== inst.id) {
      const midis = Array.from({ length: shown.total }, (_, k) => shown.solo.note(k).midi - inst.writtenUp);
      // the notes that start a chord (or a bar of one held on): where the hand moves, if it must
      const T = chart.totalBeats, at = (b: number) => Math.abs(b) < 1e-6;
      const changes = Array.from({ length: shown.total }, (_, k) => {
        const b = mod(shown.solo.note(k).beat, T);
        return at(b - chart.segAt(b).startBeat) || at(b - chart.barAt(b).bar.startBeat);
      });
      const hand = tabHand(inst, midis, changes), spots = hand.map((x) => x?.sp ?? null);
      // the hand's place at each note (before it's placed, an open string first: where it goes next)
      const pos = hand.map((x) => x?.pos ?? 0);
      for (let k = pos.length - 2; k >= 0; k--) if (!pos[k]) pos[k] = pos[k + 1];
      this.walkTabbed = { id: shown.id, inst: inst.id, spots, pos, tab: { strings: inst.strings, at: (k) => spots[k] } };
    }
    return this.walkTabbed.tab;
  }
  private walkTabbed: { id: string; inst: string; spots: (Spot | null)[]; pos: number[]; tab: NonNullable<ScoreLayout['tab']> } | null = null;

  /** Light the note being played and those played right on the staff (Walking: and those played wrong, or missed). */
  private lightScore(): void {
    const el = $('fbScore');
    for (const x of el.querySelectorAll('.now')) x.classList.remove('now');
    // Walking keeps how each note went after the end, to look back over (till the next Start, or another line)
    const marks = !!this.session || this.settings.mode === 'walking' || etudeOn(this.settings);
    if (marks) for (const [k, how] of this.scoreMarks) for (const x of el.querySelectorAll(`.n${k}`)) x.classList.add(how);
    if (marks) for (const k of this.scoreHits) for (const x of el.querySelectorAll(`.n${k}`)) x.classList.add('hit');
    if (this.session && this.scoreNow >= 0) for (const x of el.querySelectorAll(`.n${this.scoreNow}`)) x.classList.add('now');
    if (!this.session) for (const k of this.scoreStep) for (const x of el.querySelectorAll(`.n${k}`)) x.classList.add('now'); // the stop stepped on
  }

  /** The Feedback card's line naming the stitched piece being played (-1: none). */
  private showSrc(k: number): void {
    if (k === this.srcShown) return;
    this.srcShown = k;
    const p = k >= 0 ? this.stitchPieces[k] : undefined, el = $('fbSrc');
    el.hidden = !p;
    if (p) el.innerHTML = `<i class="st sc${p.colour % 8}${p.rest ? ' rest' : ''}"></i><span>${pieceHead(p).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`;
  }

  /**
   * Hear piece k of the stitched solo as its player played it: the whole source bars, their own timing and
   * dynamics, at the tempo set (the header's), in the player's key. Again on the same piece: stop. Stops a session first.
   */
  private hearPiece(k: number): void {
    const was = this.hearing?.k;
    this.stopHearing();
    this.stopMetronome();
    if (was === k) return;
    const heard = this.real.asPlayed(k);
    if (!heard || !heard.notes.length) return;
    if (this.session) this.stop(false);
    const ctx = this.audio.ensure(), out = this.audio.createSessionOutput();
    const bpm = this.settings.tempo, spb = 60 / bpm, t0 = ctx.currentTime + 0.08; // at your tempo, not the record's
    for (const n of heard.notes) this.audio.lead(this.settings.leadVoice, t0 + n.at * spb, n.pitch, Math.max(0.06, n.dur * spb), n.vel / 127, out.lead); // in the melody's sound
    // the metronome, heard: a click on every beat of the piece's bars, each bar's first accented, however early the notes end
    for (let b = 0; b < heard.beats; b++) this.audio.click(t0 + b * spb, heard.bars.includes(b), out.click);
    // it stops after the last beat has gone by, or the last note has rung, whichever is later
    const end = Math.max(heard.beats, heard.notes.reduce((a, n) => Math.max(a, n.at + n.dur), 0)) * spb;
    const timer = window.setTimeout(() => this.stopHearing(), (end + 0.4) * 1000);
    this.hearing = { k, stop: () => { clearTimeout(timer); out.kill(); this.chartView.setMetronome(null); } };
    this.showHearing();
    // a metronome over the piece, at that tempo, its swings on the beats as they're heard
    const lag = (t0 - ctx.currentTime + ((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0)) * 1000;
    this.chartView.setMetronome({ piece: k, bpm, t0: performance.now() + lag });
  }

  /**
   * Walking: a phrase of the line clicked on the ribbon: its notes alone on the bass, as Auto-play plays them, at the
   * tempo set, a click on each of its beats (the bar's first accented) and the little metronome over it; again stops it.
   */
  private hearPhrase(k: number): void {
    const was = this.hearing?.k;
    this.stopHearing();
    this.stopMetronome();
    if (was === k || this.session) return;
    const chart = this.chart;
    if (!chart) return;
    const id = this.walkId(), p = walkPhrases(chart, getWalkDrill(id))[k];
    if (!p) return;
    const notes = createAutoWalk({ chart, drillId: id, choruses: 1 }).between(p.start, p.start + p.beats);
    if (!notes.length) return;
    const ctx = this.audio.ensure(), out = this.audio.createSessionOutput();
    const bpm = this.settings.tempo, spb = 60 / bpm, t0 = ctx.currentTime + 0.08;
    for (const n of notes) this.audio.bass(t0 + (n.beat - p.start) * spb, n.midi, n.dur * spb, out.bass);
    const barStart = chart.bars[p.bar].startBeat;
    for (let b = 0; b < Math.ceil(p.beats - 1e-9); b++) this.audio.click(t0 + b * spb, p.start + b === barStart, out.click);
    const timer = window.setTimeout(() => this.stopHearing(), (p.beats * spb + 0.5) * 1000);
    this.hearing = { k, stop: () => { clearTimeout(timer); out.kill(); this.chartView.setMetronome(null); } };
    this.showHearing();
    const lag = (t0 - ctx.currentTime + ((ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0)) * 1000;
    this.chartView.setMetronome({ piece: k, bpm, t0: performance.now() + lag });
  }

  private stopHearing(): void {
    if (!this.hearing) return;
    const h = this.hearing;
    this.hearing = null;
    h.stop();
    this.showHearing();
  }

  /** The piece being heard lights on the ribbon, and its button in Sources is down. */
  private showHearing(): void {
    const k = this.hearing?.k ?? -1;
    if (!this.session) this.chartView.nowStitch(k);
    for (const b of document.querySelectorAll<HTMLElement>('#realSrcRows button[data-hear]')) b.setAttribute('aria-pressed', String(Number(b.dataset.hear) === k));
  }

  /** The voicing drill being graded (Comping's, or Together's left hand), as the player picked it: no Root OK id. */
  private gradedId(): string | null {
    const s = this.settings;
    const id = s.mode === 'comping' ? s.exercise : s.mode === 'together' ? s.togetherLh : '';
    return isVoicingDrill(id) ? id : null;
  }

  /** What's graded, read off the drill as graded, the player's settings and this chart. */
  private gradedInput(id: string): GradedInput {
    const s = this.settings, comping = s.mode === 'comping';
    const drill = getVoicingDrill(this.vid(id));
    const range = this.session?.cfg.voicingRange ?? this.compRange();
    const chart = this.session?.cfg.chart ?? this.chart;
    const chords = chart?.segments.map((g) => g.chord) ?? [];
    // A/B picks: each written chord once (13 → alt's two halves are one pick), only where this drill has the picked form
    const forms = chart && this.written ? new Set(writtenIndexes(chart, this.written, this.loopOffset().seg).filter((i, j) =>
      i !== null && formAvailable(chart.segments[j].chord, drill.strict ?? drill, range, chart.segments[j + 1]?.chord))).size : 0;
    const matters = comping && tensionMatters(getVoicingDrill(id));
    const split = comping && this.written && s.tension && matters
      ? tensionReport(this.written, { ...this.subOpts(), alt: s.tensionAlt, override: s.tensionOver, at: s.tensionAt, which: s.tensionWhich, loop: chorusCount(s) > 1 }).filter((n) => n.why === 'split').length : 0;
    return {
      drill, rules: drillRules(drill.strict ?? drill, range), mine: specIdOf(id) !== null, bendable: bendableRules(id), modes: ruleModesFor(s, id), forms,
      tension: comping ? { on: s.tension, matters, split } : null,
      approach: comping ? { id: s.approach, added: chart?.segments.filter((g) => g.added === 'approach').length ?? 0 } : null,
      subs: comping ? { on: hasSubs(this.subOpts()) || this.darkOn(), swapped: chart?.segments.filter((g) => g.added === 'sub' || g.added === 'dark').length ?? 0 } : null,
      dial: this.dialOn() && (s.thinkDial !== 'mine' || chart?.segments.some((g) => g.added === 'dial')) ? { name: DIALS.find((d) => d.id === s.thinkDial)!.name, changed: chart?.segments.filter((g) => g.added === 'dial').length ?? 0 } : null,
      exceptions: chartExceptions(chords, drill.strict ?? drill, range).length,
      locked: !!this.session,
      strictness: strictnessFor(s, id),
    };
  }

  /** The strip above the chart, and the dialog when it's open. */
  private showGraded(): void {
    const id = this.gradedId();
    const strip = $('gradedStrip');
    strip.hidden = !id;
    if (!id) { if ($<HTMLDialogElement>('gradedDlg').open) $<HTMLDialogElement>('gradedDlg').close(); return; }
    const name = getVoicingDrill(id).name;
    const input = this.gradedInput(id);
    const rules = gradedRules(input);
    const html = gradedStripHtml(name, rules, input.strictness, input.locked);
    if (strip.innerHTML !== html) { strip.innerHTML = html; this.fitGradedStrip(); }
    if ($<HTMLDialogElement>('gradedDlg').open) {
      const body = gradedBody(name, rules, !!this.session, input.strictness);
      if ($('gradedBody').innerHTML !== body) $('gradedBody').innerHTML = body;
    }
  }

  /** The strip on one line: once the drill's name is as short as it goes, the rules that still don't fit, from the end, fold into a "+N" chip whose hover names them. */
  private fitGradedStrip(): void {
    const strip = $('gradedStrip'), box = strip.querySelector<HTMLElement>('.gs-rules');
    const extra = box?.querySelector<HTMLElement>('.gs-extra');
    if (!box || !extra || strip.offsetParent === null) return;
    const items = [...box.querySelectorAll<HTMLElement>('.gs-item[data-rule]')];
    items.forEach((it) => { it.hidden = false; });
    extra.hidden = true;
    // the name gives way first (CSS shrinks it to an ellipsis); only what still overflows folds
    const over = () => strip.scrollWidth > strip.clientWidth;
    if (!over()) return;
    extra.hidden = false;
    const folded: HTMLElement[] = [];
    for (let i = items.length - 1; i >= 0 && over(); i--) {
      items[i].hidden = true;
      folded.unshift(items[i]);
      extra.textContent = '+' + folded.length;
    }
    extra.dataset.tip = 'Also: ' + folded.map((it) => it.dataset.said).join(' · ') + '. Click for all the rules.';
  }

  /** The drill's strictness (kept per drill): everything that grades or suggests follows, through `vid`. */
  private setStrictness(level: Strictness): void {
    const id = this.gradedId();
    if (!id || this.session) return;
    setStrictness(this.settings, id, level);
    saveSettings(this.settings);
    this.onSettingChanged('strictness');
  }

  private openGraded(): void {
    const dlg = $<HTMLDialogElement>('gradedDlg');
    if (!dlg.open) dlg.showModal();
    this.showGraded();
  }

  /**
   * The progression, at the top of the page, takes the room the cards under it leave (the Chord card, the bass line, the
   * keyboard or neck; not the Stats and Log, read after a run) down to the bottom of the screen (above the phone's tab
   * bar, fixed along the bottom): `--chart-fill`, which its max-height takes when that's more than the usual.
   */
  private fitChart(): void {
    const el = $('chart');
    const top = el.getBoundingClientRect().top + scrollY;
    // the header's height (one row, or two on a narrower screen): the page's layout reaches from under it to the screen's foot
    const hh = Math.round(document.querySelector('header')!.getBoundingClientRect().height) + 'px';
    if (document.documentElement.style.getPropertyValue('--hdr-h') !== hh) document.documentElement.style.setProperty('--hdr-h', hh);
    const tabs = document.querySelector<HTMLElement>('header .tabs');
    const bar = tabs && getComputedStyle(tabs).position === 'fixed' ? tabs.getBoundingClientRect().height : 0;
    // the cards drawn under it, in whatever order the player put them (a phone's Chord and bass line each a block)
    const main = el.parentElement!, ct = el.getBoundingClientRect();
    let lowest = ct.bottom;
    for (const n of [...main.children, ...main.querySelector(':scope > .now')!.children] as HTMLElement[]) {
      if (n === el || n.classList.contains('bottom') || n.classList.contains('now') || n.offsetParent === null) continue;
      const pos = getComputedStyle(n).position;
      if (pos === 'absolute' || pos === 'fixed') continue;
      const r = n.getBoundingClientRect();
      if (r.height && r.top >= ct.bottom - 1) lowest = Math.max(lowest, r.bottom);
    }
    const under = lowest - ct.bottom;
    const room = Math.max(0, Math.floor(innerHeight - top - bar - 16 - under));
    if (el.style.getPropertyValue('--chart-fill') !== room + 'px') el.style.setProperty('--chart-fill', room + 'px');
  }

  /** The mixer's Melody buttons lit for the sound picked (set by initLeadVoice). */
  private showLeadVoice = (): void => {};

  /** The mixer's Melody sound: the piano or a horn, for Auto-play's line and the solos; a pick plays a short lick in it. */
  private initLeadVoice(): void {
    const box = $('leadVoice');
    box.innerHTML = LEAD_VOICES.map((v) => `<button type="button" data-voice="${v.id}" data-tip="${v.tip}">${v.name}</button>`).join('');
    const show = this.showLeadVoice = () => { for (const b of box.querySelectorAll<HTMLElement>('[data-voice]')) b.setAttribute('aria-pressed', String(b.dataset.voice === this.settings.leadVoice)); };
    box.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-voice]');
      if (!b) return;
      this.settings.leadVoice = b.dataset.voice as LeadVoice;
      saveSettings(this.settings);
      show();
      void this.hearVoice();
    });
    show();
  }
  /** A lick in the melody's sound: up a Dm7 arpeggio, down through a G7's guide tones, home; once its recordings are loaded. */
  private async hearVoice(): Promise<void> {
    const voice = this.settings.leadVoice;
    this.audio.ensure();
    await this.audio.preloadLead(voice);
    if (voice !== this.settings.leadVoice) return; // another sound picked meanwhile
    const ctx = this.audio.ensure(), out = this.audio.createSessionOutput(), t0 = ctx.currentTime + 0.05, e8 = 0.17;
    const lick: [number, number][] = [[62, 1], [65, 1], [69, 1], [72, 1], [71, 1], [67, 1], [65, 1], [64, 3]];
    let at = 0;
    for (const [m, len] of lick) { this.audio.lead(this.settings.leadVoice, t0 + at * e8, m, len * e8 * 0.95, at === 0 ? 0.85 : 0.7, out.lead); at += len; }
    setTimeout(() => out.kill(), (at * e8 + 0.6) * 1000);
  }

  /**
   * Each main card folds to its name: its whole top row is a button with a chevron (its own buttons over it), a tap on a
   * folded card opens it; the progression folds to its button row (a tap on the row, not its buttons). Kept in
   * `settings.foldedCards`, on every screen.
   */
  private initFoldsShow?: () => void;
  private initFolds(): void {
    const main = document.querySelector('main')!;
    const card = (sel: string) => main.querySelector<HTMLElement>(sel);
    const cards: [string, string][] = [['path', '#pathCard'], ['solo', '#soloCard'], ['chord', ':scope > .now > .chordbox'], ['feedback', ':scope > .now > .feedback'],
      ['monChord', '#monitorPane'], ['monStaff', '#monStaffCard'], ['inst', ':scope > .piano-card'], ['finder', '#sfCard'], ['scales', '#csCard'], ['history', ':scope > .hist-card'],
      ['stats', ':scope > .bottom > .card:nth-child(1)'], ['log', ':scope > .bottom > .card:nth-child(2)']];
    const folds: [string, HTMLElement | null, HTMLElement | null][] = [
      ['prog', card(':scope > .pane-name'), card(':scope > .pane-name > .pn-title')],
      ...cards.map(([k, sel]): [string, HTMLElement | null, HTMLElement | null] => { const c = card(sel); return [k, c, c?.querySelector<HTMLElement>(':scope > .card-name') ?? null]; }),
    ];
    const show = () => {
      for (const [key, box, name] of folds) {
        if (!box || !name) continue;
        const folded = this.settings.foldedCards.includes(key);
        box.dataset.fold = key;
        box.classList.toggle('folded', folded);
        name.setAttribute('role', 'button'); name.tabIndex = 0; name.setAttribute('aria-expanded', String(!folded));
        name.title = folded ? 'Show this card' : 'Fold this card to its name';
      }
    };
    const toggle = (key: string) => {
      const f = this.settings.foldedCards;
      this.settings.foldedCards = f.includes(key) ? f.filter((k) => k !== key) : [...f, key];
      saveSettings(this.settings);
      show();
      dispatchEvent(new Event('resize')); // what was folded measures itself again (the keyboard, the neck, the staff)
      this.fitChart();
    };
    for (const [key, box, name] of folds) {
      if (!box || !name) continue;
      if (key === 'prog') { // its whole row, not its buttons
        box.addEventListener('click', (e) => {
          const t = e.target as HTMLElement;
          if (t !== name && t.closest('button, input, select, label, a, textarea')) return;
          toggle(key);
        });
      } else name.addEventListener('click', (e) => { e.stopPropagation(); toggle(key); }); // the card's top row
      name.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault(); e.stopPropagation(); // Space folds the card, doesn't start the band
        toggle(key);
      });
      if (key !== 'prog') box.addEventListener('click', () => { if (box.classList.contains('folded')) toggle(key); });
    }
    show();
    this.initFoldsShow = show;
  }

  /**
   * The main cards' order, the player's: each has a grip (the progression's on its bar) dragged up or down, or moved by
   * the arrow keys; kept in `settings.cardOrder`. Laid out by CSS `order` on main's children: a phone's Chord card and
   * bass line (Feedback) are blocks of their own (`.now` is `display: contents` there); a wider screen keeps them side by
   * side, the pair moving as one. Stats and Log stay last; Settings › Card order resets it.
   */
  private initCardOrder(): void {
    const DEFAULT = ['prog', 'path', 'solo', 'chord', 'feedback', 'monChord', 'inst', 'finder', 'scales', 'history'];
    const narrow = matchMedia('(max-width: 560px)'), main = document.querySelector('main')!, now = main.querySelector<HTMLElement>(':scope > .now')!;
    const q = (sel: string) => main.querySelector<HTMLElement>(sel)!;
    // what each key lays out (order), and the card its grip sits on
    const parts: Record<string, HTMLElement[]> = {
      prog: [q(':scope > .pane-name'), $('gradedStrip'), $('chart'), $('chartTip'), $('scalePick')],
      path: [$('pathCard')], solo: [$('soloCard')], chord: [q(':scope > .now > .chordbox')], feedback: [q(':scope > .now > .feedback')],
      monChord: [$('monTop')], inst: [q(':scope > .piano-card')], finder: [$('sfCard')], scales: [$('csCard')], history: [q(':scope > .hist-card')],
    };
    const gripOn: Record<string, HTMLElement> = { ...Object.fromEntries(Object.entries(parts).map(([k, els]) => [k, els[0]])), monChord: $('monitorPane') };
    const label: Record<string, string> = { prog: 'Progression', path: 'Path', solo: 'Solo', chord: 'Chord', feedback: 'bass line or Feedback', monChord: 'Chord', inst: 'keyboard or neck', finder: 'Scale Finder', scales: 'Scales', history: 'History' };
    const order = (): string[] => {
      const o = this.settings.cardOrder.filter((k) => DEFAULT.includes(k));
      for (const k of DEFAULT) if (!o.includes(k)) o.splice(Math.min(DEFAULT.indexOf(k), o.length), 0, k);
      return o;
    };
    const lay = () => {
      const o = order(), at = (k: string) => String(o.indexOf(k));
      for (const [k, els] of Object.entries(parts)) for (const el of els) el.style.order = at(k);
      // a wide screen: the Chord card and the bass line one row, placed by the first of them; a phone: each its own
      now.style.order = String(Math.min(o.indexOf('chord'), o.indexOf('feedback')));
      for (const k of ['chord', 'feedback']) parts[k][0].style.order = narrow.matches ? at(k) : '';
      q(':scope > .bottom').style.order = '99';
      this.fitChart();
    };
    // what moves together: a wide screen moves the Chord card and the bass line as one
    const unitOf = (k: string) => (!narrow.matches && (k === 'chord' || k === 'feedback') ? ['chord', 'feedback'] : [k]);
    const flow = (els: HTMLElement[]) => els.filter((el) => { const p = getComputedStyle(el).position; return p !== 'fixed' && p !== 'absolute'; });
    const shown = (els: HTMLElement[]) => els.some((el) => el.offsetParent !== null && el.getBoundingClientRect().height > 0);
    // where a block sits in the layout, less any slide it's in the middle of
    const shift = (el: HTMLElement) => { const m = getComputedStyle(el).transform; return m && m !== 'none' ? new DOMMatrixReadOnly(m).m42 : 0; };
    const placed = (el: HTMLElement) => { const r = el.getBoundingClientRect(), d = shift(el); return { top: r.top - d, bottom: r.bottom - d, h: r.height }; };
    const unitEls = (keys: string[]) => (keys.length > 1 ? [now] : flow(parts[keys[0]]));
    const units = () => {
      const seen = new Set<string>(), out: { keys: string[]; top: number; mid: number }[] = [];
      for (const k of order()) {
        if (seen.has(k)) continue;
        const keys = unitOf(k); keys.forEach((x) => seen.add(x));
        const els = unitEls(keys);
        if (!shown(els)) continue;
        const rs = els.map(placed).filter((r) => r.h > 0);
        const top = Math.min(...rs.map((r) => r.top)), bottom = Math.max(...rs.map((r) => r.bottom));
        out.push({ keys, top, mid: (top + bottom) / 2 });
      }
      return out.sort((a, b) => a.top - b.top);
    };
    // the blocks that move on the page: a phone's Chord card and bass line each, a wider screen's row of them as one
    const blocks = () => {
      const out: HTMLElement[] = narrow.matches ? [] : [now];
      for (const [k, els] of Object.entries(parts)) if (narrow.matches || (k !== 'chord' && k !== 'feedback')) out.push(...flow(els));
      return out.filter((el) => el.offsetParent !== null || el === now);
    };
    // a change of order slides the cards from where they were to where they go (FLIP), bar the one being dragged
    const settle = new WeakMap<HTMLElement, number>();
    const slide = (el: HTMLElement, from: number) => {
      el.style.transition = 'none';
      el.style.transform = '';
      const d = from - el.getBoundingClientRect().top;
      if (Math.abs(d) < 1) return;
      el.style.transform = `translateY(${d}px)`;
      void el.offsetHeight; // the start, laid out before the slide
      el.style.transition = 'transform .18s cubic-bezier(.2, .7, .3, 1)';
      el.style.transform = '';
      const n = (settle.get(el) ?? 0) + 1;
      settle.set(el, n);
      setTimeout(() => { if (settle.get(el) === n) el.style.transition = ''; }, 220);
    };
    const flip = (change: () => void, still: HTMLElement[] = []) => {
      const bs = blocks().filter((el) => !still.includes(el));
      const was = new Map(bs.map((el) => [el, el.getBoundingClientRect().top]));
      change();
      for (const el of bs) slide(el, was.get(el)!);
    };
    const move = (keys: string[], target: string[], after: boolean, still: HTMLElement[] = []) => flip(() => {
      const o = order().filter((k) => !keys.includes(k));
      const i = after ? Math.max(...target.map((k) => o.indexOf(k))) + 1 : Math.min(...target.map((k) => o.indexOf(k)));
      o.splice(i, 0, ...keys);
      this.settings.cardOrder = o;
      lay();
    }, still);
    const step = (key: string, dir: -1 | 1): boolean => {
      const keys = unitOf(key), us = units(), i = us.findIndex((u) => u.keys.includes(key)), other = us[i + dir];
      if (i < 0 || !other) return false;
      move(keys, other.keys, dir > 0);
      return true;
    };
    for (const key of DEFAULT) {
      const host = gripOn[key];
      const grip = document.createElement('button');
      grip.type = 'button';
      grip.className = 'card-grip';
      grip.dataset.grip = key;
      grip.setAttribute('aria-label', `Move the ${label[key]} card: drag it, or the up and down arrow keys`);
      grip.dataset.tip = 'Drag to move this card up or down';
      if (key === 'prog') host.prepend(grip); else { host.classList.add('has-grip'); host.appendChild(grip); }
      grip.addEventListener('click', (e) => e.stopPropagation()); // not a fold
      grip.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault(); e.stopPropagation();
        if (step(key, e.key === 'ArrowUp' ? -1 : 1)) { saveSettings(this.settings); grip.focus(); grip.scrollIntoView({ block: 'nearest' }); }
      });
      grip.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        grip.setPointerCapture(e.pointerId);
        // the card (a wider screen: the Chord card and bass line's row) follows the pointer, lifted; the rest slide round it
        const keys = unitOf(key), carried = unitEls(keys), lifted = keys.length > 1 ? [parts.chord[0], parts.feedback[0]] : carried;
        // measured by its shown parts: a hidden one (the progression's graded strip) has no place, it would read as the page's top
        const top = () => Math.min(...carried.filter((el) => el.offsetParent !== null && el.getBoundingClientRect().height > 0).map((el) => placed(el).top));
        const grabY = e.clientY, grabTop = top();
        let scroller = 0, lastY = e.clientY;
        for (const el of lifted) el.classList.add('card-moving');
        for (const el of carried) { el.style.position = 'relative'; el.style.zIndex = '5'; el.style.transition = 'none'; }
        document.body.classList.add('cards-moving');
        const carry = () => {
          const at = top();
          for (const el of carried) el.style.transform = `translateY(${grabTop + (lastY - grabY) - at}px)`;
        };
        const follow = () => {
          const us = units(), i = us.findIndex((u) => u.keys.includes(key));
          if (i < 0) return;
          if (us[i - 1] && lastY < us[i - 1].mid) move(keys, us[i - 1].keys, false, carried);
          else if (us[i + 1] && lastY > us[i + 1].mid) move(keys, us[i + 1].keys, true, carried);
          carry();
        };
        // near the screen's top or bottom edge the page scrolls, the card carried along
        const edge = () => {
          const d = lastY < 70 ? -1 : lastY > innerHeight - 90 ? 1 : 0;
          if (d) { scrollBy(0, d * 10); follow(); }
          scroller = requestAnimationFrame(edge);
        };
        scroller = requestAnimationFrame(edge);
        const onMove = (ev: PointerEvent) => { lastY = ev.clientY; follow(); };
        const done = () => {
          cancelAnimationFrame(scroller);
          grip.removeEventListener('pointermove', onMove);
          grip.removeEventListener('pointerup', done);
          grip.removeEventListener('pointercancel', done);
          // dropped: it settles into its place
          for (const el of carried) { el.style.transition = 'transform .2s cubic-bezier(.2, .7, .3, 1)'; el.style.transform = ''; }
          document.body.classList.remove('cards-moving');
          setTimeout(() => {
            for (const el of lifted) el.classList.remove('card-moving');
            for (const el of carried) { el.style.transition = ''; el.style.position = ''; el.style.zIndex = ''; }
          }, 220);
          saveSettings(this.settings);
        };
        grip.addEventListener('pointermove', onMove);
        grip.addEventListener('pointerup', done);
        grip.addEventListener('pointercancel', done);
      });
    }
    $('resetOrder').addEventListener('click', () => { flip(() => { this.settings.cardOrder = []; lay(); }); saveSettings(this.settings); });
    narrow.addEventListener('change', lay);
    lay();
  }

  private initChartFit(): void {
    const fit = () => this.fitChart();
    addEventListener('resize', fit);
    const ro = new ResizeObserver(fit);
    // the cards above it too: one shrinking or hiding (the piano roll, in Play) moves the chart up without main resizing
    const main = document.querySelector('main')!;
    for (const el of [document.querySelector('header')!, $('lessonBar'), main, ...main.children, ...main.querySelector(':scope > .now')!.children]) ro.observe(el);
    fit();
  }

  private initGraded(): void {
    const s = this.settings, dlg = $<HTMLDialogElement>('gradedDlg');
    new ResizeObserver(() => this.fitGradedStrip()).observe($('gradedStrip'));
    this.initChartFit();
    $('gradedStrip').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-strict]');
      if (b) { this.setStrictness(b.dataset.strict as Strictness); return; } // the switch, not the dialog
      this.openGraded();
    });
    $('gradedClose').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) { dlg.close(); return; } // a click on the backdrop
      const t = e.target as HTMLElement;
      const id = this.gradedId();
      const lv = t.closest<HTMLButtonElement>('[data-strict]');
      if (lv) { this.setStrictness(lv.dataset.strict as Strictness); return; }
      const md = t.closest<HTMLButtonElement>('[data-mode]');
      if (md) {
        const [rule, mode] = md.dataset.mode!.split(':') as [Bend, RuleMode];
        if (id && !this.session) { setRuleMode(s, id, rule, mode); saveSettings(s); this.onSettingChanged('strictness'); }
        return;
      }
      const ex = t.closest<HTMLElement>('[data-sec]');
      if (ex && id) { this.openRules(this.vid(id), ex.dataset.sec as RuleSection); return; }
      const act = t.closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'clearForms' && !this.session) {
        delete s.formPicks[s.preset];
        saveSettings(s);
        this.refreshChart();
      } else if (act === 'range') {
        dlg.close();
        this.setRangeEdit(true);
      } else if (act === 'span') {
        dlg.close();
        $<HTMLDialogElement>('settingsDlg').showModal();
        $('handSpan').focus();
      } else if (act === 'editVoicing' && id && !this.session) {
        const sid = specIdOf(id);
        const spec = sid !== null && this.specs.find((x) => x.id === sid);
        if (spec) { dlg.close(); this.openVoicer(spec, spec.hands, s.mode === 'together' ? 'together' : 'comp'); }
      }
    });
    // a switch or select here drives the sidebar's own control, so everything else follows as if it were clicked there
    dlg.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement | HTMLSelectElement;
      const set = el.dataset.set;
      if (!set) return;
      const side = $<HTMLInputElement>(set);
      if (el instanceof HTMLInputElement && el.type === 'checkbox') { side.checked = el.checked; side.dispatchEvent(new Event('change')); }
      else { side.value = el.value; side.dispatchEvent(new Event('input')); }
    });
  }

  /** The rules dialog: each rule as examples on this chart's chords, opened at one rule. */
  private openRules(id: string, sec: RuleSection): void {
    const drill = asWritten(getVoicingDrill(id));
    const range = this.compRange();
    const chords = this.chart?.segments.map((g) => g.chord) ?? [];
    $('rulesTitle').textContent = drill.name;
    $('rulesBody').innerHTML = rulesBody(drillRules(drill, range), ruleExamples(drill, range, chords));
    const dlg = $<HTMLDialogElement>('rulesDlg');
    if (!dlg.open) dlg.showModal();
    for (const el of dlg.querySelectorAll('.rx-sec')) el.classList.toggle('focus', (el as HTMLElement).dataset.sec === sec);
    dlg.querySelector<HTMLElement>(`.rx-sec[data-sec="${sec}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  private initRules(): void {
    for (const el of ['exRules', 'lhRules']) {
      $(el).addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('.rchip');
        if (b) this.openRules(b.dataset.drill!, b.dataset.sec as RuleSection);
      });
    }
    const dlg = $<HTMLDialogElement>('rulesDlg');
    $('rulesClose').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // a click on the backdrop
  }

  private showSummaries(): void {
    this.showRules(); // the range or hand span may have changed
    const s = this.settings;
    const flags = sectionFlags(s);
    for (const [id, on] of [['flagAuto', flags.auto], ['flagSub', flags.sub], ['flagApproach', flags.approach], ['flagTension', flags.tension]] as const) {
      $(id).classList.toggle('on', on);
      $(id).setAttribute('aria-label', `${$(id).dataset.tip}: ${on ? 'on' : 'off'}`);
    }
    // the header: what's being played, its key and the tempo, always in view
    const song = etudeOn(s) ? { song: this.etude().name, key: `in ${noteLbl(s.etudeKey)}` } : songInfo(s, this.saved);
    $('hdrSongName').textContent = song.song;
    $('hdrWjd').hidden = !this.savedSelected()?.wjd;
    this.showWjdTake();
    $('songLineName').textContent = song.song;
    $('songLineKey').textContent = song.key;
    $('songLineKey').hidden = !song.key;
    $('songLine').setAttribute('aria-label', `${song.song} ${song.key}: pick other changes`);
    $('hdrSong').setAttribute('aria-label', `${song.song} ${song.key}: pick other changes`);
    $('hdrKey').textContent = song.key;
    $('hdrKey').hidden = !song.key;
    const bpm = $<HTMLInputElement>('hdrTempo');
    if (document.activeElement !== bpm) bpm.value = String(s.tempo);
    $<HTMLInputElement>('hdrTempoSlide').value = String(s.tempo);
    this.showPictures();
  }

  /** Drill description, and the early/late meter only where rhythm is graded (voicing drills are free rhythm). */
  private showDrill(): void {
    const id = this.settings.exercise;
    const s = this.settings;
    $('vbActions').hidden = s.mode !== 'comping';
    this.showOneChord();
    const mine = specIdOf(id) !== null;
    const edit = $('vbEdit');
    edit.hidden = !mine && !(isVoicingDrill(id) && hasPresetSpec(drillBaseId(id)));
    $('vbDel').hidden = !mine;
    edit.dataset.tip = mine ? 'Edit this voicing\'s rules' : 'Edit a copy: this preset\'s rules in the builder, saved as your own';
    // the scale under each chord on the chart is the run's: say so where the run is explained
    $('exDesc').textContent = describeDrill(id) + (runsOn(s) ? ' The scale for each chord is under it on the chart: click it to pick another.' : '');
    const lh = s.togetherLh;
    $('lhDesc').textContent = isVoicingDrill(lh) ? getVoicingDrill(lh).description : '';
    this.showRules();
    if (isVoicingDrill(id)) this.lastAtLevel.set(`exercise:${s.compHands}:${getVoicingDrill(id).level}`, id);
    if (isVoicingDrill(lh)) this.lastAtLevel.set(`togetherLh:left:${getVoicingDrill(lh).level}`, lh);
    $('timing').style.display = isVoicingDrill(id) /* and an exercise, whose staff takes the card */ || soloOn(s) ? 'none' : ''; // the solo is followed, not timed
    this.showSolo();
  }

  /** The invented solo's own controls: which devices it uses, and which solo it is. */
  private showSolo(): void {
    const s = this.settings;
    const on = soloOn(s) && isSoloDrill(s.exercise);
    $('soloBox').style.display = on ? '' : 'none';
    // the tab has one drill: the source switch takes the drill list's place
    document.querySelector<HTMLElement>('#secDrill .drill-row')!.style.display = on ? 'none' : '';
    const real = s.soloSource === 'real';
    const licks = on && licksOn(s);
    $('soloBox').classList.toggle('licks', licks);
    $('licksBox').hidden = !licks;
    if (licks) this.licks.show();
    $('soloInvented').hidden = real;
    $('soloReal').hidden = !real;
    if (!real) this.real.closePanels();
    if (on && real) this.real.load().catch(() => {}); // fetch the bars now: Start is quicker (a failure shows at Start)
    this.real.show();
    this.showWjdTake();
    for (const b of document.querySelectorAll<HTMLButtonElement>('#soloDevices button')) {
      const v = s.soloMix[b.dataset.dev as Device] ?? 0;
      b.setAttribute('aria-pressed', String(v > 0));
      b.style.setProperty('--s', Math.round(v * 100) + '%'); // the chip fills as far as its strength
    }
    for (const el of document.querySelectorAll<HTMLInputElement>('#soloMixRows input')) {
      const v = Math.round((s.soloMix[el.dataset.dev as Device] ?? 0) * 100);
      el.value = String(v);
      el.nextElementSibling!.textContent = v ? String(v) : 'off';
    }
    $('soloStyleHelp').textContent = getSoloStyle(s.soloStyle).tip;
  }

  private onSettingChanged(id: string): void {
    if (id === 'vLeadVerb') { this.audio.setLeadReverb(this.settings.vLeadVerb); return; } // a sound, not the drill
    this.showStitches(); // the solo from real bars may be another now (tempo, range, seed, choruses...)
    if (id === 'preset' && etudeOn(this.settings)) { this.settings.compEtudes = false; this.endStep(); this.setMode('comping'); } // a song picked: back to the drills over it
    if (id === 'preset') this.loadPresetIntoText();
    if (id === 'key') {
      if (this.customKeys()) { this.showKeys(); this.refreshChart(); } else this.loadPresetIntoText();
    }
    if (id === 'exercise') {
      const s = this.settings;
      if (s.mode === 'walking') s.walkDrill = s.exercise;
      else if (s.mode === 'together' && s.togetherKind === 'runs') s.runDrill = s.exercise;
      else if (s.mode === 'together' && s.togetherKind === 'targets') s.togetherLine = s.exercise;
      else if (s.mode === 'together') { /* one drill: the solo */ }
      else if (s.mode !== 'comping' && s.lineKind === 'runs') s.lineRun = s.exercise;
      else if (s.mode !== 'comping' && s.lineKind === 'solo') { /* one drill: the solo */ }
      else if (s.mode !== 'comping') s.lineDrill = s.exercise;
      else if (s.compHands === 'wide') s.wideDrill = s.exercise; else s.compDrill = s.exercise;
      saveSettings(s);
      this.fillDrills();
      this.showRange();
      this.showDrill();
      this.refreshChart();
      this.showBeatDots(4, -1);
      this.renderStats();
    }
    if (['tension', 'tensionOver', 'tensionAlt', 'tensionAt', 'tensionWhich', 'approach', 'secondary', 'domSub', 'minorIv', 'sus', 'choruses'].includes(id)) this.refreshChart();
    if (id === 'togetherLh') { this.fillDrills(); this.showDrill(); this.refreshChart(); } // on the dial, whether its colours are played
    if (id === 'soloStyle') this.settings.soloMix = { ...getSoloStyle(this.settings.soloStyle).mix }; // the player's vocabulary
    if (id === 'soloStyle') saveSettings(this.settings);
    if (id === 'soloMix' || id === 'soloSeed' || id === 'soloStyle' || id === 'soloSource') this.showSolo();
    if (this.runSetup && this.session && id === 'tempo') this.runSetup.tempo = Math.min(this.runSetup.tempo, this.settings.tempo);
    if (this.runSetup && this.session && id === 'hints' && this.settings.hints) this.runSetup.hints = true;
    if (id === 'tempo') this.session?.setTempo(this.settings.tempo); // heard from the next beat not yet scheduled
    if (id === 'runSplit') { this.keyboard.markSplit(this.settings.runSplit); this.showRange(); }
    if (id === 'runTop') this.showRange();
    if (id === 'runSplit' || id === 'runTop') this.showHandsPreview();
    if (id === 'exercise') { this.showTension(); this.showAuto(); }
    if (id === 'feel') this.showFeel();
    if (id === 'autoRhythm') this.showRhythm();
    if (id === 'spaceKey') return;
    if (id === 'midiOutVel') return; // asked live by MIDI out
    if (id === 'soloSwing' || id === 'soloTight') return; // taken at Start
    if (id === 'midiOutMine' || id === 'midiOutAuto') { this.midiOut.silence(); return; } // nothing left hanging
    if (id === 'split') { this.keyboard.markSplit(this.settings.split); this.showHandsPreview(); }
    if (id === 'hints' || id === 'suggest') { this.updateHints(); this.showSuggestHelp(); }
    if (id === 'strictness') { this.showDrill(); this.updateHints(); }
    if (!(id in VOLUME_BUS) && id !== 'cal') this.showSummaries();
    if (id in VOLUME_BUS) this.audio.setVolume(VOLUME_BUS[id], this.settings[id as 'vBass']);
    if (!(id in VOLUME_BUS)) this.refreshStep();
  }
}

/** Each instrument's icon. */
function instIcon(id: InstrumentId): IconName {
  return getInstrument(id).family === 'piano' ? 'keys' : getInstrument(id).family === 'bass' ? 'bass' : 'guitar';
}

/** A scale's notes as a row of cells as wide as `degreeStrip`'s, so each note sits under its degree (accidentals lit). */
function noteStrip(names: string[]): string {
  return `<span class="ms-strip note-strip">${names.map(noteLbl).map((n) => `<i>${/[♭♯𝄫𝄪]/.test(n) ? `<em>${n}</em>` : n}</i>`).join('')}</span>`;
}
