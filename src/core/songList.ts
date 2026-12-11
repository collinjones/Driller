// A playlist's songs (iReal Pro's, core/ireal) sorted and filtered for the Changes card's Standards list: by style,
// composer, key (or any major or minor key) and form length, ordered by title, composer, key, style or length. Pure.
import type { IRealSong } from './ireal';

/** How the Standards list can be ordered. */
export type SongSort = 'title' | 'composer' | 'key' | 'style' | 'bars' | 'bars-desc';
export const SONG_SORTS: readonly (readonly [SongSort, string])[] = [
  ['title', 'Title'], ['composer', 'Composer'], ['key', 'Key'], ['style', 'Style'], ['bars', 'Length: shortest first'], ['bars-desc', 'Length: longest first'],
];

/**
 * What the Standards list keeps: each field empty for any. `key`: 'major' or 'minor' for any key of that kind, else
 * one key as the app spells it ('Bb', 'Cm'). `bars`: a form length ('32'), or 'other' for a length not offered.
 */
export interface SongFilter { style?: string; composer?: string; key?: string; bars?: string }

const PCS: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
/** Whether a key is minor ('Cm', 'F#m'). */
export const isMinorKey = (k: string): boolean => k.endsWith('m');
/** A key's place for sorting: C to B, each major before its minor; no key last. */
export const keyRank = (k: string): number => {
  if (!k) return 99;
  const pc = PCS[isMinorKey(k) ? k.slice(0, -1) : k];
  return pc === undefined ? 98 : pc * 2 + (isMinorKey(k) ? 1 : 0);
};

/** A title as it's looked for: a leading "The" or "A" left off ("The Song Is You" by S). */
export const titleSortKey = (t: string): string => t.replace(/^(the|a|an)\s+/i, '');

/** The form lengths worth a menu entry: those at least `min` songs share, commonest first. */
export function formLengths(bars: ArrayLike<number>, min: number): number[] {
  const n = new Map<number, number>();
  for (let i = 0; i < bars.length; i++) if (bars[i] > 0) n.set(bars[i], (n.get(bars[i]) ?? 0) + 1);
  return [...n].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([len]) => len);
}

/**
 * The songs the filter keeps (their indexes), in the order asked; ties by title. `bars`: each song's length (0 where it
 * can't be read), null till it's counted; a length filter or sort waits for it (keeps all, in title order).
 * `lengths`: the lengths the menu offers, for 'other'.
 */
export function filterSortSongs(songs: readonly IRealSong[], f: SongFilter, sort: SongSort, bars: ArrayLike<number> | null = null,
  lengths: readonly number[] = []): number[] {
  const kept: number[] = [];
  for (let i = 0; i < songs.length; i++) {
    const s = songs[i];
    if (f.style && s.style !== f.style) continue;
    if (f.composer && s.composer !== f.composer) continue;
    if (f.key === 'major' ? !s.key || isMinorKey(s.key) : f.key === 'minor' ? !isMinorKey(s.key) : f.key && s.key !== f.key) continue;
    if (f.bars && bars) {
      const b = bars[i];
      if (f.bars === 'other' ? lengths.includes(b) : b !== +f.bars) continue;
    }
    kept.push(i);
  }
  const titles = songs.map((s) => titleSortKey(s.title));
  const byTitle = (a: number, b: number) => titles[a].localeCompare(titles[b]);
  const len = (i: number) => (bars?.[i] || Infinity); // unread last
  const by: Record<SongSort, (a: number, b: number) => number> = {
    title: () => 0,
    composer: (a, b) => (songs[a].composer || '￿').localeCompare(songs[b].composer || '￿'),
    key: (a, b) => keyRank(songs[a].key) - keyRank(songs[b].key),
    style: (a, b) => (songs[a].style || '￿').localeCompare(songs[b].style || '￿'),
    bars: (a, b) => (bars ? len(a) - len(b) : 0),
    'bars-desc': (a, b) => (bars ? (bars[b] || 0) - (bars[a] || 0) : 0),
  };
  const cmp = by[sort] ?? by.title;
  return kept.sort((a, b) => cmp(a, b) || byTitle(a, b) || a - b);
}
