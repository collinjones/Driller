// Walking bass: the Walking tab's drills (bass). Each drill says what each note of a chord asks for: its role (the root,
// the 3rd, a chord tone, a scale step, an approach into the next chord), and where it falls (on the beats, or a
// triplet or pickup between them), so the Lines grader can grade a walking line note by note. A chord is walked bar
// by bar: a chord held over two bars is two units, each starting on its root. Pure: no DOM.
import type { Chart } from './chart';
import { bassPc, describe, type Chord } from './chords';
import type { Exercise } from './exercises';
import type { WordSpan } from './notation';
import { mod } from './notes';
import { getScale, recommendScale, scalePcs } from './scales';

/**
 * What a note asks for.
 * - R 3 4 5 6 7 9: that tone (3: the 4th on a sus chord; 6: the scale's 6th; 7: the 6th on a 6 chord); 8: the root an
 *   octave from the note before
 * - chord: any chord tone; scale: any tone of the chord's scale; step: a scale tone a half or whole step from the last note
 * - Into the next chord's root: chrom (a half step above or below), c2 (a whole step), c3 (three half steps, a
 *   chromatic run's start), dom (its 5th), lead (a half or whole step, or its 5th), enc1 then enc2 (an enclosure: one
 *   side, then a half step on the other)
 * - drop: the note before, an octave down
 * - again: the note before, again (a skip note); oct: the note before, an octave away (an octave skip)
 * - between: a chord tone between the note before and its octave; oct2: the note two before, an octave away (an octave leap through a note)
 */
export type Role = 'R' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'chord' | 'scale' | 'step'
  | 'chrom' | 'c2' | 'c3' | 'dom' | 'lead' | 'enc1' | 'enc2' | 'drop'
  | 'again' | 'oct' | 'between' | 'oct2';

export type WalkGroup = 'time' | 'patterns' | 'approach' | 'technique' | 'walk';
export const WALK_GROUPS: { id: WalkGroup; name: string; icon: string; tip: string }[] = [
  { id: 'time', name: 'Time', icon: 'metronome', tip: 'Time: simple notes, so the groove is everything' },
  { id: 'patterns', name: 'Patterns', icon: 'notes2', tip: 'Patterns: the shapes walking lines are made of, from the root up (and down)' },
  { id: 'approach', name: 'Approach', icon: 'approach', tip: 'Approach notes: the last beat of each chord leads into the next root' },
  { id: 'technique', name: 'Technique', icon: 'hand', tip: 'Technique: octaves, pickups and triplets' },
  { id: 'walk', name: 'Walk', icon: 'walk', tip: 'Walk: put it together: mixed patterns to read, or your own line by the rules' },
];

/** A unit's notes: their roles, and where each falls in beats from the unit's first beat (default: one per beat, or per step). */
export interface Shape { roles: Role[]; at?: number[] }

/** A drill's picture: its notes in a 4-beat bar as short tokens, a triplet as a group. */
export type Token = string | string[];

export interface WalkDrill {
  id: string;
  name: string;
  group: WalkGroup;
  description: string;
  /** Beats between the grid's notes: 1 quarter notes, 2 half notes (a two-feel). */
  step: 1 | 2;
  tokens: Token[];
  /** A unit's notes, given its grid notes (a bar of one chord in 4/4: 4) and its place in the chart (counted from 0). */
  shape(n: number, unit: number): Shape;
}

const fill = (n: number, r: Role): Role[] => Array<Role>(Math.max(0, n)).fill(r);
/** A pattern for a 4-beat unit, cut short for fewer beats, padded with chord tones for more. */
const pattern = (four: Role[], three: Role[], two: Role[]) => (n: number): Shape =>
  ({ roles: n >= 4 ? [...four, ...fill(n - 4, 'chord')] : n === 3 ? three : n === 2 ? two : ['R'] });
/** Like `pattern`, but a long unit's extra beats go before the last two notes (an approach stays last). */
const leading = (four: Role[], three: Role[], two: Role[]) => (n: number): Shape =>
  (n > 4 ? { roles: [...four.slice(0, 2), ...fill(n - 4, 'chord'), ...four.slice(2)] } : pattern(four, three, two)(n));
/** A triplet on the unit's last beat: the notes before it as `before`, then the triplet's three. */
const lastTriplet = (before: (k: number) => Role[], three: Role[]) => (n: number): Shape => {
  if (n < 2) return { roles: ['R'] };
  const head = before(n - 1);
  return { roles: [...head, ...three], at: [...head.map((_, i) => i), n - 1, n - 1 + 1 / 3, n - 1 + 2 / 3] };
};

const TRIP = [0, 1, 2, 3, 3 + 1 / 3, 3 + 2 / 3];
/**
 * A skip on the swung "and" of beat `k + 1` (k counted from 0, kept off the last beat): the root, chord tones up to
 * beat k's note, the skip `x` on its "and", then `y` (a chord tone, or after the note between, beat k's note an octave
 * away), chord tones, and a half step into the next root on the last beat (unless the octave lands there).
 */
export function skipShape(x: Role, k: number, n: number): Shape {
  if (n < 2) return { roles: ['R'] };
  k = Math.max(0, Math.min(k, n - 2));
  const roles: Role[] = [], at: number[] = [];
  for (let i = 0; i <= k; i++) { roles.push(i === 0 ? 'R' : 'chord'); at.push(i); }
  roles.push(x); at.push(k + 2 / 3);
  for (let i = k + 1; i < n; i++) { roles.push(x === 'between' && i === k + 1 ? 'oct2' : i === n - 1 ? 'chrom' : 'chord'); at.push(i); }
  return { roles, at };
}
/** The skip drills, the role each skips with. */
const SKIPS: Record<string, Role> = { 'walk-skip': 'again', 'walk-octskip': 'oct', 'walk-leap': 'between' };
const SKIP_MOVES: Record<string, Role> = { skip: 'again', octskip: 'oct', leap: 'between' };
/** Where a skip drill puts the skip: the "and" of beat 1, 2 or 3, or a beat by the dice each bar. */
export type SkipAt = 1 | 2 | 3 | 'each';
export const SKIP_AT: SkipAt[] = [1, 2, 3, 'each'];
/** Which beat's "and" the skip falls on in bar `unit` (0-based). */
const skipBeat = (at: SkipAt, unit: number, seed = 5): number => (at === 'each' ? hash(unit, seed) % 3 : at - 1);
const skip = (x: Role, at: SkipAt = 2) => (n: number, unit: number): Shape => skipShape(x, skipBeat(at, unit), n);
/** A skip drill's id with its beat (beat 2: the plain id). */
export const skipId = (id: string, at: SkipAt): string => (at === 2 ? id : `${id}~${at}`);
/** The skip drill and beat of an id (null: not one). */
export function parseSkipId(id: string): { id: string; at: SkipAt } | null {
  const m = /^(walk-(?:skip|octskip|leap))(?:~(1|2|3|each))?$/.exec(id);
  return m ? { id: m[1], at: m[2] === 'each' ? 'each' : m[2] ? (+m[2] as SkipAt) : 2 } : null;
}
export const isSkipDrill = (id: string): boolean => id in SKIPS;
/** Whether a mix of moves (null: all) has a skip in it. */
export const mixHasSkip = (moves: readonly string[] | null): boolean => (moves ?? MOVE_IDS).some((m) => m in SKIP_MOVES);
/** The techniques Mixed patterns draws on, bar by bar (the player picks which): each a 4-beat bar's shape. */
export const WALK_MOVES: { id: string; name: string; tokens: Token[]; shape: Shape }[] = [
  { id: 'arp', name: 'Arpeggio 1 3 5 7', tokens: ['1', '3', '5', '7'], shape: { roles: ['R', '3', '5', '7'] } },
  { id: 'updown', name: 'Up and back 1 3 5 3', tokens: ['1', '3', '5', '3'], shape: { roles: ['R', '3', '5', '3'] } },
  { id: '1235', name: '1 2 3 5', tokens: ['1', '2', '3', '5'], shape: { roles: ['R', '9', '3', '5'] } },
  { id: '1365', name: '1 3 6 5', tokens: ['1', '3', '6', '5'], shape: { roles: ['R', '3', '6', '5'] } },
  { id: 'down', name: 'Down the scale 8 7 6 5', tokens: ['8', '7', '6', '5'], shape: { roles: ['R', '7', '6', '5'] } },
  { id: 'fifths', name: 'Root, 5th, octave 1 5 8 5', tokens: ['1', '5', '8', '5'], shape: { roles: ['R', '5', 'R', '5'] } },
  { id: 'chrom', name: 'Chromatic approach 1 3 5 ½', tokens: ['1', '3', '5', '½'], shape: { roles: ['R', '3', '5', 'chrom'] } },
  { id: 'climb', name: 'Chromatic climb 1 3 4 ♯4', tokens: ['1', '3', '4', '♯4'], shape: { roles: ['R', '3', '4', 'chrom'] } },
  { id: 'step', name: 'Scale-step approach', tokens: ['R', '•', '•', 'W'], shape: { roles: ['R', 'chord', 'chord', 'c2'] } },
  { id: 'dom', name: 'Dominant approach', tokens: ['R', '•', '•', 'V'], shape: { roles: ['R', 'chord', 'chord', 'dom'] } },
  { id: 'dbl', name: 'Double chromatic', tokens: ['1', '5', '½', '½'], shape: { roles: ['R', '5', 'c2', 'chrom'] } },
  { id: 'enc', name: 'Enclosure', tokens: ['1', '3', '↕', '½'], shape: { roles: ['R', '3', 'enc1', 'enc2'] } },
  { id: 'drop', name: 'Octave-drop triplet', tokens: ['R', '•', '•', ['•', '↓8', '½']], shape: { roles: ['R', 'chord', 'chord', 'chord', 'drop', 'chrom'], at: TRIP } },
  { id: 'skip', name: 'Skip note', tokens: ['R', ['•', '='], '•', '½'], shape: skipShape('again', 1, 4) },
  { id: 'octskip', name: 'Octave skip', tokens: ['R', ['•', '8'], '•', '½'], shape: skipShape('oct', 1, 4) },
  { id: 'leap', name: 'Octave leap through a note', tokens: ['R', ['•', '•'], '8', '½'], shape: skipShape('between', 1, 4) },
  { id: 'run', name: 'Chromatic triplet run-in', tokens: ['R', '•', '•', ['½', '½', '½']], shape: { roles: ['R', 'chord', 'chord', 'c3', 'c2', 'chrom'], at: TRIP } },
];
const MOVE_IDS = WALK_MOVES.map((m) => m.id);
/** A move's word (its approach's if it has one, else its shape's): the colour its chip and band share. */
export const moveWord = (id: string): string => {
  const m = WALK_MOVES.find((x) => x.id === id)!;
  const ws = unitWords(m.shape.roles, m.shape.at);
  return ws[ws.length - 1]?.word ?? '';
};
/** A small, fixed hash: the same unit (and dice) gets the same pattern every time. */
const hash = (unit: number, seed: number) => Math.imul((unit + 1) ^ Math.imul(seed, 0x9e3779b1), 2654435761) >>> 8;

/** A move's 4-beat shape fitted to a unit of `n` beats: padded before its last beat (a triplet move: a plain approach). */
function fitShape(sh: Shape, n: number): Shape {
  if (n === 4) return sh;
  if (n === 3) return { roles: ['R', '3', 'chrom'] };
  if (n === 2) return { roles: ['R', 'chrom'] };
  if (n < 2) return { roles: ['R'] };
  if (sh.at) return { roles: ['R', ...fill(n - 2, 'chord'), 'chrom'] };
  return { roles: [...sh.roles.slice(0, 3), ...fill(n - 4, 'chord'), sh.roles[3]] };
}

/** Mixed patterns' id for a mix of moves, a roll of the dice and where its skips fall ('walk-mix' alone: every move, the first roll, skips by the dice). */
export const mixId = (moves: readonly string[] | null, seed: number, skipAt: SkipAt = 'each'): string =>
  !moves && seed === 1 && skipAt === 'each' ? 'walk-mix' : `walk-mix~${(moves ?? MOVE_IDS).join('.')}~${seed}${skipAt === 'each' ? '' : '~' + skipAt}`;
/** The moves and dice of a Mixed patterns id (null: not one). */
export function parseMixId(id: string): { moves: string[]; seed: number; skipAt: SkipAt } | null {
  if (id === 'walk-mix') return { moves: MOVE_IDS, seed: 1, skipAt: 'each' };
  const m = /^walk-mix~([\w.]*)~(\d+)(?:~([123]))?$/.exec(id);
  if (!m) return null;
  const moves = m[1].split('.').filter((x) => MOVE_IDS.includes(x));
  return { moves: moves.length ? moves : MOVE_IDS, seed: +m[2], skipAt: m[3] ? (+m[3] as SkipAt) : 'each' };
}

/** Mixed patterns: each bar one of `moves`, by the dice, never the same twice running where there's a choice. */
function mixShape(moves: readonly string[], seed: number, skipAt: SkipAt = 'each') {
  const list = WALK_MOVES.filter((m) => moves.includes(m.id));
  const L = list.length, picks: number[] = [];
  const at = (unit: number) => {
    while (picks.length <= unit) {
      const k = picks.length;
      let i = hash(k, seed) % L;
      if (L > 1 && k > 0 && i === picks[k - 1]) i = (i + 1 + (hash(k, seed + 7) % (L - 1))) % L;
      picks.push(i);
    }
    return picks[unit];
  };
  return (n: number, unit: number): Shape => {
    const m = list[at(unit)];
    return SKIP_MOVES[m.id] ? skipShape(SKIP_MOVES[m.id], skipBeat(skipAt, unit, seed + 13), n) : fitShape(m.shape, n);
  };
}

export const WALK_DRILLS: WalkDrill[] = [
  // ---------------------------------------------------------------- time
  {
    id: 'walk-roots', name: 'Roots', group: 'time', step: 1, tokens: ['R', 'R', 'R', 'R'],
    description: 'The root of the chord on every beat: four even quarter notes a bar. Lock in with the ride cymbal; the notes are easy so the time can be everything.',
    shape: (n) => ({ roles: fill(n, 'R') }),
  },
  {
    id: 'walk-two', name: 'Two-feel', group: 'time', step: 2, tokens: ['R', '–', '5', '–'],
    description: 'Half notes on beats 1 and 3: the root, then the 5th. A chord lasting two beats gets its root alone.',
    shape: (n) => ({ roles: n >= 2 ? ['R', '5', ...fill(n - 2, 'chord')] : ['R'] }),
  },
  {
    id: 'walk-ct', name: 'Chord tones', group: 'time', step: 1, tokens: ['R', '•', '•', '•'],
    description: 'The root on the first beat of each chord, then any chord tone (R 3 5 7), in any order or octave.',
    shape: (n) => ({ roles: ['R', ...fill(n - 1, 'chord')] }),
  },
  // ---------------------------------------------------------------- patterns
  {
    id: 'walk-1357', name: 'Arpeggio up', group: 'patterns', step: 1, tokens: ['1', '3', '5', '7'],
    description: 'Up the chord: root, 3rd, 5th, 7th (the 6th on a 6 chord). Two beats: root and 5th. Learn where each chord tone sits from the root.',
    shape: pattern(['R', '3', '5', '7'], ['R', '3', '5'], ['R', '5']),
  },
  {
    id: 'walk-1353', name: 'Up and back', group: 'patterns', step: 1, tokens: ['1', '3', '5', '3'],
    description: 'Root, 3rd, 5th, back to the 3rd. Two beats: root and 5th.',
    shape: pattern(['R', '3', '5', '3'], ['R', '3', '5'], ['R', '5']),
  },
  {
    id: 'walk-1235', name: '1 2 3 5', group: 'patterns', step: 1, tokens: ['1', '2', '3', '5'],
    description: 'Root, 9th (the 2nd), 3rd, 5th: the classic bass pattern, a step then a skip. Two beats: root and 3rd.',
    shape: pattern(['R', '9', '3', '5'], ['R', '9', '3'], ['R', '3']),
  },
  {
    id: 'walk-1365', name: '1 3 6 5', group: 'patterns', step: 1, tokens: ['1', '3', '6', '5'],
    description: 'Root, 3rd, up to the 6th, back down a step to the 5th: a turn around the top of the chord. Two beats: root and 3rd.',
    shape: pattern(['R', '3', '6', '5'], ['R', '3', '5'], ['R', '3']),
  },
  {
    id: 'walk-8765', name: 'Down the scale', group: 'patterns', step: 1, tokens: ['8', '7', '6', '5'],
    description: 'From the root down: 7th, 6th, 5th. Start the root high enough to come down from. Two beats: root and 7th.',
    shape: pattern(['R', '7', '6', '5'], ['R', '7', '5'], ['R', '7']),
  },
  {
    id: 'walk-1585', name: 'Root, 5th, octave', group: 'patterns', step: 1, tokens: ['1', '5', '8', '5'],
    description: 'Root, 5th, the root an octave up (or the octave you like), 5th: the open sound of the bass\'s own shape. Two beats: root and 5th.',
    shape: pattern(['R', '5', 'R', '5'], ['R', '5', 'R'], ['R', '5']),
  },
  // ---------------------------------------------------------------- approach
  {
    id: 'walk-135a', name: '1 3 5 + approach', group: 'approach', step: 1, tokens: ['1', '3', '5', '½'],
    description: 'Root, 3rd, 5th, then a half step into the next root (above or below), resolving by that half step. The first walking line most bassists learn.',
    shape: leading(['R', '3', '5', 'chrom'], ['R', '3', 'chrom'], ['R', 'chrom']),
  },
  {
    id: 'walk-chrom', name: 'Chromatic approach', group: 'approach', step: 1, tokens: ['R', '•', '•', '½'],
    description: 'Root on 1, any chord tones, and on the last beat of the chord a half step above or below the next root, resolving into it by that half step.',
    shape: leading(['R', 'chord', 'chord', 'chrom'], ['R', 'chord', 'chrom'], ['R', 'chrom']),
  },
  {
    id: 'walk-134', name: '1 3 4 ♯4', group: 'approach', step: 1, tokens: ['1', '3', '4', '♯4'],
    description: 'Root, 3rd, 4th, then a half step into the next root. Into a chord a 4th up (ii–V, V–I) that half step above is the ♯4: D F G G♯ into G7, climbing chromatically. Elsewhere it\'s a half step above or below the next root.',
    shape: leading(['R', '3', '4', 'chrom'], ['R', '3', 'chrom'], ['R', 'chrom']),
  },
  {
    id: 'walk-whole', name: 'Scale-step approach', group: 'approach', step: 1, tokens: ['R', '•', '•', 'W'],
    description: 'Root on 1, chord tones, and on the last beat a whole step above or below the next root, resolving by that step.',
    shape: leading(['R', 'chord', 'chord', 'c2'], ['R', 'chord', 'c2'], ['R', 'c2']),
  },
  {
    id: 'walk-dom', name: 'Dominant approach', group: 'approach', step: 1, tokens: ['R', '•', '•', 'V'],
    description: 'Root on 1, chord tones, and on the last beat the 5th of the next chord, falling a 5th or rising a 4th into its root.',
    shape: leading(['R', 'chord', 'chord', 'dom'], ['R', 'chord', 'dom'], ['R', 'dom']),
  },
  {
    id: 'walk-dbl', name: 'Double chromatic', group: 'approach', step: 1, tokens: ['1', '5', '½', '½'],
    description: 'Root, 5th, then two half steps into the next root from one side: A A♭ into G, or F F♯ into G.',
    shape: leading(['R', '5', 'c2', 'chrom'], ['R', 'c2', 'chrom'], ['R', 'chrom']),
  },
  {
    id: 'walk-enc', name: 'Enclosure', group: 'approach', step: 1, tokens: ['1', '3', '↕', '½'],
    description: 'Root, 3rd, then surround the next root: a note above it (or below), then a half step on the other side, then the root. A♭ F♯ into G, or A F♯.',
    shape: leading(['R', '3', 'enc1', 'enc2'], ['R', 'enc1', 'enc2'], ['R', 'chrom']),
  },
  // ---------------------------------------------------------------- technique
  {
    id: 'walk-octaves', name: 'Octaves', group: 'technique', step: 1, tokens: ['R', '8', 'R', '8'],
    description: 'The root, then the root an octave away, back and forth on every beat: shift cleanly and keep each note full length.',
    shape: (n) => ({ roles: ['R', ...fill(n - 1, '8')] }),
  },
  {
    id: 'walk-pickup', name: 'Two-feel with pickup', group: 'technique', step: 2, tokens: ['R', '–', '5', '·½'],
    description: 'A two-feel with a swung eighth pickup: root on 1, 5th on 3, and on the "and" of 4 a half step into the next root.',
    shape: (n) => (n >= 2 ? { roles: ['R', '5', 'chrom', ...fill(n - 2, 'chord')], at: [0, 2, 3 + 2 / 3, ...Array.from({ length: n - 2 }, (_, i) => 4 + 2 * i)] } : { roles: ['R'] }),
  },
  {
    id: 'walk-drop', name: 'Octave-drop triplet', group: 'technique', step: 1, tokens: ['R', '•', '•', ['•', '↓8', '½']],
    description: 'Root, chord tones, and on the last beat a triplet: a chord tone, the same note an octave down, then a half step into the next root. Rake it with one finger or alternate; keep it even.',
    shape: lastTriplet((k) => ['R', ...fill(k - 1, 'chord')], ['chord', 'drop', 'chrom']),
  },
  {
    id: 'walk-run', name: 'Chromatic triplet run-in', group: 'technique', step: 1, tokens: ['R', '•', '•', ['½', '½', '½']],
    description: 'Root, chord tones, and on the last beat a triplet running chromatically into the next root: B♭ A A♭ into G, or E F F♯.',
    shape: lastTriplet((k) => ['R', ...fill(k - 1, 'chord')], ['c3', 'c2', 'chrom']),
  },
  {
    id: 'walk-skip', name: 'Skip note', group: 'technique', step: 1, tokens: ['R', ['•', '='], '•', '½'],
    description: 'The skip note: beat 2\'s note again on its swung "and", a ghost of a kick in the line. Root, a chord tone on 2 and again on the "and", a chord tone on 3, a half step into the next root.',
    shape: skip('again'),
  },
  {
    id: 'walk-octskip', name: 'Octave skip', group: 'technique', step: 1, tokens: ['R', ['•', '8'], '•', '½'],
    description: 'A skip an octave away: beat 2\'s note, then the same note an octave up or down on its swung "and", then on through a chord tone into a half-step approach.',
    shape: skip('oct'),
  },
  {
    id: 'walk-leap', name: 'Octave leap through a note', group: 'technique', step: 1, tokens: ['R', ['•', '•'], '8', '½'],
    description: 'Octave displacement with a note between: beat 2\'s note, a chord tone on its swung "and" between it and its octave, then beat 2\'s note an octave away on 3, and a half step into the next root.',
    shape: skip('between'),
  },
  // ---------------------------------------------------------------- walk
  {
    id: 'walk-mix', name: 'Mixed patterns', group: 'walk', step: 1, tokens: ['?', '?', '?', '?'],
    description: 'Everything together: each bar takes one of the patterns (arpeggios, 1 2 3 5, 1 3 6 5, approaches, enclosures, double chromatics, triplets). Read the line on the staff and play it; each note is graded by what it does.',
    shape: mixShape(MOVE_IDS, 1),
  },
  {
    id: 'walk-scale', name: 'Scale walk', group: 'walk', step: 1, tokens: ['R', '~', '~', '→'],
    description: 'Root on 1, then step through the chord\'s scale (a half or whole step at a time), and on the last beat a step into the next root.',
    shape: leading(['R', 'step', 'step', 'lead'], ['R', 'step', 'lead'], ['R', 'lead']),
  },
  {
    id: 'walk-free', name: 'Free walk', group: 'walk', step: 1, tokens: ['R', '~', '~', '→'],
    description: 'Your own line: the root on each chord\'s first beat, tones of its scale between, and the last beat leading into the next root by a half step, a whole step, or from its 5th.',
    shape: leading(['R', 'scale', 'scale', 'lead'], ['R', 'scale', 'lead'], ['R', 'lead']),
  },
];

const BY_ID = new Map(WALK_DRILLS.map((d) => [d.id, d]));
export const isWalkDrill = (id: string): boolean => BY_ID.has(id) || parseMixId(id) !== null || parseSkipId(id) !== null;
export function getWalkDrill(id: string): WalkDrill {
  let d = BY_ID.get(id);
  const sk = d ? null : parseSkipId(id);
  if (sk) {
    d = { ...BY_ID.get(sk.id)!, id, shape: skip(SKIPS[sk.id], sk.at) };
    BY_ID.set(id, d);
  }
  if (!d) {
    const mix = parseMixId(id);
    if (!mix) throw new Error('Unknown walking drill ' + id);
    d = { ...BY_ID.get('walk-mix')!, id, shape: mixShape(mix.moves, mix.seed, mix.skipAt) };
    BY_ID.set(id, d);
  }
  return d;
}

/** Where a slot falls: its chord's unit (the chord within one bar), its place in it, and the chord after it. */
export interface WalkCtx {
  chord: Chord;
  next: Chord;
  /** The slot's place in its unit (0 = the unit's first) and the unit's notes. */
  idx: number;
  count: number;
}

/** One unit: the chord within a bar, its notes (chart-local beats) and their roles, and the techniques in it. */
interface Unit { chord: Chord; next: Chord; beats: number[]; roles: Role[]; words: WalkWord[] }

/** A technique in a unit: its word (the score's band colour), its tag, its notes (unit indices), and whether it leads into the next note. */
export interface WalkWord { word: string; label: string; from: number; to: number; lead: boolean }

/** Each walking word in full, for its hover on the score and its chip. */
export const WALK_WORDS: Record<string, string> = {
  arpeggio: 'Arpeggio: up (and back) the chord', digital: '1 2 3 5: a step, then skips', sixth: '1 3 6 5: a turn around the 6th',
  descending: 'Down the scale from the root', fifths: 'Root, 5th, octave', octaves: 'Octaves', chromatic: 'Chromatic approach: a half step (or two) into the next root',
  climb: 'Chromatic climb: 3 4 ♯4 into the root a 4th up', step: 'Scale-step approach: a whole step into the next root',
  dominant: 'Dominant approach: the next chord\'s 5th', enclosure: 'Enclosure: one side of the next root, then the other',
  triplets: 'Octave-drop triplet', run: 'Chromatic triplet run-in',
  skip: 'Skip note: the note again on the swung "and"', octskip: 'Octave skip: the note again an octave away, on the "and"',
  leap: 'Octave leap through a note: the note, one between, then the note an octave away',
};

/** The shapes a unit's notes before its approach can make, and their words. */
const BODY: Record<string, [string, string]> = {
  'R,3,5,7': ['arpeggio', '1 3 5 7'], 'R,3,5,3': ['arpeggio', '1 3 5 3'], 'R,3,5': ['arpeggio', '1 3 5'],
  'R,9,3,5': ['digital', '1 2 3 5'], 'R,9,3': ['digital', '1 2 3'], 'R,3,6,5': ['sixth', '1 3 6 5'],
  'R,7,6,5': ['descending', '8 7 6 5'], 'R,7,5': ['descending', '8 7 5'], 'R,5,R,5': ['fifths', '1 5 8 5'], 'R,5,R': ['fifths', '1 5 8'],
  'R,8,8,8': ['octaves', 'octaves'], 'R,8,8': ['octaves', 'octaves'],
};

/**
 * The techniques a unit's roles make, read off the roles alone (so every drill's line is labelled, and every mix):
 * its approach into the next chord (an enclosure, a double chromatic, a chromatic climb 3 4 ♯4, a triplet, a half or
 * whole step, the 5th), and the shape before it (an arpeggio, 1 2 3 5, 1 3 6 5…). Pure.
 */
export function unitWords(roles: readonly Role[], at?: readonly number[]): WalkWord[] {
  const n = roles.length, last = roles[n - 1];
  const trip = at ? at.map((b, i) => (b % 1 > 1e-6 ? i : -1)).filter((i) => i >= 0) : [];
  let tail: WalkWord | null = null;
  const lead = (word: string, label: string, from: number): WalkWord => ({ word, label, from, to: n - 1, lead: true });
  if (trip.length >= 2) {
    const from = trip[0] - 1; // the beat the triplet starts on
    tail = roles[trip[0]] === 'drop' ? lead('triplets', 'octave drop', from) : lead('run', 'triplet run-in', from);
  } else if (last === 'enc2') tail = lead('enclosure', 'enclosure', n - 2);
  else if (last === 'chrom' && roles[n - 2] === 'c2') tail = lead('chromatic', 'double chromatic', n - 2);
  else if (last === 'chrom' && roles[n - 2] === '4' && roles[n - 3] === '3') tail = lead('climb', '3 4 ♯4', n - 3);
  else if (last === 'chrom') tail = lead('chromatic', at && at[n - 1] % 1 ? '½ pickup' : '½ approach', n - 1);
  else if (last === 'c2') tail = lead('step', 'step in', n - 1);
  else if (last === 'dom') tail = lead('dominant', 'V approach', n - 1);
  const out: WalkWord[] = [];
  // a skip: beat 2's note and what it skips to (the octave leap: through the note between)
  const sk = roles.findIndex((r) => r === 'again' || r === 'oct' || r === 'between');
  if (sk > 0) {
    const [word, label] = roles[sk] === 'again' ? ['skip', 'skip note'] : roles[sk] === 'oct' ? ['octskip', 'octave skip'] : ['leap', 'octave leap'];
    out.push({ word, label, from: sk - 1, to: roles[sk] === 'between' ? sk + 1 : sk, lead: false });
    if (tail) out.push(tail);
    return out;
  }
  const bodyEnd = tail ? tail.from : n;
  const sig = roles.slice(0, bodyEnd).join();
  const body = BODY[sig];
  if (body) out.push({ word: body[0], label: body[1], from: 0, to: bodyEnd - 1, lead: false });
  if (tail) out.push(tail);
  return out;
}
interface Laid { slots: number[]; at: Map<number, { u: Unit; idx: number; k: number }>; units: WalkPhrase[] }

/** A phrase of a walking line, as the chart's ribbon shows it: a chord within one bar, its notes and its techniques. */
export interface WalkPhrase {
  /** The bar (chart index), and the chart-local beats it spans. */
  bar: number;
  start: number;
  beats: number;
  /** Its notes: slot indices in the chorus (as `walkSlots` counts them). */
  first: number;
  last: number;
  chord: Chord;
  next: Chord;
  words: WalkWord[];
}

const key = (beat: number) => Math.round(beat * 48);
const cache = new WeakMap<Chart, Map<string, Laid>>();

/** A drill laid out over a chart: every note's beat (chart-local, in order) and its unit. */
function layout(chart: Chart, d: WalkDrill): Laid {
  let byDrill = cache.get(chart);
  if (!byDrill) cache.set(chart, (byDrill = new Map()));
  const hit = byDrill.get(d.id);
  if (hit) return hit;
  const slots: number[] = [];
  const at = new Map<number, { u: Unit; idx: number; k: number }>();
  const units: WalkPhrase[] = [];
  let unit = 0;
  for (const bar of chart.bars) {
    const end = bar.startBeat + bar.beats;
    // the bar's grid notes, grouped by the chord they fall in
    const groups: number[][] = [];
    let seg = -1;
    for (let k = 0; k < bar.beats - 1e-9; k += d.step) {
      const b = bar.startBeat + k, s = chart.segAt(b);
      if (s.index !== seg) { groups.push([]); seg = s.index; }
      groups[groups.length - 1].push(b);
    }
    groups.forEach((g, gi) => {
      const s = chart.segAt(g[0]);
      const stop = gi + 1 < groups.length ? groups[gi + 1][0] : end;
      const sh = d.shape(g.length, unit++);
      const beats = sh.at ? sh.at.map((o) => g[0] + o).filter((b) => b < stop - 1e-9) : g;
      const roles = sh.roles.slice(0, beats.length);
      const u: Unit = { chord: s.chord, next: chart.segAt(Math.min(s.startBeat + s.beats, stop)).chord, beats, roles, words: unitWords(roles, sh.at?.slice(0, beats.length)) };
      units.push({ bar: bar.index, start: g[0], beats: stop - g[0], first: slots.length, last: slots.length + beats.length - 1, chord: u.chord, next: u.next, words: u.words });
      beats.forEach((b, idx) => { at.set(key(b), { u, idx, k: slots.length }); slots.push(b); });
    });
  }
  const laid = { slots, at, units };
  byDrill.set(d.id, laid);
  return laid;
}

/**
 * The techniques in notes `from`..`to` of a drill's line (counted through the choruses, as the grader and the score
 * count them), as the score bands them: an approach with the note it leads into.
 */
export function walkWordSpans(chart: Chart, d: WalkDrill, from: number, to: number): WordSpan[] {
  const l = layout(chart, d), per = l.slots.length, out: WordSpan[] = [];
  const done = new Set<number>();
  for (let s = Math.max(0, from); s <= to; s++) {
    const e = l.at.get(key(l.slots[mod(s, per)]))!;
    const s0 = s - e.idx;
    if (done.has(s0)) continue;
    done.add(s0);
    for (const w of e.u.words) {
      const first = Math.max(from, s0 + w.from), last = Math.min(to, s0 + w.to + (w.lead ? 1 : 0));
      if (first <= last) out.push({ word: w.word, label: w.label, first, last, ...(w.lead && { target: last === s0 + w.to + 1 }) });
    }
  }
  return out;
}

/** A drill's line over a chart as phrases: each chord within a bar, its notes and the techniques in it. */
export const walkPhrases = (chart: Chart, d: WalkDrill): readonly WalkPhrase[] => layout(chart, d).units;

/** The chart-local beats a drill's notes fall on, in order (a triplet's or a pickup's too). */
export const walkSlots = (chart: Chart, d: WalkDrill): number[] => layout(chart, d).slots;

/** The note at chart-local `beat` (one of `walkSlots`), or the one before it. */
function slotAt(chart: Chart, d: WalkDrill, beat: number) {
  const l = layout(chart, d), b = mod(beat, chart.totalBeats);
  const exact = l.at.get(key(b));
  if (exact) return exact;
  let k = 0;
  while (k + 1 < l.slots.length && l.slots[k + 1] <= b + 1e-9) k++;
  return l.at.get(key(l.slots[k]))!;
}

/** The context of the note at chart-local `beat`: of a drill, or of a plain grid every `step` beats. */
export function walkCtx(chart: Chart, beat: number, d: WalkDrill | 1 | 2): WalkCtx {
  const drill: WalkDrill = typeof d === 'number' ? { ...WALK_DRILLS[0], id: '~grid' + d, step: d, shape: (n) => ({ roles: fill(n, 'chord') }) } : d;
  const { u, idx } = slotAt(chart, drill, beat);
  return { chord: u.chord, next: u.next, idx, count: u.beats.length };
}

/** How a note must move from the one before. */
export type Move = 'step' | 'half' | 'cross' | 'octave' | 'drop' | 'same' | 'oct2' | 'resolve';

export interface WalkTarget {
  role: Role;
  /** The pitch classes that count. */
  pcs: number[];
  /** What's asked, in words (ASCII accidentals). */
  want: string;
  move?: Move;
  /** Roles leading into the next chord: that chord. */
  next?: Chord;
  /** The role of the note after it in its unit (the auto line looks ahead: a high note before a drop). */
  then?: Role;
}

const pcOf = (c: Chord, semis: number) => mod(c.root.pc + semis, 12);
/** The note the bass lands on for a chord: its root, or a slash chord's bass (Emaj7/D#: D#), spelled as written. */
const rootName = (c: Chord) => c.bass?.name ?? describe(c.root.pc, c).name;
/** "the root (E)", or on a slash chord "the bass note (D#)". */
const rootWords = (c: Chord) => `${c.bass ? 'the bass note' : 'the root'} (${rootName(c)})`;
/** The chord's scale, as the chart would suggest it (a slash chord's holding its bass), with its chord tones and bass (always). */
export const walkScalePcs = (c: Chord, next?: Chord): number[] =>
  [...new Set([...scalePcs(getScale(recommendScale(c, { next })), c), ...c.tonePcs, bassPc(c)])];

const ALL = Array.from({ length: 12 }, (_, i) => i);
/** Roles that lead into the next chord: the note after one, at the next unit's start, resolves into the root. */
const LEADS: ReadonlySet<Role> = new Set(['chrom', 'c2', 'c3', 'dom', 'lead', 'enc2']);

/** What the role asks of a slot. */
export function walkTarget(role: Role, ctx: Pick<WalkCtx, 'chord' | 'next'>): WalkTarget {
  const { chord: c, next } = ctx;
  const nr = bassPc(next);
  const into = `${next.sym}'s ${next.bass ? 'bass note' : 'root'} (${rootName(next)})`;
  const around = (...ds: number[]) => [...new Set(ds.flatMap((x) => [mod(nr - x, 12), mod(nr + x, 12)]))];
  switch (role) {
    case 'R': return { role, pcs: [bassPc(c)], want: rootWords(c) };
    case '3': return { role, pcs: [pcOf(c, c.third)], want: c.third === 5 ? 'the 4th' : 'the 3rd' };
    case '4': return { role, pcs: [pcOf(c, 5)], want: 'the 4th' };
    case '5': return { role, pcs: c.fifths.map((f) => pcOf(c, f)), want: 'the 5th' };
    case '6': {
      const sc = walkScalePcs(c, next);
      return { role, pcs: [pcOf(c, sc.includes(pcOf(c, 9)) ? 9 : 8)], want: 'the 6th' };
    }
    case '7': return { role, pcs: [pcOf(c, c.seventh)], want: c.isSixth ? 'the 6th' : 'the 7th' };
    case '8': return { role, pcs: [bassPc(c)], want: `${rootWords(c)} an octave from the last`, move: 'octave' };
    case '9': return { role, pcs: [pcOf(c, c.ninth)], want: 'the 9th (the 2nd)' };
    case 'chord': return { role, pcs: [...new Set([...c.tonePcs, bassPc(c)])], want: 'a chord tone' };
    case 'scale': return { role, pcs: walkScalePcs(c, next), want: 'a tone of its scale' };
    case 'step': return { role, pcs: walkScalePcs(c, next), want: 'a scale tone a step from the last note', move: 'step' };
    case 'drop': return { role, pcs: ALL, want: 'the note before, an octave down', move: 'drop' };
    case 'again': return { role, pcs: ALL, want: 'the note before, again', move: 'same' };
    case 'oct': return { role, pcs: ALL, want: 'the note before, an octave up or down', move: 'octave' };
    case 'between': return { role, pcs: [...new Set([...c.tonePcs, bassPc(c)])], want: 'a chord tone, between the note before and its octave' };
    case 'oct2': return { role, pcs: ALL, want: 'the note two before, an octave away', move: 'oct2' };
    case 'chrom': return { role, next, pcs: around(1), want: `a half step above or below ${into}` };
    case 'c2': return { role, next, pcs: around(2), want: `a whole step above or below ${into}` };
    case 'c3': return { role, next, pcs: around(3), want: `three half steps above or below ${into}` };
    case 'dom': return { role, next, pcs: [mod(nr + 7, 12)], want: `the 5th of ${next.sym}` };
    case 'lead': return { role, next, pcs: [...around(1, 2), mod(nr + 7, 12)], want: `a step into ${into}, or its 5th` };
    case 'enc1': return { role, next, pcs: around(1, 2), want: `a half or whole step above or below ${into}, to enclose it` };
    case 'enc2': return { role, next, pcs: around(1), want: `a half step on the other side of ${into}`, move: 'cross' };
  }
}

/** An approach note in words, from where it leads (ASCII accidentals): "a half step below G (G7)", "the 5th of G7". */
export function approachWords(midi: number, next: Chord): string {
  const up = mod(bassPc(next) - midi, 12); // semitones up to the root (a slash chord's bass)
  const root = `${rootName(next)} (${next.sym})`;
  if (up === 5) return `the 5th of ${next.sym}`;
  const side = up <= 6 ? 'below' : 'above', d = Math.min(up, 12 - up);
  return d === 1 ? `a half step ${side} ${root}` : d === 2 ? `a whole step ${side} ${root}` : d === 3 ? `three half steps ${side} ${root}` : `leading into ${root}`;
}

/** The target of the note at chart-local `beat` for a walking drill: its role, and how it must move. */
export function walkTargetAt(drill: WalkDrill, chart: Chart, beat: number): WalkTarget {
  const { u, idx, k } = slotAt(chart, drill, beat);
  const role = u.roles[Math.min(idx, u.roles.length - 1)];
  const t: WalkTarget = { ...walkTarget(role, u), ...(u.roles[idx + 1] && { then: u.roles[idx + 1] }) };
  const prevRole = idx > 0 ? u.roles[idx - 1] : null;
  // a chromatic run: each note a half step on from the one before
  if ((role === 'c2' && prevRole === 'c3') || (role === 'chrom' && prevRole === 'c2')) return { ...t, move: 'half' };
  if (idx > 0 || t.move) return t;
  // a unit's first note after an approach: resolve it
  const l = layout(chart, drill), before = l.at.get(key(l.slots[mod(k - 1, l.slots.length)]))!;
  return LEADS.has(before.u.roles[before.idx]) ? { ...t, move: 'resolve' } : t;
}

export interface MoveCheck {
  ok: boolean;
  why: Move;
  prev: number;
  /** The notes that would have moved right. */
  nearest: number[];
  distance: number;
  moved: number;
}

/**
 * Did the note move as asked from the one before? A step: a half or whole step (a repeated note isn't one); half: a
 * half step; cross: to the other side of the note between (2 or 3 semitones); octave: 12 either way; drop: 12 down;
 * same: the note again; oct2: 12 either way from the note two before (`prev2`).
 * Resolving: from a half or whole step away, by that step; from the 5th (or 4th), by a 4th or 5th; from anywhere
 * else, anyhow. Every move but resolving names the same notes whatever was played (`nearest`: the hint).
 */
export function checkMove(move: Move, prev: number, midi: number, pcs: number[], prev2?: number | null): MoveCheck {
  const moved = Math.abs(midi - prev);
  const near = (ds: number[], dirs = [-1, 1], from = prev) => {
    const out: number[] = [];
    for (const d of ds) for (const s of dirs) { const n = from + s * d; if (pcs.includes(mod(n, 12)) && !out.includes(n)) out.push(n); }
    return out.sort((a, b) => a - b);
  };
  const by = (ds: number[], dirs?: number[], from?: number): MoveCheck => {
    const nearest = near(ds, dirs, from);
    return { ok: !nearest.length || nearest.includes(midi), why: move, prev, nearest, distance: ds[0], moved };
  };
  if (move === 'step') return by([1, 2]);
  if (move === 'half') return by([1]);
  if (move === 'cross') return by([2, 3]);
  if (move === 'octave') return by([12]);
  if (move === 'drop') return by([12], [-1]);
  if (move === 'same') return by([0]);
  if (move === 'oct2') return prev2 == null ? { ok: true, why: move, prev, nearest: [], distance: 12, moved } : by([12], undefined, prev2);
  const gap = Math.min(mod(midi - prev, 12), mod(prev - midi, 12));
  const ds = gap <= 2 ? [gap] : gap === 5 ? [5, 7] : [];
  if (!ds.length) return { ok: true, why: move, prev, nearest: [], distance: moved, moved };
  return { ok: ds.includes(moved), why: move, prev, nearest: near(ds), distance: ds[0], moved };
}

/** A walking drill as a Lines exercise: its notes' beats and targets come from the chart (`slotBeats`, `targetsAt`). */
export function walkExercise(d: WalkDrill): Exercise {
  return {
    id: d.id, name: d.name, description: d.description, step: d.step, voiceLead: false,
    targetPcs: (c) => c.tonePcs,
    targetsAt: (chart, beat) => walkTargetAt(d, chart, beat),
    slotBeats: (chart) => walkSlots(chart, d),
  };
}
