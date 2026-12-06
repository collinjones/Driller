// User settings, persisted in localStorage.
import { FEELS, type Feel } from '../core/backing';
import { DEFAULT_RHYTHM, isRhythm } from '../core/compRhythms';
import { customId, parseRhythms, type CustomRhythm } from '../core/customRhythms';
import { ALL_DEVICES, evenMix, mixOf, type Mix } from '../core/licks';
import { getSoloStyle, isStyle, type StyleId } from '../core/soloStyles';
import { isAltColour, isApproach, isSplitAt, isTensionWhich, type AltColour, type Approach, type SplitAt, type TensionWhich } from '../core/reharm';
import { parseProgress, type LessonProgress } from '../core/lessons';
import { parseProgressions, type SavedProgression } from '../core/progressions';
import { parseLog, parseRoutine, type PracticeLog, type Routine } from '../core/routine';
import { isRunDrill, type Turn } from '../core/runs';
import { parsePicks, type ScalePicks } from '../core/scales';
import { getVoicingDrill, isVoicingDrill, MIN_RANGE_SPAN, type Reach } from '../core/voicings';

export type Mode = 'lines' | 'comping' | 'together';

export interface Settings {
  mode: Mode; // which tab is open
  exercise: string; // the active drill (the open tab's)
  lineDrill: string; // last drill used on each tab
  compDrill: string; // Comping · left hand
  wideDrill: string; // Comping · two hands
  compHands: Reach; // which Comping sub-tab is open
  runDrill: string; // Hands together: the right hand's run
  togetherLh: string; // Hands together: the left hand's voicing drill (a left-hand Comping drill)
  runTurn: Turn; // the run turns at the range's edges only, or at every new chord too
  runStart: 'up' | 'down'; // which way the run sets off
  runNotes: 'eighths' | 'quarters';
  runSplit: number; // Hands together: the left hand plays below this note, the right hand runs from it up
  runTop: number; // ...up to this note, where it turns around
  soloMix: Mix; // Lines · Invented solo: how strongly it uses each device of its vocabulary (0 = off)
  soloSeed: number; // which solo (the dice pick another)
  soloStyle: StyleId; // whose manner it's in: picking one sets soloMix to its mix
  soloEach: 'same' | 'new'; // every chorus the same solo (to learn it), or a new one
  /** Hands together: the player's own scale for a chart position, by progression ('251-long', 'saved:…', 'custom'). */
  scalePicks: Record<string, ScalePicks>;
  preset: string; // built-in preset id, 'saved:<id>' (the player's own) or 'custom'
  key: string; // 'all' | 'default' | key name
  customChart: string;
  customKey: string; // the key Custom is written in ('' = guessed from its chords)
  customPlay: string; // the key to Practice Custom in: 'default' (as written), 'all' or a key
  tempo: number;
  choruses: string; // '1' | '2' | '4' | '8' | 'inf'
  /** A section to loop: bars from–to (0-based, inclusive) of the chart played, for one progression (null = whole chart). */
  loop: { prog: string; from: number; to: number } | null;
  tol: number; // ms
  cal: number; // ms
  split: number; // Lines: grade only notes at/above this MIDI note, so the left hand can comp (0 = off)
  compLo: number; // Comping: the left-hand range (MIDI, inclusive). Notes above it are the right hand.
  compHi: number;
  handSpan: number; // Comping · left hand: the widest voicing the hand plays (semitones)
  hints: boolean;
  suggest: 'smoothest' | 'plan'; // Comping: the best-sounding plan a few chords ahead, or the smoothest move (what's graded)
  walking: boolean; // swing only
  stopGo: boolean; // Comping: the band waits at each new chord until you've voiced it
  tension: boolean; // Comping: resolving dominants split in two, natural (13) then altered
  tensionOver: boolean; // 13 → alt: the picked colour replaces a dominant's written colours too
  tensionAlt: AltColour; // 13 → alt: what a plain dominant's altered half is called
  tensionAt: SplitAt; // 13 → alt: where the altered half starts
  tensionWhich: TensionWhich; // 13 → alt: resolving dominants only, or every one
  approach: Approach; // Comping: an approach chord on the last beat before each new chord
  autoPlay: boolean; // Comping: the app plays the suggested voicings and the player listens
  autoLines: boolean; // Lines: the app plays the line
  autoTogether: boolean; // Hands together: the app plays the run and the voicings
  autoOctave: boolean; // Auto-play sounds (and lights) an octave up; it is graded as written
  autoRhythm: string; // the rhythm auto-play comps in: a built-in id, or 'custom:<id>' (the player's own)
  feel: Feel; // the band's groove
  spaceKey: 'pause' | 'stop'; // what Space does while playing (it always starts)
  midiOut: string; // MIDI output id to play on ('' = none: the built-in synth plays)
  midiOutMine: boolean; // send the player's own notes there (instead of "My notes")
  midiOutAuto: boolean; // send Auto-play's voicings there (instead of the built-in piano)
  midiOutVel: number; // Auto-play's MIDI velocity at full strength (1-127); its accents scale it
  openSecs: string[]; // sidebar sections left open
  vBass: number;
  vComp: number;
  vDrums: number;
  vMe: number;
}

export const DEFAULTS: Settings = {
  mode: 'lines', exercise: 'guide-half', lineDrill: 'guide-half', compDrill: 'lh-guide-pairs', wideDrill: 'wide-drop2', compHands: 'left', runDrill: 'run-scale', togetherLh: 'lh-guide-pairs', runTurn: 'change', runStart: 'up', runNotes: 'eighths', runSplit: 62, runTop: 86, soloMix: getSoloStyle('mix').mix, soloSeed: 1, soloStyle: 'mix', soloEach: 'same', scalePicks: {}, preset: '251-long', key: 'all', customChart: '', customKey: '', customPlay: 'default', tempo: 100, choruses: '1', loop: null,
  tol: 100, cal: 0, split: 0, compLo: 46, compHi: 72, handSpan: 14, hints: true, suggest: 'plan', walking: false, stopGo: false, tension: false, tensionOver: false, tensionAlt: 'alt', tensionAt: 'half', tensionWhich: 'resolving', approach: 'off', autoPlay: false, autoLines: false, autoTogether: false, autoOctave: false, autoRhythm: DEFAULT_RHYTHM, feel: 'swing', spaceKey: 'pause', midiOut: '', midiOutMine: true, midiOutAuto: true, midiOutVel: 70, openSecs: ['drill'], vBass: 0.8, vComp: 0.45, vDrums: 0.5, vMe: 0,
};

const KEY = 'toolshed-settings';
const OLD_KEY = 'ta-settings'; // from when the app was called Theory Assessor

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY) ?? '{}') as Partial<Settings>;
    const s = { ...DEFAULTS, ...raw };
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
    if (s.mode !== 'comping' && s.mode !== 'together') s.mode = 'lines';
    if (!isRunDrill(s.runDrill)) s.runDrill = DEFAULTS.runDrill;
    if (!isVoicingDrill(s.togetherLh) || getVoicingDrill(s.togetherLh).reach !== 'left') s.togetherLh = DEFAULTS.togetherLh;
    if (s.runTurn !== 'edges') s.runTurn = 'change';
    if (s.runStart !== 'down') s.runStart = 'up';
    if (s.runNotes !== 'quarters') s.runNotes = 'eighths';
    if (!RUN_SPLITS.includes(+s.runSplit)) s.runSplit = DEFAULTS.runSplit;
    if (!RUN_TOPS.includes(+s.runTop)) s.runTop = DEFAULTS.runTop;
    s.scalePicks = parsePicks(s.scalePicks);
    // the mix, each strength 0-1 (from before strengths: the devices that were on, at half strength)
    const old = (raw as { soloDevices?: unknown }).soloDevices;
    const given = raw.soloMix && typeof raw.soloMix === 'object' ? raw.soloMix as Partial<Record<string, unknown>> : null;
    s.soloMix = given ? mixOf(Object.fromEntries(ALL_DEVICES.map((d) => [d, +(given[d] as number) || 0])))
      : Array.isArray(old) ? evenMix(ALL_DEVICES.filter((d) => old.includes(d))) : getSoloStyle('mix').mix;
    delete (s as { soloDevices?: unknown }).soloDevices;
    s.soloSeed = Number.isInteger(s.soloSeed) && s.soloSeed > 0 ? s.soloSeed : 1;
    if (s.soloEach !== 'new') s.soloEach = 'same';
    if (!isStyle(s.soloStyle)) s.soloStyle = 'mix';
    if (!FEELS.some((f) => f.id === s.feel)) s.feel = DEFAULTS.feel;
    if (typeof s.autoRhythm !== 'string' || (!isRhythm(s.autoRhythm) && customId(s.autoRhythm) === null)) s.autoRhythm = DEFAULT_RHYTHM;
    if (s.spaceKey !== 'stop') s.spaceKey = 'pause';
    s.tension = s.tension === true;
    s.tensionOver = s.tensionOver === true;
    if (!isAltColour(s.tensionAlt)) s.tensionAlt = 'alt';
    if (!isSplitAt(s.tensionAt)) s.tensionAt = 'half';
    if (!isTensionWhich(s.tensionWhich)) s.tensionWhich = 'resolving';
    s.autoLines = s.autoLines === true;
    s.autoTogether = s.autoTogether === true;
    if (!isApproach(s.approach)) s.approach = 'off';
    if (typeof s.midiOut !== 'string') s.midiOut = '';
    s.midiOutVel = Math.max(1, Math.min(127, Math.round(+s.midiOutVel) || DEFAULTS.midiOutVel));
    const lp = s.loop as Partial<NonNullable<Settings['loop']>> | null;
    s.loop = lp && typeof lp.prog === 'string' && Number.isInteger(lp.from) && Number.isInteger(lp.to) && lp.from! >= 0 && lp.to! >= lp.from!
      ? { prog: lp.prog, from: lp.from!, to: lp.to! } : null;
    if (!Array.isArray(s.openSecs)) s.openSecs = [...DEFAULTS.openSecs];
    s.exercise = activeDrill(s);
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

/** The drill of the open tab (and, in Comping, the open sub-tab). Hands together: the right hand's run. */
export function activeDrill(s: Settings): string {
  if (s.mode === 'together') return s.runDrill;
  return s.mode !== 'comping' ? s.lineDrill : s.compHands === 'wide' ? s.wideDrill : s.compDrill;
}

/** Auto-play is set for each tab apart: is it on in the open one? */
export function autoOn(s: Settings): boolean {
  return s.mode === 'lines' ? s.autoLines : s.mode === 'together' ? s.autoTogether : s.autoPlay;
}
export function setAutoOn(s: Settings, on: boolean): void {
  if (s.mode === 'lines') s.autoLines = on; else if (s.mode === 'together') s.autoTogether = on; else s.autoPlay = on;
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

const PROG_KEY = 'toolshed-progressions';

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

const RHYTHM_KEY = 'toolshed-rhythms';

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

// Lessons and the practice routine: kept apart from the settings, like the progressions, so a reset never loses them.
const LESSON_KEY = 'toolshed-lessons';
const ROUTINE_KEY = 'toolshed-routine';
const LOG_KEY = 'toolshed-practice-log';

const loadJson = <T>(key: string, parse: (raw: unknown) => T, fallback: unknown): T => {
  try { return parse(JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback); } catch { return parse(fallback); }
};

export const loadLessonProgress = (): LessonProgress => loadJson(LESSON_KEY, parseProgress, {});
export const saveLessonProgress = (p: LessonProgress): void => localStorage.setItem(LESSON_KEY, JSON.stringify(p));
export const loadRoutine = (): Routine => loadJson(ROUTINE_KEY, parseRoutine, null);
export const saveRoutine = (r: Routine): void => localStorage.setItem(ROUTINE_KEY, JSON.stringify(r));
export const loadPracticeLog = (): PracticeLog => loadJson(LOG_KEY, parseLog, {});
export const savePracticeLog = (l: PracticeLog): void => localStorage.setItem(LOG_KEY, JSON.stringify(l));
