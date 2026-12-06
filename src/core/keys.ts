// Keys for the player's own charts: naming, guessing the key a chart is written in, and transposing
// chart text from that key to another. Pure.
import { parseChartText } from './chart';
import { mod, parseNote, simpleName, spell, type SpelledNote } from './notes';

/** Keys offered for a chart, chromatic. Minor keys carry an "m" (Gm). */
export const MAJOR_KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const MINOR_KEYS = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'];

/** What the Key picker means for a chart: as written, every key round the cycle of 4ths, or one key. */
export type PlayKey = 'default' | 'all' | string;

export interface Key {
  tonic: SpelledNote;
  minor: boolean;
}

export function parseKey(k: string): Key | null {
  const m = /^([A-G](?:b|#)?)(m?)$/.exec(k);
  return m ? { tonic: parseNote(m[1]), minor: m[2] === 'm' } : null;
}

export const isKey = (k: unknown): k is string => typeof k === 'string' && parseKey(k) !== null;
export const keysOfMode = (minor: boolean): string[] => (minor ? MINOR_KEYS : MAJOR_KEYS);

/** The offered key with this tonic pitch and mode (Ab minor is offered as G#m). */
export function keyWithTonic(pc: number, minor: boolean): string {
  return keysOfMode(minor).find((k) => parseKey(k)!.tonic.pc === mod(pc, 12))!;
}

/** "Bb", "G minor": ASCII; the UI adds ♭ and ♯. */
export const keyName = (k: string): string => (k.endsWith('m') ? k.slice(0, -1) + ' minor' : k);

const MINOR_TYPES = new Set(['m7', 'm6', 'mMaj7']);

/** The key a chart is probably in: its last chord (tunes end at home), minor if that chord is. C if it can't be read. */
export function guessKey(text: string): string {
  try {
    const c = parseChartText(text);
    const last = c.segments[c.segments.length - 1].chord;
    return keyWithTonic(last.root.pc, MINOR_TYPES.has(last.type));
  } catch {
    return 'C';
  }
}

const MAJOR_SEMIS = [0, 2, 4, 5, 7, 9, 11];
/** Scale degree (0-based) for each semitone above the tonic, when the chart's own spelling can't be trusted. */
const CANON_DEGREE = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]; // 1 b2 2 b3 3 4 #4 5 b6 6 b7 7
const FLAT_OK = new Set([1, 2, 4, 5, 6]); // b2 b3 b5 b6 b7
const SHARP_OK = new Set([0, 1, 3, 4]); // #1 (#Idim) #2 (#9) #4 #5
/** Tonics of the sharp keys, for a note that has to fall back to a plain name. */
const SHARP_MAJOR = new Set(['G', 'D', 'A', 'E', 'B', 'F#', 'C#']);
const SHARP_MINOR = new Set(['E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#']);

/** Spell `note`, written in a chart in `from`, as it is in `to`: by its scale degree, so Db7 in F becomes Gb7 in Bb. */
function moveNote(note: SpelledNote, from: SpelledNote, to: SpelledNote, toMinor: boolean): string {
  const semis = mod(note.pc - from.pc, 12);
  let deg = mod(note.letter - from.letter, 7);
  const alt = mod(semis - MAJOR_SEMIS[deg] + 6, 12) - 6;
  // F# in a Gb chart reads as a sharp 7th: trust the letter only for the usual alterations, else go by the sound
  if (!(alt === 0 || (alt === -1 && FLAT_OK.has(deg)) || (alt === 1 && SHARP_OK.has(deg)))) deg = CANON_DEGREE[semis];
  const name = spell(to, deg + 1, semis);
  if (!/^[A-G](bb|##)/.test(name)) return name;
  const sharps = (toMinor ? SHARP_MINOR : SHARP_MAJOR).has(to.name);
  return simpleName(to.pc + semis, !sharps);
}

/** Chart text written in `from`, moved to `to`. Chord roots and slash basses move; everything else stays as typed. */
export function transposeText(text: string, from: string, to: string): string {
  const f = parseKey(from), t = parseKey(to);
  if (!f || !t || (f.tonic.pc === t.tonic.pc && f.tonic.letter === t.tonic.letter)) return text;
  return text.replace(/(^|[\s|/:\]])([A-G](?:b|#)?)/g, (_all, pre: string, root: string) => pre + moveNote(parseNote(root), f.tonic, t.tonic, t.minor));
}

/** The chart in all 12 keys round the cycle of 4ths, starting in the key it's written in. */
export function allKeysText(text: string, from: string): string {
  const f = parseKey(from);
  if (!f) return text;
  return Array.from({ length: 12 }, (_, i) => (i === 0 ? text.trim() : transposeText(text.trim(), from, keyWithTonic(f.tonic.pc + 5 * i, f.minor)))).join('\n');
}

/** A Key-picker value for a chart in `written`: a key of the other mode becomes the same tonic in this mode. */
export function normalizePlay(play: string | undefined, written: string): PlayKey {
  if (play === 'all') return 'all';
  const p = play ? parseKey(play) : null, w = parseKey(written);
  return p && w ? keyWithTonic(p.tonic.pc, w.minor) : 'default';
}

/** The chart to play: `text` is written in `written`; `play` is the Key picker's value. */
export function chartTextInKey(text: string, written: string, play: PlayKey): string {
  if (play === 'all') return allKeysText(text, written);
  if (play === 'default' || !isKey(play)) return text;
  return transposeText(text, written, normalizePlay(play, written));
}

/** A chart's keys as the UI uses them: the stored key, or a guess while none is set; the play key, tidied. */
export function chartKeys(text: string, key: string | undefined, play: string | undefined): { written: string; play: PlayKey } {
  const written = isKey(key) ? key : guessKey(text);
  return { written, play: normalizePlay(play, written) };
}
