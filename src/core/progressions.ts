// The player's own saved progressions: a name, chart text and its keys. Pure list operations; storage lives in ui/.
import { isKey } from './keys';

export interface SavedProgression {
  id: string;
  name: string;
  text: string; // chart text, as typed, in `key`
  key?: string; // the key it's written in ('Bb', 'Gm'); unset = guessed from the chords
  play?: string; // the key to Practice it in: 'default' (as written), 'all' or a key
  /** The Weimar Jazz Database solo it's the chart of (core/wjdSolos `soloKey`): the solo comes with it. */
  wjd?: string;
  /** A lick of that solo (Lines · Licks): its bars, from the solo's bar `from`; the chart is those bars alone. */
  lick?: { from: number; bars: number };
}

/** A progression's keys, as stored. */
export type ProgressionKeys = Pick<SavedProgression, 'key' | 'play' | 'wjd' | 'lick'>;

const keysOf = (k: ProgressionKeys): ProgressionKeys => ({
  ...(typeof k.wjd === 'string' && k.wjd && { wjd: k.wjd }),
  ...(typeof k.wjd === 'string' && k.wjd && k.lick && Number.isInteger(k.lick.from) && Number.isInteger(k.lick.bars) && k.lick.from >= 0 && k.lick.bars > 0
    && { lick: { from: k.lick.from, bars: k.lick.bars } }),
  ...(isKey(k.key) && { key: k.key }),
  ...((k.play === 'all' || k.play === 'default' || isKey(k.play)) && { play: k.play }),
});

/** Progression-picker values for saved progressions carry this prefix, so they never clash with built-in ids. */
export const SAVED_PREFIX = 'saved:';
export const savedValue = (id: string): string => SAVED_PREFIX + id;
export const savedId = (value: string): string | null => (value.startsWith(SAVED_PREFIX) ? value.slice(SAVED_PREFIX.length) : null);

export const MAX_NAME = 60;

/** Trim, collapse spaces and cap the length; blank becomes 'Untitled'. */
export function cleanName(name: string): string {
  const n = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
  return n || 'Untitled';
}

/** `name`, or `name (2)`, `name (3)`… so no two saved progressions share a name (case ignored). */
export function uniqueName(list: readonly SavedProgression[], name: string, exceptId?: string): string {
  const base = cleanName(name);
  const taken = new Set(list.filter((p) => p.id !== exceptId).map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  const stem = base.replace(/ \(\d+\)$/, '');
  for (let i = 2; ; i++) {
    const n = `${stem} (${i})`;
    if (!taken.has(n.toLowerCase())) return n;
  }
}

export function find(list: readonly SavedProgression[], id: string): SavedProgression | undefined {
  return list.find((p) => p.id === id);
}

/** A new progression, kept in name order. */
export function addProgression(list: readonly SavedProgression[], id: string, name: string, text: string, keys: ProgressionKeys = {}): SavedProgression[] {
  return sortByName([...list, { id, name: uniqueName(list, name), text, ...keysOf(keys) }]);
}

/** The progression with this id made anew (added if there's none): Licks keeps one chart, each lick opened over the last. */
export function setProgression(list: readonly SavedProgression[], id: string, name: string, text: string, keys: ProgressionKeys = {}): SavedProgression[] {
  return sortByName([...list.filter((p) => p.id !== id), { id, name: uniqueName(list, name, id), text, ...keysOf(keys) }]);
}

/** Change a progression's name, text and/or keys. Unknown ids leave the list as it is. */
export function updateProgression(
  list: readonly SavedProgression[], id: string, patch: { name?: string; text?: string; key?: string; play?: string },
): SavedProgression[] {
  const out = list.map((p) =>
    p.id !== id ? p : {
      ...p,
      ...(patch.text !== undefined && { text: patch.text }),
      ...(patch.name !== undefined && { name: uniqueName(list, patch.name, id) }),
      ...keysOf({ key: patch.key, play: patch.play, wjd: p.wjd, lick: p.lick }),
    },
  );
  return patch.name !== undefined ? sortByName(out) : out;
}

/** A copy named "<name> copy" under a new id. */
export function duplicateProgression(list: readonly SavedProgression[], id: string, newId: string): SavedProgression[] {
  const p = find(list, id);
  return p ? addProgression(list, newId, `${p.name} copy`, p.text, p) : [...list];
}

export function removeProgression(list: readonly SavedProgression[], id: string): SavedProgression[] {
  return list.filter((p) => p.id !== id);
}

/** Whatever was stored, as a clean list: bad entries dropped, ids and names made unique. */
export function parseProgressions(raw: unknown): SavedProgression[] {
  if (!Array.isArray(raw)) return [];
  let out: SavedProgression[] = [];
  for (const r of raw as unknown[]) {
    if (!r || typeof r !== 'object') continue;
    const { id, name, text, key, play, wjd, lick } = r as Record<string, unknown>;
    if (typeof id !== 'string' || !id || typeof text !== 'string' || find(out, id)) continue;
    out = addProgression(out, id, typeof name === 'string' ? name : '', text, { key: key as string, play: play as string, wjd: wjd as string, lick: lick as SavedProgression['lick'] });
  }
  return out;
}

const sortByName = (list: SavedProgression[]): SavedProgression[] =>
  list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
