// User settings, persisted in localStorage.
import { FEELS, type Feel } from '../core/backing';
import { parseProgressions, type SavedProgression } from '../core/progressions';
import { getVoicingDrill, isVoicingDrill, type Reach } from '../core/voicings';

export type Mode = 'lines' | 'comping';

export interface Settings {
  mode: Mode; // which tab is open
  exercise: string; // the active drill (the open tab's)
  lineDrill: string; // last drill used on each tab
  compDrill: string; // Comping · left hand
  wideDrill: string; // Comping · two hands
  compHands: Reach; // which Comping sub-tab is open
  preset: string; // built-in preset id, 'saved:<id>' (the player's own) or 'custom'
  key: string; // 'all' | 'default' | key name
  customChart: string;
  customKey: string; // the key Custom is written in ('' = guessed from its chords)
  customPlay: string; // the key to practise Custom in: 'default' (as written), 'all' or a key
  tempo: number;
  choruses: string; // '1' | '2' | '4' | '8' | 'inf'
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
  feel: Feel; // the band's groove
  openSecs: string[]; // sidebar sections left open
  vBass: number;
  vComp: number;
  vDrums: number;
  vMe: number;
}

export const DEFAULTS: Settings = {
  mode: 'lines', exercise: 'guide-half', lineDrill: 'guide-half', compDrill: 'lh-guide-pairs', wideDrill: 'wide-drop2', compHands: 'left', preset: '251-long', key: 'all', customChart: '', customKey: '', customPlay: 'default', tempo: 100, choruses: '1',
  tol: 100, cal: 0, split: 0, compLo: 46, compHi: 72, handSpan: 14, hints: true, suggest: 'plan', walking: false, stopGo: false, feel: 'swing', openSecs: ['drill'], vBass: 0.8, vComp: 0.45, vDrums: 0.5, vMe: 0,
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
    if (!FEELS.some((f) => f.id === s.feel)) s.feel = DEFAULTS.feel;
    if (!Array.isArray(s.openSecs)) s.openSecs = [...DEFAULTS.openSecs];
    s.exercise = activeDrill(s);
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

/** The drill of the open tab (and, in Comping, the open sub-tab). */
export function activeDrill(s: Settings): string {
  return s.mode !== 'comping' ? s.lineDrill : s.compHands === 'wide' ? s.wideDrill : s.compDrill;
}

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
