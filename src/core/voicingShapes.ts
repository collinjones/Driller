// Voicing vocabularies: the shapes each comping style uses over a chord, and which colours suit where it goes.
// A shape lists rels (semitones above the chord root, 0..11) from the bottom note up; each note sits above the
// one before it, less than an octave higher.
import type { Chord } from './chords';
import { mod, spell } from './notes';

export interface Shape {
  /** Shown to the player: "A", "drop 2", "4ths"… ('' = an unnamed inversion). */
  name: string;
  rels: number[];
  /** The textbook colour choice; the others are fine but not suggested first. */
  primary: boolean;
  /** Colour cost when it isn't 0 (primary) or 1: an occasional choice costs more. */
  odd?: number;
  /**
   * Extra octaves between each note and the next (one per step; R·10 is the 3rd an octave above R·3). When set,
   * the shape's intervals are exact; otherwise any spacing within the drill's span matches.
   */
  gaps?: number[];
  /** A shape that breaks one of the drill's preference rules, allowed under a looser strictness (see voicings' Bend). */
  bend?: 'root' | 'shape' | 'alter';
  /** What bending costs, in semitones of movement it must save (added to the shape's sound cost). */
  penalty?: number;
}

/** A dominant with no tensions written: the player picks the colours (natural or altered). */
export function plainDominant(c: Chord): boolean {
  return c.type === '7' && c.third === 4 && c.fifths.length === 1 && c.fifths[0] === 7 && !Object.values(c.flags).some(Boolean);
}

/** The colour tones for the 9th slot and the 5th/13th slot of a rootless voicing; the first of each is the usual one. */
export function rootlessColors(c: Chord): { ninths: number[]; fifths: number[] } {
  switch (c.type) {
    // a written 11, #11 or 13 takes the 5th's place (Am11: C D G B; Cmaj7#11: E F# B D; Am13: C F# G B)
    case 'maj7': return { ninths: [2], fifths: c.fifths.includes(8) ? [8] : c.flags.s11 ? [6, 7, 9] : [7, 9] };
    case 'mMaj7': return { ninths: [2], fifths: [7, 9] };
    case 'm7': return { ninths: [2], fifths: [...(c.flags.n11 ? [5] : []), ...(c.flags.n13 ? [9] : []), 7] };
    case '6': case 'm6': return { ninths: [2], fifths: [7] };
    // the 11 is the half-diminished chord's tension: every voicing holds it (b3 11 b5 b7, Bm7b5: D E F A)
    case 'm7b5': return { ninths: [c.no11 ? 0 : 5], fifths: [6] };
    case 'dim7': return { ninths: [0], fifths: [6] };
    case 'aug': return { ninths: [2], fifths: [8] };
    case '7':
    case '7#5': {
      const f = c.flags;
      if (c.third === 5) return { ninths: [2], fifths: [7, 9] }; // sus: 4 5 b7 9
      if (f.alt) return { ninths: [3, 1], fifths: [8] }; // 3 b13 b7 #9
      // nothing written: 9 and 13 first, but the altered colours are the player's choice too
      if (plainDominant(c)) return { ninths: [2, 1, 3], fifths: [9, 7, 8] };
      const flagged = [f.b9 ? 1 : -1, f.s9 ? 3 : -1].filter((x) => x >= 0);
      const ninths = flagged.length ? flagged : [2];
      const fifths = f.b13 || c.fifths.includes(8) ? [8] : f.b9 ? [8, 9, 7] : [9, 7];
      if (f.s11) fifths.push(6);
      return { ninths, fifths };
    }
  }
}

/**
 * The two rootless shapes (Bill Evans style): A = 3 · 5/13 · 7 · 9, B = 7 · 9 · 3 · 5/13. Diminished: any inversion.
 * Half-diminished: the 11 for the 9, close beside the ♭3 (A = ♭3 11 ♭5 ♭7, B = ♭7 ♭3 11 ♭5; Bm7♭5: D E F A, A D E F).
 */
export function rootlessShapes(c: Chord): Shape[] {
  if (c.type === 'dim7') return closeShapes(c, 4);
  if (c.no11) return [{ name: 'A', rels: [3, 6, 10, 0], primary: true }, { name: 'B', rels: [10, 0, 3, 6], primary: true }]; // the root for the 11
  if (c.type === 'm7b5') return [{ name: 'A', rels: [3, 5, 6, 10], primary: true }, { name: 'B', rels: [10, 3, 5, 6], primary: true }];
  const { ninths, fifths } = rootlessColors(c);
  const out: Shape[] = [];
  for (const n of ninths) {
    for (const f of fifths) {
      const primary = n === ninths[0] && f === fifths[0];
      out.push({ name: 'A', rels: [c.third, f, c.seventh, n], primary }, { name: 'B', rels: [c.seventh, n, c.third, f], primary });
    }
  }
  return out;
}

/** Every close-position inversion of a set of rels. */
function inversions(set: number[]): number[][] {
  const s = [...new Set(set.map((r) => mod(r, 12)))].sort((a, b) => a - b);
  return s.map((_, i) => [...s.slice(i), ...s.slice(0, i)]);
}

/**
 * Close-position voicings of `size` notes: the 3rd and 7th plus colours from the rootless set, any inversion.
 * Diminished chords use their four tones.
 */
export function closeShapes(c: Chord, size: number): Shape[] {
  const { ninths, fifths } = rootlessColors(c);
  const sets: { rels: number[]; primary: boolean }[] = [];
  if (c.type === 'dim7') {
    const all = [0, 3, 6, 9];
    if (size === 4) sets.push({ rels: all, primary: true });
    else for (const x of [0, 6]) sets.push({ rels: [3, 9, x], primary: x === 0 });
  } else if (size === 3) {
    for (const x of [...ninths, ...fifths]) sets.push({ rels: [c.third, c.seventh, x], primary: x === ninths[0] || x === fifths[0] });
  } else {
    for (const n of ninths) for (const f of fifths) sets.push({ rels: [c.third, c.seventh, n, f], primary: n === ninths[0] && f === fifths[0] });
  }
  return dedupe(sets.flatMap(({ rels, primary }) => inversions(rels).map((r) => ({ name: '', rels: r, primary }))));
}

function dedupe(shapes: Shape[]): Shape[] {
  const seen = new Map<string, Shape>();
  for (const sh of shapes) {
    const k = sh.rels.join();
    const had = seen.get(k);
    if (!had) seen.set(k, sh);
    else if (sh.primary && !had.primary) seen.set(k, sh);
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------- chord scales and stacked shapes

export interface ChordScale {
  /** Rels that suit the chord. */
  tones: number[];
  /** Rels that fit but aren't the first choice (altered colours on a plain dominant, the 9 on a half-diminished…). */
  odd: number[];
}

/** The scale a stacked voicing draws from, without avoid notes (no natural 11 on major or dominant chords). */
export function chordScale(c: Chord): ChordScale {
  switch (c.type) {
    case 'maj7': return c.fifths.includes(8) ? { tones: [0, 2, 4, 6, 8, 9, 11], odd: [] } : { tones: [0, 2, 4, 7, 9, 11], odd: [6] };
    case '6': return { tones: [0, 2, 4, 7, 9], odd: [] };
    case 'm7': return { tones: [0, 2, 3, 5, 7, 9, 10], odd: [] };
    case 'm6': case 'mMaj7': return { tones: [0, 2, 3, 5, 7, 9, 11], odd: [] };
    case 'm7b5': return c.no11 ? { tones: [0, 3, 6, 8, 10], odd: [1] } : { tones: [0, 3, 5, 6, 8, 10], odd: [2] };
    case 'dim7': return { tones: [0, 2, 3, 5, 6, 8, 9, 11], odd: [] };
    case 'aug': case '7#5': return { tones: [0, 2, 4, 6, 8, 10], odd: [] };
    case '7': {
      const f = c.flags;
      if (c.third === 5) return { tones: [0, 2, 5, 7, 9, 10], odd: [] };
      if (f.alt) return { tones: [0, 1, 3, 4, 6, 8, 10], odd: [] };
      if (plainDominant(c)) return { tones: [0, 2, 4, 7, 9, 10], odd: [1, 3, 6, 8] };
      const t = new Set([0, 4, 10, ...c.fifths]);
      if (f.b9) t.add(1);
      if (f.s9) t.add(3);
      if (!f.b9 && !f.s9) t.add(2);
      if (f.s11) t.add(6);
      t.add(f.b13 || c.fifths.includes(8) ? 8 : 9); // a #5 is the b13: no natural 13 beside it
      return { tones: [...t].sort((a, b) => a - b), odd: f.b9 && !f.n13 && !f.b13 ? [8] : [] };
    }
  }
}

export interface Stack { name: string; steps: number[] }

/**
 * Voicings stacked by fixed intervals (fourths, fourths and seconds…), every note from the chord's scale.
 * A shape needs the 3rd or the 7th (minor 7th chords may leave both out: the modal "So What" sound; dominants
 * need both, the tritone that makes them dominant); it's a first choice when it has both and no odd colours. Falls back to close-position voicings when nothing fits.
 */
export function stackShapes(c: Chord, stacks: Stack[]): Shape[] {
  const { tones, odd } = chordScale(c);
  const all = new Set([...tones, ...odd]);
  const guide = [c.third, c.seventh];
  const out: Shape[] = [];
  for (const st of stacks) {
    for (const start of all) {
      const rels = [start];
      for (const s of st.steps) rels.push(mod(rels[rels.length - 1] + s, 12));
      if (new Set(rels).size !== rels.length || !rels.every((r) => all.has(r))) continue;
      const guides = guide.filter((g) => rels.includes(g)).length;
      const need = c.dominant && c.third === 4 ? 2 : c.type === 'm7' ? 0 : 1;
      if (guides < need) continue;
      out.push({ name: st.name, rels, primary: guides === 2 && !rels.some((r) => odd.includes(r)), ...(guides ? {} : { odd: 2 }) });
    }
  }
  const shapes = dedupe(out);
  if (shapes.some((sh) => sh.primary)) return shapes;
  return dedupe([...shapes, ...fallbackShapes(c, (stacks[0]?.steps.length ?? 2) + 1)]);
}

/** When a style's own shapes don't fit a chord: close position for 3 or 4 notes; for 5, the root under a rootless voicing. */
export function fallbackShapes(c: Chord, size: number): Shape[] {
  if (size <= 4) return closeShapes(c, size);
  if (c.type === 'dim7') return inversions([0, 2, 3, 6, 9]).map((rels) => ({ name: '', rels, primary: true })); // with the 9 (whole-half)
  // no 11 to give: the root under b3 b5 b13 b7, the b13 never on top (heard as a dominant's root)
  if (c.no11) return inversions([3, 6, 8, 10]).filter((r) => r[3] !== 8).map((rels) => ({ name: 'root + rootless', rels: [0, ...rels], primary: true }));
  return closeShapes(c, 4).filter((sh) => !sh.rels.includes(0)).map((sh) => ({ ...sh, name: 'root + rootless', rels: [0, ...sh.rels] }));
}

/** Interval patterns from a set of steps: every ordering of `n` steps whose total stays under `maxSum`. */
function patterns(steps: number[], n: number, maxSum: number, keep: (p: number[]) => boolean): number[][] {
  const out: number[][] = [];
  const walk = (acc: number[], sum: number) => {
    if (acc.length === n) { if (keep(acc)) out.push(acc); return; }
    for (const s of steps) if (sum + s <= maxSum) walk([...acc, s], sum + s);
  };
  walk([], 0);
  return out;
}

/** McCoy Tyner: three notes in fourths (a tritone allowed in the stack, or a 3rd on top). */
export const QUARTAL_3: Stack[] = [
  { name: '4ths', steps: [5, 5] },
  { name: 'tritone + 4th', steps: [6, 5] },
  { name: '4th + tritone', steps: [5, 6] },
  { name: '4th + 3rd', steps: [5, 4] },
];

/** "So What": three fourths and a major 3rd on top; on dominants, a tritone and three fourths. */
export const SO_WHAT: Stack[] = [
  { name: 'So What', steps: [5, 5, 5, 4] },
  { name: 'tritone + 4ths', steps: [6, 5, 5, 5] },
  { name: 'tritone + 4ths + 3rd', steps: [6, 5, 5, 4] },
];

/**
 * So What moved along a scale: 4th, 4th, 4th, 3rd counted in scale steps, from each note of the chord's seven-note scale
 * (up C major: D G C F A, E A D G B, F B E A C…; some 4ths come out a tritone, some top 3rds minor). `home` is where the
 * plain shape (three perfect 4ths, a major 3rd) suits the chord: on a minor 7th's root, a major 7th's 3rd, a lydian
 * chord's 7th. The first shape is home's, then up from there. No seven-note scale (diminished, whole tone): the
 * five-note fallback, inverted.
 */
export function scaleStacks(c: Chord, scale: number[]): Shape[] {
  if (scale.length !== 7) return stacksOn(fallbackShapes(c, 5)[0]!.rels, () => '');
  const from = (i: number) => [0, 3, 6, 9, 11].map((k) => scale[(i + k) % 7]!);
  const plain = (rels: number[]) => stackSteps(rels).join() === '5,5,5,4';
  const starts = [...(c.flags.s11 ? [c.seventh] : []), 0, c.third, 7, c.seventh, ...scale];
  const home = Math.max(0, scale.indexOf(starts.find((r) => scale.includes(r) && plain(from(scale.indexOf(r)))) ?? 0));
  return scale.map((_, k) => {
    const rels = from((home + k) % 7), steps = stackSteps(rels);
    const name = plain(rels) ? 'So What' : `${steps.includes(6) ? 'tritone, ' : ''}${steps[3] === 4 ? 'major' : 'minor'} 3rd on top`;
    return { name, rels, primary: k === 0, gaps: [0, 0, 0, 0] };
  });
}

/** The home So What chord turned over: every note moves up to the next of its own five (D G C F A, F A D G C…). */
export function stackInversions(c: Chord, scale: number[]): Shape[] {
  return stacksOn(scaleStacks(c, scale)[0]!.rels, (k) => (k ? `inversion ${k}` : 'So What'));
}

/**
 * Pure 4ths moved along a scale, counted in its steps (`size` notes, a 4th = three steps apart: up C major E A D G C, F B E
 * A D…). Home is on the chord's 3rd, or its root for a small stack on a minor 7th (D G C). No seven-note scale: the
 * fallback shape, inverted.
 */
export function scaleFourths(c: Chord, scale: number[], size: number): Shape[] {
  if (scale.length !== 7) return stacksOn(fallbackShapes(c, size)[0]!.rels, () => '');
  const home = Math.max(0, scale.indexOf(size === 3 && c.type === 'm7' ? 0 : c.third));
  return scale.map((_, k) => {
    const rels = Array.from({ length: size }, (_x, i) => scale[(home + k + 3 * i) % 7]!);
    return { name: stackSteps(rels).includes(6) ? '4ths, one a tritone' : '4ths', rels, primary: k === 0, gaps: rels.slice(1).map(() => 0) };
  });
}

/** A chord's four tones, for block chords: a major 7th plays its 6th; altered 5ths, the lower one. */
const blockTones = (c: Chord): number[] => [0, c.third, Math.min(...c.fifths), c.type === 'maj7' && !c.fifths.includes(8) ? 9 : c.seventh];

/** Drop 2 of the close four-note chord on step `k` of `set`, its notes `by` steps apart: the second from the top goes down an octave. */
const drop2At = (set: number[], k: number, by: number): number[] => [2, 0, 1, 3].map((i) => set[(k + i * by) % set.length]!);

/** The four inversions of a chord in drop 2, by the note on top: the root on top first, then the next tone up. */
export function drop2Inversions(c: Chord): Shape[] {
  const set = [0, c.third, c.fifths[0]!, c.seventh].sort((a, b) => a - b);
  return set.map((_, k) => {
    const rels = drop2At(set, (k + 1) % 4, 1);
    return { name: k ? `drop 2, ${['', c.third === 5 ? '4th' : '3rd', '5th', c.isSixth ? '6th' : '7th'][k]} on top` : 'drop 2, root on top', rels, primary: k === 0, gaps: [0, 0, 0] };
  });
}

/** The passing diminished's notes over the chord it leads to: its V7♭9 without the root (over C: B D F A♭). */
export const PASSING_DIM: readonly number[] = [2, 5, 8, 11];

/**
 * A chord's drop 2 inversions, each followed by the diminished 7th on the way to the next. The chord keeps its own
 * notes, so where the diminished shares one (a major 7th's 7th, a sus chord's 4th) the top note stays while the rest move.
 */
export function drop2Passing(c: Chord): Shape[] {
  return drop2Inversions(c).flatMap((sh, k) => [
    sh, { name: 'diminished, passing', rels: drop2At([...PASSING_DIM], (k + 1) % 4, 1), primary: false, gaps: [0, 0, 0] },
  ]);
}

/**
 * Drop 2 up an eight-note scale: the chord under its own notes, and between them the diminished 7th that is its V7♭9
 * without the root (C6 and B°7 by turns: C D E F G A♭ A B on top). Home has the root on top.
 */
export function drop2Scale(c: Chord): Shape[] {
  const at = c.third === 5 ? 7 : 0; // a sus chord is its ii's minor 7th: G7sus, Dm7
  const tones = at ? [0, 3, 7, 10] : blockTones(c);
  const between = tones.includes(8) ? [2, 5, 9, 11] : [2, 5, 8, 11];
  const set = tones.flatMap((r, i) => [r, between[i]!]).map((r) => mod(r + at, 12));
  return set.map((_, k) => ({
    name: k % 2 ? 'diminished, passing' : 'drop 2', rels: drop2At(set, (k + 2) % 8, 2), primary: k === 0, gaps: [0, 0, 0],
  }));
}

/** An upper structure on a ♭9 dominant (♯iv minor: 3 ♭7 | ♭9 ♯11 13) moved up in minor 3rds: all four are the same chord. Others: their So What stack, inverted. */
export function upperThirds(c: Chord, scale: number[]): Shape[] {
  if (!c.dominant || c.third !== 4) return stackInversions(c, scale);
  return [0, 3, 6, 9].map((k) => ({
    name: k ? `up ${k / 3} minor 3rd${k > 3 ? 's' : ''}` : '♯iv minor triad', rels: [4, 10, 1, 6, 9].map((r) => (r + k) % 12), primary: k === 0, gaps: [0, 0, 0, 0],
  }));
}

/**
 * Thelonious Monk's three-note left hand: a half step at the bottom and a 3rd over it, no root on most chords. Major 7 R 3;
 * minor 9 ♭3 5; dominant 13 ♭7 9; altered ♯9 3 ♭13; half-diminished 11 ♭5 ♭7; ♭9 dominant 13 ♭7 ♭9 or R ♭9 3.
 */
export function biteShapes(c: Chord): Shape[] {
  const S = (...all: number[][]): Shape[] => all.map((rels, i) => ({ name: 'half step + 3rd', rels, primary: i === 0, gaps: [0, 0] }));
  const f = c.flags;
  switch (c.type) {
    case 'maj7': case '6': return S([11, 0, 4]);
    case 'm7': case 'm6': case 'mMaj7': return S([2, 3, 7]);
    case 'm7b5': return c.no11 ? [{ name: 'whole step + 3rd', rels: [10, 0, 3], primary: true, gaps: [0, 0] }] : S([5, 6, 10]);
    case 'dim7': return S([2, 3, 6]);
    case 'aug': case '7#5': return S([3, 4, 8]);
    case '7':
      if (c.third === 5) return S([9, 10, 2]);
      if (f.alt || f.b13) return S([3, 4, 8]);
      if (f.b9) return S([9, 10, 1], [0, 1, 4]);
      if (f.s9) return S([3, 4, 7]);
      return S([9, 10, 2]);
  }
}

const stackSteps = (rels: number[]): number[] => rels.slice(1).map((r, i) => mod(r - rels[i]!, 12));

/** A five-note stack and its inversions, each note moving up to the next of the five. */
function stacksOn(rels: number[], name: (k: number) => string): Shape[] {
  const set = [...rels].sort((a, b) => a - b);
  return set.map((_, k) => ({ name: name(k), rels: rels.map((r) => set[(set.indexOf(r) + k) % set.length]!), primary: k === 0, gaps: rels.slice(1).map(() => 0) }));
}

/** Herbie Hancock: fourths with a 3rd on top, and tritone-plus-fourths on dominants. */
export const HERBIE: Stack[] = [
  { name: '4ths + 3rd', steps: [5, 5, 4] },
  { name: 'tritone + 4ths', steps: [6, 5, 5] },
  { name: 'tritone + 4th + 3rd', steps: [6, 5, 4] },
  { name: '3rd + 4ths', steps: [4, 5, 5] },
];

/** Chick Corea: seconds and fourths mixed (at least one of each), within an octave. */
export const COREA: Stack[] = patterns([2, 3, 5, 6], 3, 11, (p) => p.includes(2) && (p.includes(5) || p.includes(6)) && p.filter((s) => s === 3).length <= 1)
  .map((steps) => ({ name: '2nds + 4ths', steps }));

/** Herbie: on a dominant with nothing written, the sus version (the 4th in place of the 3rd) counts too. */
export function herbieShapes(c: Chord): Shape[] {
  const own = stackShapes(c, HERBIE);
  if (!plainDominant(c)) return own;
  const sus: Chord = { ...c, third: 5 };
  const susShapes = stackShapes(sus, HERBIE).filter((sh) => sh.rels.includes(5) && !sh.rels.includes(4)).map((sh) => ({ ...sh, name: sh.name + ' (sus)', primary: false, odd: 3 }));
  return dedupe([...own, ...susShapes]);
}

// ---------------------------------------------------------------- drop voicings (big band, bossa)

/** Drop 2: the second note from the top of a close voicing goes down an octave. */
const drop2 = (close: number[]) => [close[2], close[0], close[1], close[3]];
/** Drop 3: the third note from the top goes down an octave. */
const drop3 = (close: number[]) => [close[1], close[0], close[2], close[3]];

/** The four-note sets a big-band section voices: chord tones, or the 9 in place of the root (13 for the 5 on dominants). */
function sectionSets(c: Chord): { rels: number[]; primary: boolean }[] {
  if (c.type === 'dim7') return [{ rels: [0, 3, 6, 9], primary: true }];
  const { ninths, fifths } = rootlessColors(c);
  const fifth = c.fifths[0];
  const sets = [
    { rels: [0, c.third, fifth, c.seventh], primary: true },
    { rels: [ninths[0], c.third, fifth, c.seventh], primary: true },
  ];
  if (c.dominant && fifths.includes(9)) sets.push({ rels: [ninths[0], c.third, 9, c.seventh], primary: false });
  // a written 11, #11 or 13 in the 5th's place (Am11: 9 b3 11 b7)
  const f = c.flags;
  for (const x of [f.n11 && 5, !c.dominant && f.s11 && 6, !c.dominant && f.n13 && 9]) {
    if (typeof x === 'number' && fifths.includes(x)) sets.push({ rels: [ninths[0], c.third, x, c.seventh], primary: false });
  }
  return sets;
}

/** Big band: drop-2 voicings of the section sets. */
export function drop2Shapes(c: Chord): Shape[] {
  return dedupe(sectionSets(c).flatMap(({ rels, primary }) => inversions(rels).map((cl) => ({ name: 'drop 2', rels: drop2(cl), primary }))));
}

/** Bossa nova: guitar-style drop-2 and drop-3 voicings of the rootless colour sets (3 · 7 · 9 · 13). */
export function bossaShapes(c: Chord): Shape[] {
  const close = closeShapes(c, 4);
  const sets = new Map<string, boolean>();
  for (const sh of close) {
    const k = [...sh.rels].sort((a, b) => a - b).join();
    sets.set(k, (sets.get(k) ?? false) || sh.primary);
  }
  const out: Shape[] = [];
  for (const [k, primary] of sets) {
    const rels = k.split(',').map(Number);
    for (const cl of inversions(rels)) {
      out.push({ name: 'drop 2', rels: drop2(cl), primary }, { name: 'drop 3', rels: drop3(cl), primary });
    }
  }
  return dedupe(out);
}

// ---------------------------------------------------------------- upper structures

/** A major (or minor) triad on a degree of the chord, and what it adds. */
interface UpperTriad { name: string; rels: number[]; deg: number; minor: boolean }
const II: UpperTriad = { name: 'II', rels: [2, 6, 9], deg: 2, minor: false }; // 9 #11 13 (dominant or maj7)
const bVI: UpperTriad = { name: '♭VI', rels: [8, 0, 3], deg: 6, minor: false }; // b13 R #9
const sIVm: UpperTriad = { name: '♯iv', rels: [6, 9, 1], deg: 4, minor: true }; // #11 13 b9
const V: UpperTriad = { name: 'V', rels: [7, 11, 2], deg: 5, minor: false }; // 5 7 9 on maj7
const IV: UpperTriad = { name: 'IV', rels: [5, 9, 0], deg: 4, minor: false }; // 11 13 R on m7 (dorian)
const bVII: UpperTriad = { name: '♭VII', rels: [10, 2, 5], deg: 7, minor: false }; // b7 9 11 on m7 and 7sus
const TRIADS = [II, bVI, sIVm, V, IV, bVII];

/**
 * The triad an upper-structure shape puts on top, named on this chord: "II triad" on G7 is an A triad
 * (sym 'A', pcs A C♯ E), "V triad" on B♭maj7 an F triad. Null for any other shape.
 */
export function upperTriad(shape: string, c: Chord): { sym: string; degree: string; pcs: number[] } | null {
  const t = TRIADS.find((u) => shape === `${u.name} triad`);
  if (!t) return null;
  return { sym: spell(c.root, t.deg, t.rels[0]) + (t.minor ? 'm' : ''), degree: t.name, pcs: t.rels.map((r) => mod(c.root.pc + r, 12)) };
}

/** Which upper-structure triads suit a dominant, from what's written on it. */
function upperTriads(c: Chord): UpperTriad[] {
  const f = c.flags;
  if (plainDominant(c)) return [II, bVI, sIVm];
  if (f.alt || f.s9 || f.b13 || c.fifths.includes(8)) return [bVI]; // b13 / #9
  if (f.b9) return [sIVm]; // b9 with the natural 13
  return [II]; // 9, #11, 13
}

/** A triad and the left-hand pairs it sits on (each pair either way up), with whether it's the textbook choice. */
interface UpperPlan { t: UpperTriad; lh: number[]; primary: boolean }

/**
 * Upper structures off the dominant, each triad over a left-hand pair it doesn't double: maj7: V over 3·6 (B♭maj7:
 * D G | F A C, the 13th chord), or II over 3·7 for the lydian sound; m7: ♭VII over ♭3·5 (Cm7: E♭ G | B♭ D F, m11),
 * or IV over ♭3·♭7 for dorian's 13; 7sus: ♭VII over root and 5th (D7sus: D A | C E G). Null where none apply.
 */
function otherPlans(c: Chord): UpperPlan[] | null {
  const plain5 = c.fifths.length === 1 && c.fifths[0] === 7;
  if (!plain5) return null;
  if (c.type === 'maj7') return [{ t: V, lh: [4, 9], primary: true }, { t: II, lh: [4, 11], primary: false }];
  if (c.type === 'm7') {
    const dorian = { t: IV, lh: [3, 10], primary: !!c.flags.n13 };
    return c.flags.n13 ? [dorian] : [{ t: bVII, lh: [3, 7], primary: true }, dorian]; // a written 13 is played: IV holds it
  }
  if (c.type === '7' && c.third === 5 && !Object.values(c.flags).some(Boolean)) return [{ t: bVII, lh: [0, 7], primary: true }];
  return null;
}

/** The triad's notes in order from `i`, its bottom note the i-th triad tone above `top`. */
function triadFrom(t: UpperTriad, top: number, i: number): number[] {
  const above = (r: number) => mod(r - top, 12) || 12;
  const order = [...t.rels].sort((a, b) => above(a) - above(b));
  return [...order.slice(i), ...order.slice(0, i)];
}

/**
 * Upper structures: the left hand plays a pair of chord tones, close, and the right hand a triad above it. On a
 * dominant the pair is the tritone (3 and 7) and the triad sits right on top of it (the inversion that starts on the
 * first triad tone above): II for 9 #11 13, ♭VI for b13 #9, ♯iv minor for 13 b9 #11. On maj7, m7 and 7sus (see
 * `otherPlans`) the triad may take any inversion within the octave above the left hand (B♭maj7: D G | F A C or
 * D G | A C F). Other chords use rootless A/B.
 */
export function upperShapes(c: Chord): Shape[] {
  const out: Shape[] = [];
  if (c.dominant && c.third === 4 && c.type === '7') {
    for (const t of upperTriads(c)) {
      for (const lh of [[c.third, c.seventh], [c.seventh, c.third]]) {
        out.push({ name: `${t.name} triad`, rels: [...lh, ...triadFrom(t, lh[1], 0)], primary: true, gaps: [0, 0, 0, 0] });
      }
    }
    return dedupe(out);
  }
  const plans = otherPlans(c);
  if (!plans) return rootlessShapes(c);
  for (const { t, lh, primary } of plans) {
    for (const pair of [lh, [lh[1], lh[0]]]) {
      for (let i = 0; i < 3; i++) {
        out.push({ name: `${t.name} triad`, rels: [...pair, ...triadFrom(t, pair[1], i)], primary, gaps: [0, 0, 0, 0] });
      }
    }
  }
  return dedupe(out);
}

// ---------------------------------------------------------------- colours in context

/** A dominant resolving down a 5th (V–I) or down a half step (tritone sub). */
/** The chord a dominant resolves to: `next`, when its root is a 5th down (or a half step down, the tritone sub's way). */
export function resolvesTo(c: Chord, next?: Chord): Chord | null {
  if (!next || !c.dominant) return null;
  const d = mod(next.root.pc - c.root.pc, 12);
  return d === 5 || d === 11 ? next : null;
}

/**
 * How badly a voicing's colours fit where the chord is going (0 = fine). Only plain dominants are free to choose:
 * into a minor chord they want b9 / #9 / b13, so natural 9s and 13s cost; into a major chord the altered
 * colours cost a little (they're fine, just not the first choice).
 */
export function colourFit(rels: number[], c: Chord, next?: Chord): number {
  if (!plainDominant(c)) return 0;
  const target = resolvesTo(c, next);
  if (!target) return 0;
  const minor = target.third === 3;
  let cost = 0;
  for (const r of rels) {
    if (minor && (r === 2 || r === 9)) cost += 1;
    if (!minor && (r === 1 || r === 3 || r === 8)) cost += 0.5;
  }
  return cost;
}

// ---------------------------------------------------------------- spreads (two hands, 5 and 6 notes)

/**
 * The widest step from the left hand's top note up to the right hand's bottom one in a spread: a perfect 5th.
 * Wider leaves a hole in the middle of the voicing (E B D | C G G♯ on E7♯9♭13).
 */
export const SPREAD_GAP = 7;

const stepUp = (a: number, b: number) => 1 + mod(b - a - 1, 12);

/**
 * Keep the spreads that sound as one voicing: the hands at most SPREAD_GAP apart and no half step on top (the top
 * note is heard as the melody; ♯9 under the 3rd up there just clashes). `lh` is how many notes the left hand holds.
 * If a chord would be left with none, the closest ones stay. When every first choice goes, the cheapest left takes over.
 */
function playableSpreads(all: { sh: Shape; lh: number }[]): Shape[] {
  const gapOf = ({ sh, lh }: { sh: Shape; lh: number }) => stepUp(sh.rels[lh - 1], sh.rels[lh]);
  const topHalf = ({ sh }: { sh: Shape }) => stepUp(sh.rels[sh.rels.length - 2], sh.rels[sh.rels.length - 1]) === 1;
  let kept = all.filter((x) => gapOf(x) <= SPREAD_GAP && !topHalf(x));
  if (!kept.length && all.length) {
    const least = Math.min(...all.map(gapOf));
    kept = all.filter((x) => gapOf(x) === least);
  }
  const shapes = kept.map((x) => x.sh);
  if (!shapes.length || shapes.some((sh) => sh.primary)) return shapes;
  const cheapest = Math.min(...shapes.map((sh) => sh.odd ?? 1));
  return shapes.map((sh) => ((sh.odd ?? 1) === cheapest ? { ...sh, primary: true, odd: undefined } : sh));
}

/** Every shape's notes are distinct and it has `size` of them. */
const whole = (shapes: Shape[], size: number) => shapes.filter((sh) => sh.rels.length === size && new Set(sh.rels).size === size);

/**
 * Bill Evans spreads, five notes: the left hand plays the root and 7th (or root and 3rd), the right hand the other
 * guide tone with a 9 and a 5 or 13, close together, any inversion (Cmaj7: C B | E A D). Half-diminished chords
 * take the 11 or ♭13 in place of the 9; diminished ones the whole-half five.
 */
export function spreadShapes(c: Chord): Shape[] {
  if (c.type === 'dim7') return fallbackShapes(c, 5);
  const { ninths: n9, fifths } = rootlessColors(c);
  const ninths = c.type === 'm7b5' ? (c.no11 ? [8] : [5, 8, 2]) : n9.filter((n) => n !== 0);
  const out: Shape[] = [];
  for (const n of ninths) {
    for (const f of fifths) {
      const primary = n === ninths[0] && f === fifths[0];
      for (const [low, other, name] of [[c.seventh, c.third, 'R·7 spread'], [c.third, c.seventh, 'R·3 spread']] as const) {
        for (const rh of inversions([other, n, f])) out.push({ name, rels: [0, low, ...rh], primary });
      }
    }
  }
  const shapes = playableSpreads(dedupe(whole(out, 5)).map((sh) => ({ sh, lh: 2 })));
  return shapes.length ? shapes : fallbackShapes(c, 5);
}

/** The textbook right hands for shell + 4ths, by chord kind. */
const SHELL_RH: Record<'minor' | 'half' | 'dominant' | 'altered' | 'major', number[][]> = {
  minor: [[7, 0, 5], [2, 7, 0]], // 5 R 11 (over 7·3) · 9 5 R (over 3·7: Gm7 B♭ F | A D G)
  half: [[6, 0, 5]], // ♭5 R 11: the minor's 5 R 11 with its ♭5
  dominant: [[2, 7, 0], [9, 2, 7]], // 9 5 R · 13 9 5
  altered: [[3, 8, 1], [8, 1, 6]], // ♯9 ♭13 ♭9 · ♭13 ♭9 ♭5
  major: [[2, 7, 11]], // over 3·6: 9 5 7
};

/**
 * The other right hands, as steps up from the bottom note: always a 4th or a tritone, the rest 4ths (cost 1) or a 2nd
 * or 3rd beside it (cost 3): enough that the textbook ones hold a ii–V–I together. These let an altered colour land a half step from where it was: G13's E A D becomes
 * E♭ A♭ B♭ over the same F B.
 */
const SHELL_STEPS: { steps: number[]; odd: number }[] = [
  { steps: [5, 5], odd: 2 },
  ...[[6, 5], [5, 6], [5, 4], [4, 5], [5, 3], [3, 5], [5, 2], [2, 5], [6, 4], [4, 6], [6, 2], [2, 6]].map((steps) => ({ steps, odd: 3 })),
];

/** The widest step from the left hand's top note up to the right hand's bottom one: a 5th (C F | A D G, not F C | A D G). */
const SHELL_GAP = 7;
/**
 * When a left hand has no right hand within SHELL_GAP (G9♯5 over 7·3: F B), its closest one up to a minor 7th
 * counts (F B | C D A♭), so both left hands stay open to the plan.
 */
const SHELL_GAP_MAX = 10;

/** A dominant with both colour slots altered (♭9 or ♯9, and ♭13): its right hand draws on the whole altered scale. */
const fullyAltered = (c: Chord): boolean =>
  c.type === '7' && c.third === 4 && (c.flags.alt || ((c.flags.b9 || c.flags.s9) && (c.flags.b13 || c.fifths.includes(8)) && !c.flags.n13));

/**
 * Shell + 4ths, five notes, no root, stacked close: the left hand plays the guide tones (3·7 or 7·3), the right hand
 * three notes just above, built on 4ths. Minor: 5 R 11 over 7·3 (Dm11: C F | A D G) or 9 5 R over 3·7 (F C | E A D);
 * dominant: 9 5 R (G9: B F | A D G);
 * altered ♯9 ♭13 ♭9; half-diminished ♭5 R 11. Major chords: 3·6 in the left hand and 9 5 7 on top (Cmaj7:
 * E A | D G B; C6: E A | D G C). Other right hands from the chord's scale count too, at a cost (SHELL_STEPS), so a
 * written colour always has a voicing near the last one. The right hand starts at most a 5th above the left (SHELL_GAP).
 * Diminished and augmented chords take the root under a rootless voicing.
 */
export function shellFourthsShapes(c: Chord): Shape[] {
  const kind = c.type === 'm7' || c.type === 'm6' || c.type === 'mMaj7' ? 'minor'
    : c.type === 'm7b5' ? 'half'
    : c.type === 'maj7' || c.type === '6' ? 'major'
    : c.type === '7' || c.type === '7#5' ? (fullyAltered(c) ? 'altered' : 'dominant') : null;
  if (!kind) return fallbackShapes(c, 5);
  const { tones, odd } = chordScale(kind === 'altered' ? { ...c, flags: { ...c.flags, alt: true } } : c);
  const scale = [...new Set([...tones, ...odd])];
  const [g1, g2] = [c.third, kind === 'major' ? 9 : c.seventh];
  const label = (r: number) => (r === 9 ? '6' : r === 5 ? '4' : r === c.third ? '3' : '7');
  const textbook = SHELL_RH[kind].map((t) => t.join());
  const rhs = new Map<string, number>(); // right hand -> its cost (0 = textbook)
  for (const t of SHELL_RH[kind]) rhs.set(t.join(), 0);
  // the others: any on a dominant (where a colour moves a half step at 13 → alt); elsewhere pure 4ths on minor chords
  // (Am9 over 7·3: G C | F♯ B E) or for a written colour the textbook one lacks, or 9 ♯11 7 on a major chord that writes the ♯11
  const f = c.flags;
  const want = [f.n9 && 2, f.n11 && 5, f.s11 && 6, f.n13 && 9].filter((r): r is number => typeof r === 'number');
  const lacking = want.some((r) => !SHELL_RH[kind].some((t) => t.includes(r)));
  const others = kind === 'dominant' || kind === 'altered' ? SHELL_STEPS : lacking || kind === 'minor' ? SHELL_STEPS.filter((x) => x.steps.join() === '5,5') : [];
  if (kind === 'major' && f.s11) rhs.set('2,6,11', 2);
  if (kind === 'half') rhs.set('0,5,8', 1); // R 11 ♭13 close over 3·7 (Bm7♭5: D A | B E G), where ♭5 R 11 would sit a 6th up
  for (const { steps, odd: cost } of others) {
    for (const start of scale) {
      const t = [start, mod(start + steps[0], 12), mod(start + steps[0] + steps[1], 12)];
      const k = t.join();
      if (t.every((r) => scale.includes(r)) && (rhs.get(k) ?? Infinity) > cost) rhs.set(k, cost);
    }
  }
  const byLh = new Map<string, { sh: Shape; gap: number }[]>(); // left hand -> its shapes, with the gap above it
  for (const [k, cost] of rhs) {
    const t = k.split(',').map(Number);
    if (!t.every((r) => scale.includes(r)) || t.some((r) => r === g1 || r === g2) || new Set(t).size < 3) continue;
    const plain = t.every((r) => tones.includes(r)); // an odd colour (an altered note on a plain dominant) is never textbook
    const primary = textbook.includes(k) && plain;
    const top = kind !== 'major' || !t.includes(11) ? '4ths' : t.includes(6) ? '9 ♯11 7' : '9 5 7';
    // major: 3·6 only (6·3 would leave a 7th between the hands, A E | D G B)
    for (const lh of kind === 'major' ? [[g1, g2]] : [[g1, g2], [g2, g1]]) {
      const gap = 1 + mod(t[0] - lh[1] - 1, 12);
      if (gap > SHELL_GAP_MAX || new Set([...lh, ...t]).size < 5) continue;
      const sh: Shape = { name: `${label(lh[0])}·${label(lh[1])} + ${top}`, rels: [...lh, ...t], primary, gaps: [0, 0, 0, 0], ...(primary ? {} : { odd: plain ? Math.max(1, cost) : 4 }) };
      byLh.set(lh.join(), [...(byLh.get(lh.join()) ?? []), { sh, gap }]);
    }
  }
  // the hands close together: within SHELL_GAP, or failing that the closest this left hand has
  const out: Shape[] = [];
  for (const list of byLh.values()) {
    const close = list.filter((x) => x.gap <= SHELL_GAP);
    const least = Math.min(...list.map((x) => x.gap));
    out.push(...(close.length ? close : list.filter((x) => x.gap === least)).map((x) => x.sh));
  }
  const shapes = dedupe(whole(out, 5));
  if (!shapes.length) return fallbackShapes(c, 5);
  return shapes.some((sh) => sh.primary) ? shapes : shapes.map((sh) => ({ ...sh, primary: true, odd: undefined }));
}

/**
 * Six notes, root on the bottom, Kenny Barron's: minor chords two stacks of 5ths a half step apart, R 5 9 | ♭3 7 11
 * (Dm11: D A E | F C G); major chords the lydian Barron, a whole step apart, R 5 9 | 3 7 ♯11 (Cmaj7: C G D | E B F♯). A
 * written 13 (Am13, Cmaj13) takes the root and 5th under 3 7 9 13. Dominants: the root, 5th and 7th under the 3rd and two colours; with no natural 5th (altered, ♯5, ♭5) the root and 7th under four. Sixth, augmented-major and
 * diminished chords have only five notes to give: the root under a rootless voicing.
 */
export function sixShapes(c: Chord): Shape[] {
  const out: Shape[] = [];
  const lhOf = new Map<string, number>(); // shape -> how many notes the left hand holds
  const spread = (lh: number[], rh: number[], name: string, primary: boolean) => {
    for (const inv of inversions(rh)) { out.push({ name, rels: [...lh, ...inv], primary }); lhOf.set([...lh, ...inv].join(), lh.length); }
  };
  const { ninths, fifths } = rootlessColors(c);
  const barron = (rels: number[], name: string) => { out.push({ name, rels, primary: true }); lhOf.set(rels.join(), 3); };
  if (c.type === 'm7' || c.type === 'm6' || c.type === 'mMaj7') {
    barron([0, 7, 2, 3, c.seventh, 5], 'stacked 5ths');
    if (c.flags.n13) spread([0, 7], [3, c.seventh, 2, 9], 'R·5 spread (13)', true); // a written 13: Barron has none
  } else if (c.type === 'm7b5') {
    if (!c.no11) spread([0, 6, 10], [3, 5, 8], 'R·♭5·7 spread', true);
  } else if (c.type === 'maj7' && c.fifths.includes(7)) {
    barron([0, 7, 2, 4, 11, 6], 'stacked 5ths (lydian)');
    if (c.flags.n13) spread([0, 7], [4, 11, 2, 9], 'R·5 spread (13)', true);
  } else if ((c.type === '7' || c.type === 'aug') && c.third === 5) {
    spread([0, 7, 10], [5, 2, 9], 'R·5·7 spread', true);
  } else if ((c.type === '7' || c.type === 'aug') && c.fifths.includes(7)) {
    const colours = fifths.filter((f) => f !== 7);
    for (const n of ninths) for (const f of colours) spread([0, 7, 10], [c.third, f, n], 'R·5·7 spread', n === ninths[0] && f === colours[0]);
  } else if (c.type === '7' || c.type === 'aug') {
    // altered: 3 ♭13 ♭9 ♯9; ♯5: whole tone (the ♯11 joins); ♭5: the 13 joins
    const rh = c.flags.alt ? [c.third, 8, 1, 3] : [c.third, ...c.fifths, ninths[0], c.fifths.includes(8) ? 6 : 9];
    spread([0, c.seventh], rh, 'R·7 spread', true);
  }
  const shapes = playableSpreads(dedupe(whole(out, 6)).map((sh) => ({ sh, lh: lhOf.get(sh.rels.join()) ?? 2 })));
  return shapes.length ? shapes : fallbackShapes(c, 5);
}

// ---------------------------------------------------------------- neo-soul (11ths and 13ths)

/** A neo-soul colour set: its rels (any inversion), a name, and its cost (0 = the first choice). */
interface NeoSet { name: string; rels: number[]; odd: number }

/**
 * The neo-soul sets by chord, rootless, four notes: the 11 and 13 played whether written or not. Minor: ♭3 ♭7 9 11
 * (Dm7: C E F G), or ♭3 11 5 ♭7. Half-diminished: ♭3 ♭5 ♭7 11. Major: 3 7 9 13 (maj13), 3 5 6 9 (6/9), the ♯11 now and then. Plain dominants:
 * 3 7 9 13, or 13sus, IV over V (♭7 9 11 13: Fmaj7 over G). Null: the chord isn't neo-soul's (written alterations,
 * diminished, augmented): the style falls back on its plain shapes.
 */
function neoSets(c: Chord): NeoSet[] | null {
  const f = c.flags;
  // a written alteration (or a dominant's written ♯11) is played: the plain shapes carry it
  const altered = f.b9 || f.s9 || f.b13 || f.alt || (c.dominant && f.s11) || (c.type !== 'm7b5' && c.fifths.some((x) => x !== 7));
  if (altered) return null;
  switch (c.type) {
    case 'm7': case 'm6': case 'mMaj7':
      return [
        { name: 'm11', rels: [c.third, c.seventh, 2, 5], odd: 0 },
        { name: 'm11 (5)', rels: [c.third, 5, 7, c.seventh], odd: 1 },
        ...(c.type === 'm6' ? [] : [{ name: 'dorian 13', rels: [c.third, c.seventh, 2, 9], odd: f.n13 ? 0 : 2 }]),
      ];
    case 'm7b5':
      if (c.no11) return null;
      return [{ name: 'ø11', rels: [3, 6, 10, 5], odd: 0 }]; // the 11 is its tension (Bm7♭5: D F A E)
    case 'maj7':
      return [
        { name: 'maj13', rels: [4, 11, 2, 9], odd: f.s11 ? 1 : 0 },
        { name: 'maj9♯11', rels: [4, 11, 2, 6], odd: f.s11 ? 0 : 2 },
        { name: '6/9', rels: [4, 7, 9, 2], odd: 2 },
      ];
    case '6':
      return [{ name: '6/9', rels: [4, 7, 9, 2], odd: 0 }];
    case '7':
      if (c.third === 5) return [
        { name: '13sus (IV/V)', rels: [10, 2, 5, 9], odd: 0 },
        { name: '9sus', rels: [5, 7, 10, 2], odd: 1 },
      ];
      return [
        { name: '13', rels: [4, 10, 2, 9], odd: 0 },
        ...(plainDominant(c) ? [{ name: '13sus (IV/V)', rels: [10, 2, 5, 9], odd: 1 }] : []),
      ];
    default:
      return null;
  }
}

const asShapes = (sets: NeoSet[], lh: number[] = []): Shape[] =>
  sets.flatMap((s) => inversions(s.rels).map((rels) => ({ name: s.name, rels: [...lh, ...rels], primary: s.odd === 0, ...(s.odd ? { odd: s.odd } : {}) })));

/** Neo-soul, left hand: four notes, no root, the 11 and 13 in the sound (see neoSets), any inversion. */
export function neoSoulShapes(c: Chord): Shape[] {
  const sets = neoSets(c);
  if (!sets) return rootlessShapes(c);
  return dedupe(whole(asShapes(sets), 4));
}

/**
 * Neo-soul, two hands: the root and 7th below (the 6th on sixth chords; the root and 5th on sixth chords), a neo-soul set
 * above, filled out to four notes (Dm11: D C | E F G A; G13: G F | A B D E; G13sus: G F | A C D E). The hands within
 * SPREAD_GAP, no half step on top.
 */
export function neoSoulWideShapes(c: Chord): Shape[] {
  const sets = neoSets(c);
  if (!sets) return sixShapes(c);
  const lh = [0, c.isSixth && c.type === '6' ? 7 : c.seventh];
  const out: { sh: Shape; lh: number }[] = [];
  for (const s of sets) {
    const rh = s.rels.filter((r) => !lh.includes(r));
    // the right hand needs four notes: a set that loses one to the left hand takes the 5th, the 9th, the 13th…
    // from the chord's scale (no 11 beside a major 3rd)
    const { tones } = chordScale(c);
    const extra = [7, 2, 9, 5, 8].find((r) => tones.includes(r) && !lh.includes(r) && !rh.includes(r) && (c.third !== 4 || r !== 5));
    const full = rh.length === 4 ? rh : extra !== undefined ? [...rh, extra] : rh;
    for (const sh of asShapes([{ ...s, rels: full }], lh)) out.push({ sh, lh: 2 });
  }
  // six notes where the chord has them; a sixth chord has five to give (C6: C G | A D E)
  const size = Math.max(0, ...out.map((x) => x.sh.rels.length));
  // a half-diminished chord's ♭13 stays inside: on top it's heard as the root of the dominant the chord voices
  // (Bm7♭5 is G9 without its G: B A | D E F G sounds like G9/B), so B A | E F G D, not B A | D E F G
  const topOk = (sh: Shape) => !(c.type === 'm7b5' && sh.rels[sh.rels.length - 1] === 8);
  const shapes = playableSpreads(out.filter((x) => size >= 5 && x.sh.rels.length === size && new Set(x.sh.rels).size === size && topOk(x.sh)));
  return shapes.length ? dedupe(shapes) : sixShapes(c);
}
