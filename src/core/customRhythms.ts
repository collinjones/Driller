// The player's own Auto-play rhythms: a grid of eighth notes over one or two bars. Pure; storage lives in ui/.
import { cleanName } from './progressions';

/** One eighth-note step: nothing, a short stab, or a chord held until the next strike. */
export type Step = 0 | 1 | 2;
export const STEP_OFF: Step = 0;
export const STEP_STAB: Step = 1;
export const STEP_HELD: Step = 2;
/** Eighths in a bar of the grid (4/4). A shorter bar plays what fits; a longer one has nothing past beat 4. */
export const STEPS = 8;

export interface CustomRhythm {
  id: string;
  name: string;
  /** One or two bars of STEPS steps; two-bar patterns alternate bar by bar, like Bossa. */
  bars: Step[][];
}

/** Rhythm-picker values for the player's rhythms carry this prefix, so they never clash with built-in ids. */
export const CUSTOM_PREFIX = 'custom:';
export const customValue = (id: string): string => CUSTOM_PREFIX + id;
export const customId = (value: string): string | null => (value.startsWith(CUSTOM_PREFIX) ? value.slice(CUSTOM_PREFIX.length) : null);

/** Off → stab → held → off, as a click cycles a step. */
export const nextStep = (s: Step): Step => ((s + 1) % 3) as Step;

const emptyBar = (): Step[] => Array<Step>(STEPS).fill(STEP_OFF);
const cleanBar = (b: unknown): Step[] => {
  const arr = Array.isArray(b) ? b : [];
  return Array.from({ length: STEPS }, (_, i) => (arr[i] === 1 || arr[i] === 2 ? arr[i] : STEP_OFF) as Step);
};

/** Stored rhythms, cleaned: bad entries dropped, bars padded to the grid, names unique. */
export function parseRhythms(raw: unknown): CustomRhythm[] {
  if (!Array.isArray(raw)) return [];
  let out: CustomRhythm[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id || out.some((x) => x.id === r.id)) continue;
    const bars = (Array.isArray(r.bars) ? r.bars : []).slice(0, 2).map(cleanBar);
    out = [...out, { id: r.id, name: uniqueRhythmName(out, typeof r.name === 'string' ? r.name : ''), bars: bars.length ? bars : [emptyBar()] }];
  }
  return sortByName(out);
}

export function uniqueRhythmName(list: readonly CustomRhythm[], name: string, exceptId?: string): string {
  const base = cleanName(name);
  const taken = new Set(list.filter((r) => r.id !== exceptId).map((r) => r.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  const stem = base.replace(/ \(\d+\)$/, '');
  for (let i = 2; ; i++) {
    const n = `${stem} (${i})`;
    if (!taken.has(n.toLowerCase())) return n;
  }
}

const sortByName = (list: CustomRhythm[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));

export const findRhythm = (list: readonly CustomRhythm[], id: string): CustomRhythm | undefined => list.find((r) => r.id === id);

export function addRhythm(list: readonly CustomRhythm[], id: string, name: string, bars: Step[][]): CustomRhythm[] {
  const b = bars.slice(0, 2).map(cleanBar);
  return sortByName([...list, { id, name: uniqueRhythmName(list, name), bars: b.length ? b : [emptyBar()] }]);
}

export function renameRhythm(list: readonly CustomRhythm[], id: string, name: string): CustomRhythm[] {
  return sortByName(list.map((r) => (r.id !== id ? r : { ...r, name: uniqueRhythmName(list, name, id) })));
}

/** Click a step: it cycles off → stab → held. */
export function toggleStep(list: readonly CustomRhythm[], id: string, bar: number, step: number): CustomRhythm[] {
  return list.map((r) => {
    if (r.id !== id || !r.bars[bar] || step < 0 || step >= STEPS) return r;
    return { ...r, bars: r.bars.map((b, i) => (i !== bar ? b : b.map((s, k) => (k === step ? nextStep(s) : s)))) };
  });
}

/** One bar or two: a second bar starts as a copy of the first; going back to one drops it. */
export function setBarCount(list: readonly CustomRhythm[], id: string, two: boolean): CustomRhythm[] {
  return list.map((r) => {
    if (r.id !== id || (r.bars.length === 2) === two) return r;
    return { ...r, bars: two ? [r.bars[0], [...r.bars[0]]] : [r.bars[0]] };
  });
}

export const removeRhythm = (list: readonly CustomRhythm[], id: string): CustomRhythm[] => list.filter((r) => r.id !== id);
