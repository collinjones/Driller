// Keys for the player's own charts: naming, guessing the key a chart is written in, and transposing
// chart text from that key to another. Pure.
import { parseChartText, type Chart } from './chart';
import type { Chord } from './chords';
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

/** A note's place in a key: the scale degree it's written on (0-based) and its alteration, against the major scale. */
function degreeIn(note: SpelledNote, tonic: SpelledNote): { deg: number; alt: number } {
  const semis = mod(note.pc - tonic.pc, 12);
  let deg = mod(note.letter - tonic.letter, 7);
  let alt = mod(semis - MAJOR_SEMIS[deg] + 6, 12) - 6;
  // F# in a Gb chart reads as a sharp 7th: trust the letter only for the usual alterations, else go by the sound
  if (!(alt === 0 || (alt === -1 && FLAT_OK.has(deg)) || (alt === 1 && SHARP_OK.has(deg)))) {
    deg = CANON_DEGREE[semis];
    alt = semis - MAJOR_SEMIS[deg];
  }
  return { deg, alt };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/**
 * A chord's degree in a key as a Roman numeral, small for a minor 3rd: vi, V, bII, #ivø, vii°. Degrees count against the
 * major scale in a minor key too (Eb in C minor: bIII). ASCII accidentals; '' for N.C.
 */
export function chordDegree(chord: Chord, tonic: SpelledNote): string {
  if (chord.nc) return '';
  const { deg, alt } = degreeIn(chord.root, tonic);
  const n = chord.third === 3 ? ROMAN[deg].toLowerCase() : ROMAN[deg];
  return (alt < 0 ? 'b' : alt > 0 ? '#' : '') + n + (chord.type === 'm7b5' ? 'ø' : chord.type === 'dim7' ? '°' : '');
}

/** What a secondary dominant can lead to, by its own root above the tonic: the degree a 5th below it. */
const SECONDARY_MAJOR: Record<number, string> = { 0: 'IV', 2: 'V', 4: 'vi', 9: 'ii', 11: 'iii' };
const SECONDARY_MINOR: Record<number, string> = { 0: 'iv', 2: 'V', 3: 'bVI', 5: 'bVII', 10: 'bIII' };
/** The minor chords that belong to a key: as the ii of somewhere else they're pivots, both names said. */
const OWN_MINOR = { major: ['ii', 'iii', 'vi', 'viiø'], minor: ['i', 'iiø', 'iv', 'v'] };

/** The nearest different chord after (dir 1) or before (dir -1) a segment, round the form. */
function neighbour(chart: Chart, i: number, dir: 1 | -1): Chord | undefined {
  const segs = chart.segments, n = segs.length;
  for (let k = 1; k < n; k++) {
    const s = segs[mod(i + dir * k, n)]!;
    if (s.sym !== segs[i]!.sym) return s.chord;
  }
  return undefined;
}

const upFourth = (a: Chord, b: Chord) => mod(b.root.pc - a.root.pc, 12) === 5;
const isTwo = (c: Chord) => c.type === 'm7' || c.type === 'm7b5';

/** The degree a dominant is the V of, other than the tonic (F7 in Eb: V); null for the key's own V, a I7 or IV7 at rest, a tritone sub. */
function secondaryTo(chart: Chart, i: number, key: Key): string | null {
  const c = chart.segments[i]!.chord;
  if (c.nc || !c.dominant) return null;
  const rel = mod(c.root.pc - key.tonic.pc, 12), to = (key.minor ? SECONDARY_MINOR : SECONDARY_MAJOR)[rel];
  if (!to) return null;
  const next = neighbour(chart, i, 1), prev = neighbour(chart, i, -1);
  const lands = !!next && upFourth(c, next);
  // a chord that can be at home as a 7th (a blues's I7, a minor key's IV7 and bVII7) is one only where it's heard to lead on
  if (rel === 0) return (lands && !next!.dominant) || (!!prev && isTwo(prev) && upFourth(prev, c)) ? to : null;
  if (key.minor && rel !== 2) return lands ? to : null;
  return to;
}

/**
 * A chord's degree with what it does where that's in another key for a moment: a secondary dominant V/V, the ii before
 * it ii/V, and, where that ii is the key's own chord too, both (`full`: vi = ii/V). `short` is the function alone, `own` the degree in the key alone ('' for one only borrowed: V/V).
 */
export function chordRole(chart: Chart, i: number, key: Key): { full: string; short: string; own: string } {
  const c = chart.segments[i]!.chord, own = chordDegree(c, key.tonic);
  const to = secondaryTo(chart, i, key);
  if (to) return { full: `V/${to}`, short: `V/${to}`, own: '' };
  if (!c.nc && isTwo(c)) {
    const segs = chart.segments, n = segs.length;
    let j = (i + 1) % n;
    while (j !== i && segs[j]!.sym === segs[i]!.sym) j = (j + 1) % n;
    const of = j !== i && upFourth(c, segs[j]!.chord) ? secondaryTo(chart, j, key) : null;
    if (of) {
      const short = `${c.type === 'm7b5' ? 'iiø' : 'ii'}/${of}`;
      return OWN_MINOR[key.minor ? 'minor' : 'major'].includes(own) ? { full: `${own} = ${short}`, short, own } : { full: short, short, own: '' };
    }
  }
  return { full: own, short: own, own };
}

/** Spell `note`, written in a chart in `from`, as it is in `to`: by its scale degree, so Db7 in F becomes Gb7 in Bb. */
function moveNote(note: SpelledNote, from: SpelledNote, to: SpelledNote, toMinor: boolean): string {
  const semis = mod(note.pc - from.pc, 12);
  const { deg } = degreeIn(note, from);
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
