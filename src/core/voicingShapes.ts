// Voicing vocabularies: the shapes each comping style uses over a chord, and which colours suit where it goes.
// A shape lists rels (semitones above the chord root, 0..11) from the bottom note up; each note sits above the
// one before it, less than an octave higher.
import type { Chord } from './chords';
import { mod } from './notes';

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
    case 'm7b5': return { ninths: [0, 2], fifths: [6] }; // b3 b5 b7 R, or the 9 (locrian #2)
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

/** The two rootless shapes (Bill Evans style): A = 3 · 5/13 · 7 · 9, B = 7 · 9 · 3 · 5/13. Diminished: any inversion. */
export function rootlessShapes(c: Chord): Shape[] {
  if (c.type === 'dim7') return closeShapes(c, 4);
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
    case 'm7b5': return { tones: [0, 3, 5, 6, 8, 10], odd: [2] };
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

/** A major (or minor) triad on a degree of a dominant, and what it adds. */
interface UpperTriad { name: string; rels: number[]; altered: boolean }
const II: UpperTriad = { name: 'II', rels: [2, 6, 9], altered: false }; // 9 #11 13
const bVI: UpperTriad = { name: '♭VI', rels: [8, 0, 3], altered: true }; // b13 R #9
const sIVm: UpperTriad = { name: '♯iv', rels: [6, 9, 1], altered: true }; // #11 13 b9

/** Which upper-structure triads suit a dominant, from what's written on it. */
function upperTriads(c: Chord): UpperTriad[] {
  const f = c.flags;
  if (plainDominant(c)) return [II, bVI, sIVm];
  if (f.alt || f.s9 || f.b13 || c.fifths.includes(8)) return [bVI]; // b13 / #9
  if (f.b9) return [sIVm]; // b9 with the natural 13
  return [II]; // 9, #11, 13
}

/**
 * Upper structures: on a dominant the left hand plays the tritone (3 and 7) and the right hand a triad above it,
 * any inversion: II for 9 #11 13, ♭VI for b13 #9, ♯iv minor for 13 b9 #11. Other chords use rootless A/B.
 */
export function upperShapes(c: Chord): Shape[] {
  if (!c.dominant || c.third !== 4 || c.type !== '7') return rootlessShapes(c);
  const out: Shape[] = [];
  for (const t of upperTriads(c)) {
    for (const lh of [[c.third, c.seventh], [c.seventh, c.third]]) {
      for (let i = 0; i < 3; i++) {
        const tri = [...t.rels.slice(i), ...t.rels.slice(0, i)];
        out.push({ name: `${t.name} triad`, rels: [...lh, ...tri], primary: true });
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
  const ninths = c.type === 'm7b5' ? [5, 8, 2] : n9.filter((n) => n !== 0);
  const out: Shape[] = [];
  for (const n of ninths) {
    for (const f of fifths) {
      const primary = n === ninths[0] && f === fifths[0];
      for (const [low, other, name] of [[c.seventh, c.third, 'R·7 spread'], [c.third, c.seventh, 'R·3 spread']] as const) {
        for (const rh of inversions([other, n, f])) out.push({ name, rels: [0, low, ...rh], primary });
      }
    }
  }
  const shapes = dedupe(whole(out, 5));
  return shapes.length ? shapes : fallbackShapes(c, 5);
}

/**
 * Six notes, root on the bottom. Minor chords: Kenny Barron's two stacks of 5ths a half step apart, R 5 9 | ♭3 7 11
 * (Dm11: D A E | F C G), or the root and 5th under a close right hand. Major: the root and 5th under 3 7 9 13
 * (the lydian Barron, R 5 9 | 3 7 ♯11, an occasional choice). Dominants: the root, 5th and 7th under the 3rd and
 * two colours; with no natural 5th (altered, ♯5, ♭5) the root and 7th under four. Sixth, augmented-major and
 * diminished chords have only five notes to give: the root under a rootless voicing.
 */
export function sixShapes(c: Chord): Shape[] {
  const out: Shape[] = [];
  const spread = (lh: number[], rh: number[], name: string, primary: boolean) => {
    for (const inv of inversions(rh)) out.push({ name, rels: [...lh, ...inv], primary });
  };
  const { ninths, fifths } = rootlessColors(c);
  if (c.type === 'm7' || c.type === 'm6' || c.type === 'mMaj7') {
    out.push({ name: 'stacked 5ths', rels: [0, 7, 2, 3, c.seventh, 5], primary: true });
    spread([0, 7], [3, c.seventh, 2, 5], 'R·5 spread', true);
    if (c.flags.n13) spread([0, 7], [3, c.seventh, 2, 9], 'R·5 spread (13)', true); // dorian: the 13 for the 11
  } else if (c.type === 'm7b5') {
    spread([0, 6, 10], [3, 5, 8], 'R·♭5·7 spread', true);
  } else if (c.type === 'maj7' && c.fifths.includes(7)) {
    spread([0, 7], [4, 11, 2, 9], 'R·5 spread', true);
    out.push({ name: 'stacked 5ths (lydian)', rels: [0, 7, 2, 4, 11, 6], primary: false });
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
  const shapes = dedupe(whole(out, 6));
  return shapes.length ? shapes : fallbackShapes(c, 5);
}
