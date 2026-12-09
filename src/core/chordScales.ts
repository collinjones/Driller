// Chord–scale reference: for any chord, the scales (modes) commonly played over it, the first choice first, each with
// a line on what it brings. Drawn from the Monitor's scale library (core/keyScales), so pentatonics, bebop and blues
// scales are offered beside the modes. A 7-note (or longer) scale is offered only if it holds the chord: its 3rd and
// 7th, every tension written in the symbol, and its 5th, except on a dominant, where altering the 5th is the
// player's choice unless the symbol writes it. A shorter set (pentatonic, blues) may leave chord tones out, but
// mustn't put a note a half step from one it leaves out. Pure.
import type { Chord } from './chords';
import { keyScale, type KeyScale } from './keyScales';
import { mod, spell, type SpelledNote } from './notes';

export interface ChordScaleOption {
  scale: KeyScale;
  /** What it brings, in a few words: "♯11: bright, no avoid note". */
  why: string;
  /** The scale as the library has it (a keyScales id) and where its own tonic sits over the chord's root (F major pentatonic over G7sus: 10). */
  base: string;
  shift: number;
}

/** The kinds of chord the reference sorts by. */
export type ChordKind = 'maj' | 'maj#5' | 'm7' | 'm6' | 'mMaj7' | 'm7b5' | 'dim7' | 'dom' | 'sus' | 'dom#5';

/** [keyScales id, why, loose: offered even where it clashes (blues over a dominant: the blue notes are the point)]. */
type Entry = [string, string, boolean?];

const BY_KIND: Record<ChordKind, Entry[]> = {
  maj: [
    ['major', 'The home sound. The 4th is an avoid note: pass through it'],
    ['lydian', '♯11: brighter, no avoid note'],
    ['pent-major', 'Five notes, no half steps: nothing to avoid'],
    ['bebop-major', 'Major + ♯5 passing: chord tones fall on the beats'],
    ['harmonic-major', '♭6: a darker, classical colour'],
  ],
  'maj#5': [
    ['lydian-aug', '♯5 and ♯11: melodic minor from the 6th'],
    ['ionian-s5', 'Major with a ♯5'],
    ['augmented', 'Symmetric: two augmented triads'],
  ],
  m7: [
    ['dorian', 'The ii-chord sound: natural 6, no avoid note'],
    ['minor', 'Aeolian: ♭6, the vi chord or a minor tonic'],
    ['phrygian', '♭2 and ♭6: dark, the iii chord'],
    ['pent-minor', 'Five notes, no half steps: nothing to avoid'],
    ['bebop-dorian', 'Dorian + ♮3 passing: chord tones on the beats'],
    ['blues', 'The ♭5 blue note'],
  ],
  m6: [
    ['melodic', 'Jazz minor: the tonic minor sound'],
    ['dorian', 'Natural 6 with a ♭7: softer'],
    ['pent-m6', 'Five notes with the 6th'],
    ['bebop-minor', 'Minor 6th diminished: chord tones on the beats'],
  ],
  mMaj7: [
    ['melodic', 'Jazz minor: the tonic minor sound'],
    ['harmonic', '♭6: darker, the minor i chord'],
    ['lydian-b3', '♯11 over minor-major'],
    ['bebop-minor', 'Minor 6th diminished: chord tones on the beats'],
  ],
  m7b5: [
    ['locrian-n2', 'Natural 9: the modern choice, no avoid note'],
    ['locrian', '♭2: the ii of a minor ii–V'],
    ['locrian-n6', 'Natural 13: harmonic minor from the 2nd'],
  ],
  dim7: [
    ['whole-half', 'A chord tone, then a step above each'],
    ['ultralocrian', 'Harmonic minor from the 7th: vii°7 in a minor key'],
  ],
  dom: [
    ['mixolydian', 'The plain dominant. The 4th is an avoid note'],
    ['bebop-dom', 'Mixolydian + ♮7 passing: chord tones on the beats'],
    ['pent-dom', '1 2 3 5 ♭7: nothing to avoid'],
    ['lydian-dom', '♯11: a dominant that doesn\'t resolve down a 5th, or a tritone sub'],
    ['altered', '♭9 ♯9 ♭5 ♯5: all tension, resolving to I'],
    ['half-whole', '♭9 ♯9 ♯11 and a natural 13: 13♭9'],
    ['phrygian-dom', '♭9 ♭13: V into a minor chord'],
    ['mixolydian-b6', '♭13 with a natural 9: into a minor chord, softer'],
    ['whole-tone', '♯11 ♯5, natural 9: 9♯5, dreamy'],
    ['blues', 'Blue notes over the dominant', true],
  ],
  sus: [
    ['mixolydian', 'The 4th is the chord\'s own: no avoid note'],
    ['dorian', '♭3 over the sus: bluesier, the modal sus sound'],
    ['dorian-b2', 'Sus ♭9: Phrygian with a natural 6'],
    ['pent-major', 'Major pentatonic from the ♭7 (F over G7sus)'],
    ['bebop-dom', 'Mixolydian + ♮7 passing'],
  ],
  'dom#5': [
    ['whole-tone', '♯5 with a natural 9'],
    ['altered', '♯5 with ♭9 and ♯9'],
    ['augmented', 'Symmetric: two augmented triads'],
  ],
};

/** Over sus chords the pentatonic starts on the ♭7, not the root: its semis from the chord's root. */
const FROM_B7 = new Set(['sus:pent-major']);

export function chordKind(c: Chord): ChordKind {
  switch (c.type) {
    case 'maj7': return c.fifths.includes(8) ? 'maj#5' : 'maj';
    case '6': return 'maj';
    case 'm7': return 'm7';
    case 'm6': return 'm6';
    case 'mMaj7': return 'mMaj7';
    case 'm7b5': return 'm7b5';
    case 'dim7': return 'dim7';
    case 'aug': case '7#5': return 'dom#5';
    case '7': return c.third === 5 ? 'sus' : c.fifths.length === 1 && c.fifths[0] === 8 ? 'dom#5' : 'dom';
  }
}

/** What the scale must hold over this chord: semitones over its root. */
function required(c: Chord): number[] {
  const out = [c.third, c.seventh];
  // a dominant's natural 5th is free (altered, whole tone); an altered one written in the symbol is not
  if (!c.dominant || c.fifths.some((f) => f !== 7)) out.push(...c.fifths);
  const f = c.flags;
  if (f.b9) out.push(1);
  if (f.s9) out.push(3);
  if (f.s11) out.push(6);
  if (f.b13) out.push(8);
  if (f.n13) out.push(9);
  // a natural 9 wanted where the symbol has a 9 or 13 and no altered 9th
  const q = c.sym.replace(/^[A-G][b#]?/, '').replace(/\/.*$/, '');
  if (/(^|[^b#])(9|13)/.test(q) && !f.b9 && !f.s9 && !f.alt) out.push(2);
  return [...new Set(out.map((r) => mod(r, 12)))];
}

/** Does the scale (semitones over the chord's root) go with the chord? */
export function holds(semis: readonly number[], c: Chord): boolean {
  const has = (r: number) => semis.includes(mod(r, 12));
  const need = required(c);
  // 7alt: an altered 9th besides the altered 5ths
  if (c.flags.alt && !has(1) && !has(3)) return false;
  if (semis.length >= 7) return need.every(has);
  // a short set may leave a chord tone out, but not sit a half step off one it leaves out
  const tones = new Set([0, ...need]);
  return need.every((r) => has(r) || ![r - 1, r + 1].some((n) => has(n) && !tones.has(mod(n, 12))));
}

/** The scales commonly played over a chord, the first choice first. */
export function chordScales(c: Chord): ChordScaleOption[] {
  const kind = chordKind(c);
  // the blues over a dominant is a sound of its own, but not over written tensions it doesn't hold
  const plain = !Object.values(c.flags).some(Boolean);
  return BY_KIND[kind].flatMap(([id, why, loose]) => {
    const scale = scaleOver(id, kind);
    const shift = FROM_B7.has(`${kind}:${id}`) ? 10 : 0;
    return (loose && plain) || holds(scale.semis, c) ? [{ scale, why, base: id, shift }] : [];
  });
}

/** A scale as played over a chord of this kind: rotated where it starts off the root (a pentatonic from the ♭7). */
function scaleOver(id: string, kind: ChordKind): KeyScale {
  const sc = keyScale(id);
  if (!FROM_B7.has(`${kind}:${id}`)) return sc;
  // F major pentatonic over G7sus: F G A C D, read from G as 1 2 4 5 b7
  const semis = sc.semis.map((s) => mod(s + 10, 12)).sort((a, b) => a - b);
  const labels = semis.map((s) => ({ 0: '1', 2: '2', 5: '4', 7: '5', 10: 'b7' } as Record<number, string>)[s] ?? String(s));
  const degrees = labels.map((l) => +l.replace(/\D/g, ''));
  return { ...sc, id: sc.id + '@b7', name: sc.name + ' from ♭7', semis, labels, degrees, minor: false };
}

/** The scale's notes over a root, spelled on its letter degrees: D Dorian → D E F G A B C. */
export function scaleNotes(scale: Pick<KeyScale, 'semis' | 'degrees'>, root: SpelledNote): string[] {
  return scale.semis.map((s, i) => spell(root, scale.degrees[i], s));
}

/** The qualities the Monitor's reference offers as chips, by group (ASCII, as a chart writes them). */
export const CHORD_QUALITIES: { group: string; qs: string[] }[] = [
  { group: 'Major', qs: ['maj7', '6', 'maj7#11', 'maj7#5'] },
  { group: 'Minor', qs: ['m7', 'm9', 'm6', 'mMaj7', 'm7b5', 'dim7'] },
  { group: 'Dominant', qs: ['7', '9', '13', '7sus4', '7b9', '7#9', '7#11', '7b13', '7alt', '7#5', '13b9'] },
];

/** Root names for the reference's root picker, spelled as jazz charts usually spell them. */
export const ROOT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/** A symbol split into root and quality: 'Bbm7b5' → ['Bb', 'm7b5']. */
export function splitSymbol(sym: string): [string, string] {
  const m = /^([A-G](?:b|#)?)(.*)$/.exec(sym.trim());
  return m ? [m[1], m[2]] : ['C', ''];
}
