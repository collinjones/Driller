// User settings, persisted in localStorage.

export interface Settings {
  exercise: string;
  preset: string; // preset id or 'custom'
  key: string; // 'all' | 'default' | key name
  customChart: string;
  tempo: number;
  choruses: string; // '1' | '2' | '4' | '8' | 'inf'
  tol: number; // ms
  cal: number; // ms
  split: number; // MIDI note; notes below are ignored (0 = off)
  hints: boolean;
  walking: boolean;
  vBass: number;
  vComp: number;
  vDrums: number;
  vMe: number;
}

export const DEFAULTS: Settings = {
  exercise: 'guide-half', preset: '251-long', key: 'all', customChart: '', tempo: 100, choruses: '1',
  tol: 100, cal: 0, split: 0, hints: true, walking: false, vBass: 0.8, vComp: 0.45, vDrums: 0.5, vMe: 0,
};

const KEY = 'toolshed-settings';
const OLD_KEY = 'ta-settings'; // from when the app was called Theory Assessor

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY) ?? '{}') as Partial<Settings>;
    const s = { ...DEFAULTS, ...raw };
    s.split = +s.split || 0; // older versions stored this as a string
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(s: Settings): void {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export const chorusCount = (s: Settings): number => (s.choruses === 'inf' ? Infinity : +s.choruses);
