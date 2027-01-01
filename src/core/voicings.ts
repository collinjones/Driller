// Voicing drills: what counts as a valid voicing over a chord, how far a hand moves between voicings, and
// which valid voicing to suggest. Intervals are "rels": semitones above the chord root (0..11).
import { bassRel, parseChord, type Chord } from './chords';
import { mod } from './notes';
import { getScale, recommendScale } from './scales';
import {
  bossaShapes, colourFit, COREA, drop2Shapes, herbieShapes, neoSoulShapes, neoSoulWideShapes, QUARTAL_3, scaleStacks, stackInversions, rootlessShapes, shellFourthsShapes, sixShapes, SO_WHAT, spreadShapes, stackShapes, upperShapes,
  closeShapes, plainDominant, resolvesTo, upperTriad, type Shape, biteShapes, drop2Inversions, drop2Passing, drop2Scale, PASSING_DIM, scaleFourths, upperThirds } from './voicingShapes';

export { rootlessColors, rootlessShapes, type Shape } from './voicingShapes';

/** 'left': one hand, in the player's left-hand range. 'wide': two hands (or the right hand), in WIDE_RANGE. */
export type Reach = 'left' | 'wide';

/**
 * What makes one valid voicing sound better than another, as costs in semitone-equivalents (a cost of 1 is
 * worth one semitone of hand movement). Each style weighs them differently.
 */
export interface Taste {
  /** Where the voicing likes to sit: its average pitch (MIDI). Kept inside the range. */
  centre: number;
  /** Per semitone the average pitch strays more than 3 from the centre. */
  register: number;
  /** Per semitone the top note leaps more than a whole step: the top of a voicing is heard as a melody. */
  top: number;
  /** Per point of roughness: a half step on top (1), inside the voicing (0.4), a minor 9th between voices (0.5). */
  rough: number;
  /** Per point of colour cost: a non-textbook colour (1), colours that don't suit where the chord goes. */
  colour: number;
}

/**
 * How far a drill goes. 'fundamentals': chord tones, guide tones and the textbook colours (9 and 13); a dominant
 * with nothing written stays unaltered. 'beyond': the player's own colours (altered dominants, sus, #11) and
 * style vocabularies.
 */
export type Level = 'fundamentals' | 'beyond' | 'mine';

export const LEVELS: { id: Level; name: string; blurb: string }[] = [
  { id: 'fundamentals', name: 'Fundamentals', blurb: 'Fundamentals: guide tones, shells and textbook colours (9 and 13). Unaltered dominants.' },
  { id: 'beyond', name: 'Beyond the basics', blurb: 'Beyond the basics: altered dominants, sus and ♯11, and the shapes of particular players.' },
  { id: 'mine', name: 'Mine', blurb: 'Mine: voicings you build to your own rules: notes, root, tones, spacing, width.' },
];

/** Colours a fundamentals drill leaves off a dominant with nothing written: b9, #9, #11, b13. */
const ALTERED = [1, 3, 6, 8];
/** The alterations an altered-dominant drill asks for: b9, #9, b13. */
const ALTERATIONS = [1, 3, 8];

/** A dominant with nothing written that resolves to `next`: an `alterResolving` drill wants it altered. */
export const mustAlter = (drill: VoicingDrill, c: Chord, next?: Chord): boolean =>
  !!drill.alterResolving && plainDominant(c) && !!resolvesTo(c, next);

export const DEFAULT_TASTE: Taste = { centre: 57, register: 0.4, top: 0.5, rough: 2, colour: 1.5 };

export interface VoicingDrill {
  id: string;
  name: string;
  /** Fundamentals or beyond: groups the drill list. Fundamentals never alter a plain dominant. */
  level: Level;
  description: string;
  reach: Reach;
  /** The most notes in a voicing (a drill's chords may use fewer: see voicingSize). */
  size: number;
  /** Rels every voicing must contain. `next` is the chord after: some drills colour a chord by where it goes. */
  required(chord: Chord, next?: Chord): number[];
  /** Rels a voicing may add on top of the required ones. */
  colors(chord: Chord, next?: Chord): number[];
  /** If set, the voicing must be one of these shapes, spanning at most maxSpan. */
  shapes?(chord: Chord, next?: Chord): Shape[];
  /**
   * A voicing (sorted low to high) in the drill's rules, when they reach past its listed shapes (the player's own
   * voicings: any stacking that keeps the rules counts, not only the ones suggested). Overrides matching by shapes.
   */
  match?(sorted: number[], chord: Chord, next?: Chord): Shape | null;
  /** Which spacing rule a voicing with the right notes breaks, in a few words (null: none). */
  whyNot?(sorted: number[], chord: Chord, next?: Chord): string | null;
  /** A voicing's A/B form by the drill's own definition (the player's voicings); else `rootlessForm`'s. */
  formOf?(sorted: number[], chord: Chord): AbForm | null;
  /** A plain dominant that resolves (a 5th down, or a half step down) must take b9, #9 or b13. */
  alterResolving?: boolean;
  /** Widest voicing (semitones, bottom to top) the drill allows and suggests. */
  maxSpan: number;
  /** "an A or B shape": what a shape is called when the notes are right but the shape isn't. */
  shapeWord: string;
  /** Semitones of movement (or cost) above the best option that still count as a smooth move. */
  leeway: number;
  taste: Taste;
  /**
   * The style is the notes, not their stacking: under a looser strictness, another inversion of a shape's notes
   * may bend its shape rule (rootless, shells). Stacking styles (4ths, So What, drop 2…) never bend their shapes.
   */
  looseShapes?: boolean;
  /** A drill with bends (see withBends): the drill as written, which a bent voicing must beat by `bendAt`. */
  strict?: VoicingDrill;
  /** Semitones of movement a bent voicing must save to count (and what a bend adds to a suggestion's cost). */
  bendAt?: number;
  /** The rules that bend (at `bendAt`). */
  bendKinds?: Bend[];
  /** The player freed the A/B form: a chord's picked form doesn't bind. */
  formFree?: boolean;
  /**
   * A drill that walks its shapes (So What up the scale): a new chord starts at home, the first of its shapes, and each
   * bar it goes on takes the next shape up or down (walkVoicing), never the same one held. The scale's order picks the notes:
   * a colour written in the symbol isn't asked for. The shapes in an octave.
   */
  walk?: (chord: Chord) => number;
  /** A walk that goes by turns: the chord, then its passing diminished (`reharm.passingDims` puts that on the chart). */
  passing?: boolean;
}

/** Where the voicings must sit (MIDI, inclusive), and how far the hand can stretch. */
export interface Range {
  lo: number;
  hi: number;
  /** The widest voicing the player's hand plays comfortably (semitones, bottom to top). None = no limit. */
  reach?: number;
}

/** Hand spans to choose from (left hand). The rule of the player's hand: nothing wider is suggested or accepted. */
export const HAND_SPANS: { semis: number; label: string; name: string }[] = [
  { semis: 12, label: 'Octave', name: 'an octave' },
  { semis: 13, label: 'Minor 9th', name: 'a minor 9th' },
  { semis: 14, label: '9th', name: 'a 9th' },
  { semis: 15, label: 'Minor 10th', name: 'a minor 10th' },
  { semis: 16, label: '10th', name: 'a 10th' },
];
export const DEFAULT_HAND_SPAN = 14;
export const handSpanName = (semis: number): string => HAND_SPANS.find((h) => h.semis === semis)?.name ?? `${semis} semitones`;

/**
 * Left-hand comping register: B♭2 to C5. Lower than B♭2 even a major 3rd is mud (and the bass lives there);
 * above C5 the hand runs into the soloist. Close intervals have higher floors: see LOW_INTERVAL_LIMITS.
 */
export const LH_RANGE: Range = { lo: 46, hi: 72 };
/** Two-hand voicings: A2 to C6. */
export const WIDE_RANGE: Range = { lo: 45, hi: 84 };
/** Common left-hand comping ranges to choose from. The first is the default. */
export const LH_RANGE_PRESETS: { id: string; name: string; range: Range }[] = [
  { id: 'full', name: 'B♭2 – C5 · full', range: LH_RANGE },
  { id: 'c3-c5', name: 'C3 – C5 · classic', range: { lo: 48, hi: 72 } },
  { id: 'c3-g4', name: 'C3 – G4 · room for the right hand', range: { lo: 48, hi: 67 } },
  { id: 'd3-a4', name: 'D3 – A4 · centred', range: { lo: 50, hi: 69 } },
];
/** Two-hand ranges to choose from: how much of the piano two-hand voicings may use. The first is the default. */
export const WIDE_RANGE_PRESETS: { id: string; name: string; range: Range }[] = [
  { id: 'full', name: 'A2 – C6 · full', range: WIDE_RANGE },
  { id: 'c3-c6', name: 'C3 – C6 · clear bass', range: { lo: 48, hi: 84 } },
  { id: 'a2-a5', name: 'A2 – A5 · darker', range: { lo: 45, hi: 81 } },
  { id: 'c3-a5', name: 'C3 – A5 · compact', range: { lo: 48, hi: 81 } },
];
/** A range narrower than this leaves 4-note voicings no room to move. */
export const MIN_RANGE_SPAN = 14;
/** Two hands: a 6-note spread needs two octaves, and room to move. */
export const MIN_WIDE_SPAN = 24;
/** Custom two-hand ranges: C2 to C7. */
export const WIDE_LIMITS: Range = { lo: 36, hi: 96 };

/** Keep a range playable: if it's too narrow, move the end that wasn't just changed. */
export function fixRange(lo: number, hi: number, changed: 'lo' | 'hi', min = MIN_RANGE_SPAN): Range {
  if (hi - lo >= min) return { lo, hi };
  return changed === 'lo' ? { lo, hi: lo + min } : { lo: hi - min, hi };
}

/** The range a drill is graded in: the player's left-hand range, or the two-hand range (WIDE_RANGE unless chosen) for two-hand drills. */
export const drillRange = (drill: VoicingDrill, leftHand: Range, wide: Range = WIDE_RANGE): Range => (drill.reach === 'wide' ? wide : leftHand);

/** Suggested voicings fit under one hand (drills without shapes). */
export const MAX_SPAN = 12;
/**
 * Low-interval limits: the lowest note an interval (in semitones) can start on at the bottom of a voicing
 * before it sounds muddy. Wider intervals are fine anywhere in the range.
 */
export const LOW_INTERVAL_LIMITS: Record<number, number> = { 1: 52, 2: 51, 3: 48, 4: 46 }; // E3, Eb3, C3, Bb2

const guideRels = (c: Chord): number[] => [c.third, c.seventh];

/** Every colour tone the rootless shapes use over a chord, besides the 3rd and 7th. */
export function colorTones(c: Chord): number[] {
  const out = new Set(rootlessShapes(c).flatMap((sh) => sh.rels));
  for (const r of guideRels(c)) out.delete(r);
  return [...out].sort((a, b) => a - b);
}

/**
 * The colours a chord symbol spells out (b9, 9, #9, 11, #11, b13, 13): G7#9 asks for the #9, G13b9 for the 13 and the
 * b9, Am9 for the 9 (a plain Am7 may leave it out).
 */
export function writtenColours(c: Chord): number[] {
  const f = c.flags;
  return [f.b9 && 1, f.n9 && 2, f.s9 && 3, f.n11 && 5, f.s11 && 6, f.b13 && 8, f.n13 && 9].filter((r): r is number => typeof r === 'number');
}

/**
 * The colours a voicing must carry: what the symbol spells out, and on a half-diminished chord its 11, written or
 * not (Bm7♭5 without the E is just a bare chord).
 */
export function wantedColours(c: Chord): number[] {
  const want = writtenColours(c);
  return c.type === 'm7b5' && !c.no11 && !want.includes(5) ? [...want, 5] : want;
}

/**
 * A written colour is played: of a style's shapes, keep those holding the most of what the symbol spells out
 * (drop 2's R 3 5 7 isn't a B7#9), and a half-diminished chord's 11. A style with no shape holding any of them
 * (the shells) keeps them all.
 */
function withWritten(all: Shape[], c: Chord): Shape[] {
  const want = wantedColours(c);
  if (!want.length) return all;
  const score = (sh: Shape) => want.filter((r) => sh.rels.includes(r)).length;
  const best = Math.max(0, ...all.map(score));
  if (!best) return all;
  const kept = all.filter((sh) => score(sh) === best);
  // the textbook choice among what's left is primary, even if the style's first choice was dropped: the cheapest of
  // what's left, the others keeping their cost
  if (kept.some((sh) => sh.primary)) return kept;
  const least = Math.min(...kept.map((sh) => sh.odd ?? 1));
  return kept.map((sh) => ((sh.odd ?? 1) === least ? { ...sh, primary: true, odd: undefined } : sh));
}

/**
 * A slash chord's bass in a shape that plays the root (Emaj7/D#: D#): the root's note is the bass, at the bottom.
 * A bass already in the shape trades places with a root on the bottom (shell R·3·7: D# G# E), or moves under a root
 * higher up; one that isn't in the shape takes the root's place (D/C's R·3·6: C F# B). Exact spacing (`gaps`) stays only where the bass simply replaces a
 * root that was already on the bottom. Shapes without the root (rootless) are left alone.
 */
export function slashShape(sh: Shape, c: Chord): Shape {
  const b = bassRel(c);
  if (!b || !sh.rels.includes(0) || sh.rels[0] === b) return sh;
  const had = sh.rels.includes(b);
  // a root on the bottom trades places with the bass (R·3·7 → D# G# E); a root higher up stays, the bass moving under it
  const rels = had && sh.rels[0] === 0 ? sh.rels.map((r) => (r === 0 ? b : r === b ? 0 : r))
    : [b, ...sh.rels.filter((r) => r !== (had ? b : 0))];
  const keepGaps = !had && sh.rels[0] === 0;
  const { gaps, ...rest } = sh;
  return { ...rest, rels, ...(keepGaps && gaps ? { gaps } : {}) };
}

/** A drill's shapes over a slash chord: each with the bass in the root's place (`slashShape`), duplicates dropped. */
function slashShapes(all: Shape[], c: Chord): Shape[] {
  if (!bassRel(c)) return all;
  const seen = new Set<string>();
  return all.map((sh) => slashShape(sh, c)).filter((sh) => {
    const k = sh.rels.join() + '|' + (sh.gaps?.join() ?? '');
    return !seen.has(k) && !!seen.add(k);
  });
}

/** A drill defined by its shapes: required = the rels every shape has, colours = the rest. */
function shapeDrill(d: Omit<VoicingDrill, 'required' | 'colors' | 'leeway' | 'taste'> & { leeway?: number; taste?: Partial<Taste> }): VoicingDrill {
  const own = d.shapes!;
  // the rules list only shapes the drill's width can hold: a wider stacking is never suggested or accepted
  const fits = (c: Chord) => { const all = slashShapes(own(c), c); const ok = all.filter((sh) => shapeSpan(sh) <= d.maxSpan); return ok.length ? ok : all; };
  const shapes = (c: Chord, next?: Chord): Shape[] => {
    const all = fits(c);
    if (!plainDominant(c)) return withWritten(all, c);
    // altered drills: a dominant that resolves takes at least one alteration
    if (d.alterResolving && resolvesTo(c, next)) {
      const altered = all.filter((sh) => sh.rels.some((r) => ALTERATIONS.includes(r)));
      return altered.length ? altered : all;
    }
    if (d.level === 'beyond') return all;
    // fundamentals: a plain dominant keeps its natural colours (if the style has any shape without alterations)
    const natural = all.filter((sh) => !sh.rels.some((r) => ALTERED.includes(r)));
    return natural.length ? natural : all;
  };
  return { ...d, shapes, leeway: d.leeway ?? 2, taste: { ...DEFAULT_TASTE, ...d.taste }, ...fromShapes(shapes) };
}

/** A drill that walks its shapes (five notes in two hands, unless it says), one a bar (see VoicingDrill.walk). */
function walkDrill(d: Pick<VoicingDrill, 'id' | 'name' | 'description' | 'shapeWord'> & Partial<Pick<VoicingDrill, 'reach' | 'size' | 'maxSpan' | 'level' | 'taste' | 'passing'>>
  & { shapes: (c: Chord, scale: number[]) => Shape[] }): VoicingDrill {
  const shapes = (c: Chord): Shape[] => d.shapes(c, getScale(recommendScale(c)).rels);
  return {
    level: 'beyond', reach: 'wide', size: 5, maxSpan: 26, taste: { ...DEFAULT_TASTE, centre: 62 }, ...d, shapes, leeway: 0,
    ...fromShapes(shapes), walk: (c) => shapes(c).length,
  };
}

/** A shape drill's required tones (what every shape holds) and colours (the rest), read off its shapes. */
function fromShapes(shapes: (c: Chord, next?: Chord) => Shape[]): Pick<VoicingDrill, 'required' | 'colors'> {
  const required = (c: Chord, next?: Chord) => {
    const all = shapes(c, next);
    return all.length ? all[0].rels.filter((r) => all.every((sh) => sh.rels.includes(r))).sort((a, b) => a - b) : [];
  };
  return {
    required,
    colors: (c, next) => {
      const req = new Set(required(c, next));
      return [...new Set(shapes(c, next).flatMap((sh) => sh.rels))].filter((r) => !req.has(r)).sort((a, b) => a - b);
    },
  };
}

/** Bud Powell's two-note shells, root on the bottom: R·7, R·10 (the 3rd an octave up) or R·3. */
function shell2Shapes(c: Chord): Shape[] {
  return [
    { name: 'R·7', rels: [0, c.seventh], primary: true },
    { name: 'R·10', rels: [0, c.third], primary: true, gaps: [1] }, // before R·3: its spacing is exact
    { name: 'R·3', rels: [0, c.third], primary: true },
  ];
}

/** Three-note bebop shells, root on the bottom: R·3·7, or R·7·10 (the 3rd up an octave). */
function shellShapes(c: Chord): Shape[] {
  return [
    { name: 'R·3·7', rels: [0, c.third, c.seventh], primary: true },
    { name: 'R·7·10', rels: [0, c.seventh, c.third], primary: true },
  ];
}

const DRILL_LIST: VoicingDrill[] = [
  {
    id: 'lh-guide-pairs',
    name: 'Guide-tone pairs',
    level: 'fundamentals',
    description: 'Left hand plays the 3rd and 7th of each chord, no root. At each change keep your hand as still as possible: one note usually holds or moves a half step.',
    reach: 'left',
    size: 2,
    required: guideRels,
    colors: () => [],
    maxSpan: MAX_SPAN,
    shapeWord: 'a guide-tone pair',
    leeway: 0,
    taste: DEFAULT_TASTE,
  },
  shapeDrill({
    id: 'lh-shells-2',
    name: 'Shells, 2 notes · Bud Powell',
    level: 'fundamentals',
    description: 'Two notes: the root on the bottom and one guide tone above it. R·7 (root and 7th), R·3, or R·10 (the 3rd an octave up, if your hand span reaches a 10th). Low, sparse and percussive, Bud Powell\'s left hand under the line.',
    reach: 'left',
    size: 2,
    shapes: shell2Shapes,
    maxSpan: 16,
    shapeWord: 'a shell (R·7, R·3 or R·10)',
    taste: { centre: 52, top: 0.3 },
  }),
  shapeDrill({
    id: 'lh-shells-3',
    name: 'Shells, 3 notes · bebop',
    level: 'fundamentals',
    description: 'Three notes, one each of root, 3rd and 7th, root on the bottom: R·3·7, or R·7·10 with the 3rd on top (the bebop 10th, only if your hand span reaches a 10th). Low and sparse, out of the way of the line.',
    reach: 'left',
    size: 3,
    shapes: shellShapes,
    looseShapes: true,
    maxSpan: 16,
    shapeWord: 'a shell (R·3·7 or R·7·10)',
    taste: { centre: 53, top: 0.3 },
  }),
  shapeDrill({
    id: 'lh-rootless-4',
    name: 'Rootless A/B · Wynton Kelly, Bill Evans',
    level: 'fundamentals',
    description: 'Four notes, no root, in the two rootless shapes: A = 3 · 5 or 13 · 7 · 9, B = 7 · 9 · 3 · 5 or 13. Move to the closest one at each change; on a ii–V–I that means switching between A and B. Dominants take the natural 9 and 13 unless the chart writes an alteration. Half-diminished chords always take the 11, beside the ♭3: ♭3 11 ♭5 ♭7 (Bm7♭5: D E F A) or ♭7 ♭3 11 ♭5.',
    reach: 'left',
    size: 4,
    shapes: rootlessShapes,
    looseShapes: true,
    maxSpan: 11,
    shapeWord: 'an A or B shape',
  }),
  shapeDrill({
    id: 'lh-rootless-alt',
    name: 'Rootless A/B, altered dominants',
    level: 'beyond',
    description: 'The same A and B shapes, but every dominant that resolves (V to I, or a tritone sub) must be altered: at least one of ♭9, ♯9 or ♭13. Into a minor chord, ♭9 with ♭13 is the classic sound; into major, try ♭9 with the 13, or the 9 with ♭13. A dominant that doesn\'t resolve is yours to colour either way.',
    reach: 'left',
    size: 4,
    shapes: rootlessShapes,
    looseShapes: true,
    alterResolving: true,
    maxSpan: 11,
    shapeWord: 'an A or B shape',
  }),
  shapeDrill({
    id: 'lh-quartal',
    name: 'Fourths · McCoy Tyner',
    level: 'beyond',
    description: 'Left hand plays three notes stacked in 4ths (a tritone may stand in for one 4th, or a 3rd go on top), from the chord\'s scale, with its 3rd or 7th. On minor chords, pure dorian 4ths with neither are fine: that\'s the modal sound. Keep the shape and slide it.',
    reach: 'left',
    size: 3,
    shapes: (c) => stackShapes(c, QUARTAL_3),
    maxSpan: 11,
    shapeWord: 'a stack of 4ths',
    taste: { centre: 58, top: 0.4 },
  }),
  walkDrill({
    id: 'lh-fourths-scale',
    name: 'Fourths up the scale · left hand',
    description: 'Three notes in 4ths moved step by step through the chord\'s scale, a chord a bar: on Dm7, D G C, then E A D, F B E and on up the octave, then back. One 4th in the scale is a tritone, so some of the chords darken. Minor chords start on the root, others on the 3rd.',
    reach: 'left',
    size: 3,
    maxSpan: 12,
    shapes: (c, scale) => scaleFourths(c, scale, 3),
    shapeWord: 'three 4ths on this scale',
  }),
  shapeDrill({
    id: 'lh-bite',
    name: 'Half-step voicings · Thelonious Monk',
    level: 'beyond',
    description: 'Three notes with a half step at the bottom and a 3rd over it: small, sharp-edged and never muddy. Cmaj7: B C E. Dm7: E F A. G7: E F A too, now its 13, 7th and 9th. G7alt: B♭ B E♭. Bm7♭5: E F A again. G7♭9: E F A♭ or G A♭ B.',
    reach: 'left',
    size: 3,
    shapes: biteShapes,
    maxSpan: 11,
    shapeWord: 'a half step with a 3rd on top',
    taste: { centre: 60, rough: 0.2 },
  }),
  shapeDrill({
    id: 'wide-so-what',
    name: '"So What" voicings · Bill Evans, McCoy Tyner',
    level: 'beyond',
    description: 'Two hands, five notes: three 4ths with a major 3rd on top (D G C F A on Dm7). On dominants, a tritone then 4ths (F B E A D on G7). Split it 2 + 3 between the hands.',
    reach: 'wide',
    size: 5,
    shapes: (c) => stackShapes(c, SO_WHAT),
    maxSpan: 22,
    shapeWord: 'a So What stack',
    leeway: 3,
    taste: { centre: 62 },
  }),
  walkDrill({
    id: 'wide-so-what-scale',
    name: 'So What up the scale',
    description: 'The So What shape moved step by step through the chord\'s scale, a chord a bar: on Dm7, D G C F A, then E A D G B, F B E A C and on up the octave, then back down. Every note moves to the next note of the scale, so some 4ths become tritones and some chords bite. Left hand two notes, right hand three. Made for a chord that lasts: try it on 16 bars of minor, major or lydian.',
    shapes: scaleStacks,
    shapeWord: 'a So What stack on this scale',
  }),
  walkDrill({
    id: 'wide-so-what-inv',
    name: 'So What inversions',
    description: 'One So What chord turned over, a bar at a time: every note moves up to the next of the chord\'s own five notes (Dm7: D G C F A, F A D G C, G C F A D…), up the octave and back. Same five notes, five sounds. Two hands.',
    shapes: stackInversions,
    shapeWord: 'an inversion of the So What chord',
  }),
  walkDrill({
    id: 'wide-fourths-scale',
    name: 'Fourths up the scale · two hands',
    description: 'Five notes, all in 4ths, moved step by step through the chord\'s scale, a chord a bar: on Cmaj7, E A D G C, then F B E A D and on up the octave, then back. Home is on the chord\'s 3rd: a 6/9 chord. Look for where the tritone falls in each. Left hand two notes, right hand three.',
    shapes: (c, scale) => scaleFourths(c, scale, 5),
    shapeWord: 'five notes in 4ths on this scale',
  }),
  shapeDrill({
    id: 'wide-herbie',
    name: 'Fourths & sus · Herbie Hancock',
    level: 'beyond',
    description: 'Four notes in 4ths with a 3rd on top, or a tritone then 4ths on dominants. Plain dominants may go sus (the 4th in place of the 3rd), the Maiden Voyage sound. Two hands, or a big left hand.',
    reach: 'wide',
    size: 4,
    shapes: herbieShapes,
    maxSpan: 17,
    shapeWord: 'a 4ths shape',
    taste: { centre: 61, rough: 1, colour: 2 },
  }),
  shapeDrill({
    id: 'lh-corea',
    name: 'Seconds & fourths · Chick Corea',
    level: 'beyond',
    description: 'Left hand plays four notes from the chord\'s scale built from 2nds and 4ths (at least one of each), inside an octave: bright, open clusters. Major chords may take the ♯11 (lydian).',
    reach: 'left',
    size: 4,
    shapes: (c) => stackShapes(c, COREA),
    maxSpan: 11,
    shapeWord: 'a 2nds-and-4ths shape',
    taste: { centre: 60, rough: 0.6 },
  }),
  shapeDrill({
    id: 'lh-neo-soul',
    name: 'Neo-soul · 11ths & 13ths',
    level: 'beyond',
    description: 'Four notes, no root, with the 11 and 13 in the sound whether the chart writes them or not, any inversion. Minor: ♭3 ♭7 9 11 (Dm7: C E F G). Major: 3 7 9 13 (Cmaj7: B D E A), or 6/9. Dominants: 3 7 9 13, or 13sus, IV over V (G7: F A C E). Half-diminished: ♭3 ♭5 ♭7 11 (Bm7♭5: D F A E). Written alterations take the plain rootless shapes.',
    reach: 'left',
    size: 4,
    shapes: neoSoulShapes,
    maxSpan: 11,
    shapeWord: 'a neo-soul shape (11ths and 13ths)',
    taste: { centre: 58, rough: 0.5 },
  }),
  shapeDrill({
    id: 'wide-drop2',
    name: 'Drop 2 · sax-section voicings',
    level: 'fundamentals',
    description: 'Four notes in drop 2: take a close voicing (R 3 5 7, or 9 3 5 7) and drop the second note from the top an octave. The lead (top) note carries the line, so keep it moving smoothly. Two hands.',
    reach: 'wide',
    size: 4,
    shapes: drop2Shapes,
    maxSpan: 17,
    shapeWord: 'a drop-2 voicing',
    taste: { centre: 62, top: 0.8 },
  }),
  walkDrill({
    id: 'wide-drop2-inv',
    name: 'Drop 2 inversions',
    description: 'One chord in drop 2 with each of its notes on top in turn, a bar at a time: the root on top, then the 3rd, the 5th, the 7th (or 6th), and back down. One note in the left hand, three in the right.',
    size: 4,
    maxSpan: 19,
    shapes: drop2Inversions,
    shapeWord: 'this chord in drop 2',
  }),
  walkDrill({
    id: 'wide-drop2-dim',
    name: 'Drop 2 inversions, diminished between',
    description: 'One chord in drop 2, an inversion a bar, with a diminished 7th on beat 3 leading to the next: C7, B°7, C7 with the 3rd on top, B°7, and so on up and back. The diminished is the chord\'s own V7♭9 without its root, so it always pulls to the next inversion. One note in the left hand, three in the right.',
    size: 4,
    maxSpan: 19,
    passing: true,
    shapes: drop2Passing,
    shapeWord: 'this chord or its passing diminished in drop 2',
  }),
  walkDrill({
    id: 'wide-drop2-scale',
    name: 'Drop 2 up the scale, with diminished',
    description: 'Block chords under a scale, a chord a bar: the chord itself under its own notes, a diminished 7th under the notes between. On C6 the top goes C D E F G A♭ A B, and the chords are C6 and B°7 by turns. The diminished chord is the V in disguise, so it keeps leaning home. A major 7th plays its 6th.',
    size: 4,
    maxSpan: 19,
    shapes: drop2Scale,
    shapeWord: 'the chord or its passing diminished in drop 2',
  }),
  shapeDrill({
    id: 'wide-basie',
    name: 'Stabs · Count Basie',
    level: 'fundamentals',
    description: 'Three-note voicings up high (3, 7 and one colour, close together), played short and sparse like Basie comping behind the band. Right hand, around G4.',
    reach: 'wide',
    size: 3,
    shapes: (c) => closeShapes(c, 3),
    maxSpan: 11,
    shapeWord: 'close position',
    taste: { centre: 68, top: 0.6 },
  }),
  shapeDrill({
    id: 'wide-bossa',
    name: 'Guitar voicings · bossa nova',
    level: 'beyond',
    description: 'Four notes of 3 · 7 · 9 · 13 (or 5), spread like a guitar: drop 2 or drop 3. Mid register, smooth inner voices. Two hands, or a big left hand. The rhythm is free here; try a bossa pattern.',
    reach: 'wide',
    size: 4,
    shapes: bossaShapes,
    maxSpan: 20, // drop 3 on a dominant (3 up to 13 over two octaves) is 20 wide
    shapeWord: 'a drop-2 or drop-3 voicing',
    taste: { centre: 62 },
  }),
  shapeDrill({
    id: 'wide-shells',
    name: 'Shells, 3 notes · two hands',
    level: 'fundamentals',
    description: 'Three notes across two hands: the root low in the left hand, the 3rd and 7th in the right, either one on top. At each change the right hand goes to the closest 3rd and 7th: on a ii–V–I one note holds and the other falls a half step.',
    reach: 'wide',
    size: 3,
    shapes: shellShapes,
    maxSpan: 28,
    shapeWord: 'the root under the 3rd and 7th',
    taste: { centre: 58, top: 0.6 },
  }),
  shapeDrill({
    id: 'wide-spread',
    name: 'Spreads, 5 notes · Bill Evans',
    level: 'fundamentals',
    description: 'Two hands, five notes. Left hand: the root and 7th (or the root and 3rd). Right hand: the other guide tone with the 9 and the 5 or 13, close together, in an inversion that starts within a 5th of the left hand, with no half step on top (Cmaj7: C B | E A D). Half-diminished chords take the 11 for the 9 (the ♭13 may join it). Keep the top note moving smoothly.',
    reach: 'wide',
    size: 5,
    shapes: spreadShapes,
    maxSpan: 28,
    shapeWord: 'a spread (R·7 or R·3 below, three notes above)',
    leeway: 3,
    taste: { centre: 60, top: 0.7 },
  }),
  shapeDrill({
    id: 'wide-shell-4ths',
    name: 'Shell + 4ths · two hands',
    level: 'fundamentals',
    description: 'Two hands, five notes, no root, close together. Left hand: the 3rd and 7th (or 7th and 3rd). Right hand: three notes just above. The hands at most a 5th apart. Minor: 5 R 11 over 7·3, or 9 5 R over 3·7 (Dm11: C F | A D G, Dm9: F C | E A D). Dominant: 9 5 R (G9: B F | A D G). Major: 3 and 6 below, 9 5 7 on top (Cmaj7: E A | D G B). Altered dominants: ♯9 ♭13 ♭9 (G7alt: B F | B♭ E♭ A♭). Half-diminished: ♭5 R 11 over 7·3, or R 11 ♭13 over 3·7 (Bm7♭5: A D | F B E, D A | B E G).',
    reach: 'wide',
    size: 5,
    shapes: shellFourthsShapes,
    maxSpan: 30,
    shapeWord: 'a shell + 4ths (3·7 or 7·3 below, three notes close above)',
    leeway: 3,
    taste: { centre: 62, top: 0.7 },
  }),
  shapeDrill({
    id: 'wide-six',
    name: 'Six notes · Kenny Barron',
    level: 'beyond',
    description: 'Two hands, six notes, root on the bottom. Minor chords: Kenny Barron\'s stacked 5ths, R 5 9 | ♭3 ♭7 11 (Dm11: D A E | F C G). Major: the lydian Barron, R 5 9 | 3 7 ♯11 (C G D | E B F♯). Dominants: root, 5th and 7th under the 3rd and two colours (G D F | B E A), or the root and 7th under four when the 5th is altered (G F | B E♭ A♭ B♭). Sixth and diminished chords take five.',
    reach: 'wide',
    size: 6,
    shapes: sixShapes,
    maxSpan: 32,
    shapeWord: 'a six-note spread',
    leeway: 4,
    taste: { centre: 60, top: 0.7 },
  }),
  shapeDrill({
    id: 'wide-upper',
    name: 'Upper-structure triads',
    level: 'beyond',
    description: 'Five notes: a pair in the left hand, a triad in the right. Dominants: the tritone (3 and 7), the triad right on top of it (the inversion that starts on the first triad tone above): II (9 ♯11 13), ♭VI (♭13 R ♯9) or ♯iv minor (♯11 13 ♭9); into a minor chord, the plan reaches for ♭VI. Major 7ths: V over 3·6 (B♭maj7: D G | F A C), or II over 3·7 (lydian). Minor 7ths: ♭VII over ♭3·5 (Cm7: E♭ G | B♭ D F), or IV over ♭3·♭7 (dorian). 7sus: ♭VII over root and 5th (D7sus: D A | C E G). Off the dominant the triad may take any inversion. Other chords: four notes, rootless A/B.',
    reach: 'wide',
    size: 5,
    shapes: upperShapes,
    maxSpan: 24,
    shapeWord: 'an upper structure (a pair + a triad)',
    leeway: 3,
    taste: { centre: 62 },
  }),
  walkDrill({
    id: 'wide-upper-thirds',
    name: 'Upper structures in minor 3rds',
    description: 'A ♭9 dominant with the 13 comes from the diminished scale, where everything repeats every minor 3rd. So one upper structure gives you four: play it, then move both hands up a minor 3rd, a bar at a time (C13♭9: E B♭ | D♭ G♭ A, then G D♭ | E A C). It is the same chord all the way up.',
    shapes: upperThirds,
    shapeWord: 'the upper structure, a minor 3rd along',
  }),
  shapeDrill({
    id: 'wide-neo-soul',
    name: 'Neo-soul · two hands',
    level: 'beyond',
    description: 'Six notes. Left hand: the root and 7th (root and 5th on sixth chords). Right hand: four notes close together with the 11 and 13, within a 5th of the left hand, no half step on top. Dm7: D C | E F G A. G7: G F | A B D E, or 13sus: G F | A C D E. Cmaj7: C B | D E G A. C6: C G | A D E (five). Written alterations take the six-note spreads.',
    reach: 'wide',
    size: 6,
    shapes: neoSoulWideShapes,
    maxSpan: 30,
    shapeWord: 'a neo-soul spread (R·7 below, four notes with the 11 or 13 above)',
    leeway: 4,
    taste: { centre: 60, top: 0.7, rough: 0.6 },
  }),
];

export const VOICING_DRILLS: Record<string, VoicingDrill> = Object.fromEntries(DRILL_LIST.map((d) => [d.id, d]));

/**
 * How firmly a drill's preference rules hold. 'strict': as written. 'flexible' and 'loose': a preference rule may
 * bend when keeping it costs a big move: a bent voicing counts if it moves at least `BEND_AT` semitones less than
 * the smoothest voicing that keeps the rule (or the plan ahead, which prices each bend at that much, picks it).
 * Fixed rules (range, hand span, mud) and the style's own (its notes, width) never bend.
 */
export type Strictness = 'strict' | 'flexible' | 'loose';
export const STRICTNESS: { id: Strictness; name: string; tip: string }[] = [
  { id: 'strict', name: 'Strict', tip: 'Every rule as written.' },
  { id: 'flexible', name: 'Flexible', tip: 'A preference rule may break when keeping it costs a jump of 4 semitones or more.' },
  { id: 'loose', name: 'Loose', tip: 'A preference rule may break when breaking it saves 2 semitones or more.' },
];
export const isStrictness = (x: unknown): x is Strictness => STRICTNESS.some((s) => s.id === x);
/** What a bend must save, per strictness (semitones of movement). */
export const BEND_AT: Record<Exclude<Strictness, 'strict'>, number> = { flexible: 4, loose: 2 };
/**
 * The preference rules that can bend: 'root' (a free colour gives way to the root), 'shape' (another inversion of
 * a shape's notes: looseShapes drills), 'form' (the other A/B form than the one picked for the chord), 'alter' (a
 * resolving dominant left unaltered, in a drill that alters it).
 */
export type Bend = 'root' | 'shape' | 'form' | 'alter';

export const BENDS: Bend[] = ['root', 'shape', 'form', 'alter'];
/**
 * How the player holds each of those rules, per drill: 'dial' (default) bends it at the strictness chosen, 'keep'
 * never bends it, 'free' allows it always (part of the drill as the player has it; a little dearer than the style's
 * own, so suggested where it saves movement, never graded as a bend). Root 'free' is the old Root OK.
 */
export type RuleMode = 'dial' | 'keep' | 'free';
export type RuleModes = Partial<Record<Bend, RuleMode>>;
export const isRuleMode = (x: unknown): x is RuleMode => x === 'dial' || x === 'keep' || x === 'free';

/**
 * A drill id says how it's played: `lh-rootless-4@flexible~root:free,form:keep` (strictness after `@`, rule modes
 * after `~`; Strict and 'dial' are left out). `+root` is the old spelling of `~root:free`.
 */
export const ROOT_SUFFIX = '+root';
export const STRICT_SEP = '@';
const MODE_SEP = '~';

interface DrillIdParts { base: string; level: Strictness; modes: RuleModes }

function parseDrillId(id: string): DrillIdParts {
  let rest = id;
  const modes: RuleModes = {};
  const t = rest.indexOf(MODE_SEP);
  if (t >= 0) {
    for (const part of rest.slice(t + 1).split(',')) {
      const [k, v] = part.split(':');
      if (BENDS.includes(k as Bend) && isRuleMode(v)) modes[k as Bend] = v;
    }
    rest = rest.slice(0, t);
  }
  let level: Strictness = 'strict';
  const a = rest.indexOf(STRICT_SEP);
  if (a >= 0) {
    const l = rest.slice(a + 1);
    if (!isStrictness(l)) throw new Error('Unknown strictness ' + id);
    level = l;
    rest = rest.slice(0, a);
  }
  if (rest.endsWith(ROOT_SUFFIX)) { rest = rest.slice(0, -ROOT_SUFFIX.length); modes.root ??= 'free'; }
  return { base: rest, level, modes };
}

const modesText = (modes: RuleModes) => BENDS.filter((k) => modes[k] && modes[k] !== 'dial').map((k) => `${k}:${modes[k]}`).join(',');

/** The player's own voicings (see customVoicings), registered by the app as it loads and after every edit. */
let customDrills: Record<string, VoicingDrill> = {};

/** Replace the player's drills. Cached voicings of the old versions go. */
export function setCustomDrills(list: VoicingDrill[]): void {
  customDrills = Object.fromEntries(list.map((d) => [d.id, d]));
  clearVoicingCaches();
}

/** Every drill, built-in first, then the player's own. */
export const allVoicingDrills = (): VoicingDrill[] => [...DRILL_LIST, ...Object.values(customDrills)];

const plainDrill = (base: string): VoicingDrill | undefined => customDrills[base] ?? VOICING_DRILLS[base];

export const isVoicingDrill = (id: string): boolean => {
  try { return !!plainDrill(parseDrillId(id).base); } catch { return false; }
};

/** The drill's own id, without its strictness or rule modes: what per-drill settings are kept by. */
export const drillBaseId = (id: string): string => parseDrillId(id).base;

/** The strictness an id is graded at. */
export const strictnessOf = (id: string): Strictness => parseDrillId(id).level;

/** The rule modes an id carries (missing: 'dial'). */
export const ruleModesOf = (id: string): RuleModes => parseDrillId(id).modes;

/**
 * The id a session grades: the drill at a strictness, with the player's rule modes (only those its rules have: the
 * player's own voicings set their root). Strict with every rule on the dial: the plain id.
 */
export function drillIdFor(id: string, strictness: Strictness = 'strict', modes: RuleModes = {}): string {
  const base = drillBaseId(id);
  const can = bendableRules(base);
  const mods = modesText(Object.fromEntries(Object.entries(modes).filter(([k]) => can.includes(k as Bend))));
  return base + (strictness === 'strict' ? '' : STRICT_SEP + strictness) + (mods ? MODE_SEP + mods : '');
}

/** The old Root OK: a built-in drill with the root free. */
export const drillIdWithRoot = (id: string, rootOk: boolean): string => drillIdFor(id, strictnessOf(id), { ...ruleModesOf(id), root: rootOk ? 'free' : undefined });

const RULE_CHORDS_AB = ['Dm7', 'G7', 'Cmaj7'];

/** The preference rules a drill has that can bend (or be kept, or freed). */
export function bendableRules(id: string): Bend[] {
  const d = plainDrill(drillBaseId(id));
  if (!d || d.walk) return []; // a walk is its shapes in order: nothing to bend
  const mine = d.id.startsWith('my:');
  return BENDS.filter((k) => k === 'root' ? !mine && !!d.shapes
    : k === 'shape' ? !!d.looseShapes
    : k === 'form' ? RULE_CHORDS_AB.some((s) => voicesAB(d, parseChord(s)))
    : !!d.alterResolving);
}

/** Built drills, per plain drill object (the player's own are rebuilt on every edit), by the rest of their id. */
let builtCache = new WeakMap<VoicingDrill, Map<string, VoicingDrill>>();

export function getVoicingDrill(id: string): VoicingDrill {
  const p = parseDrillId(id);
  const plain = plainDrill(p.base);
  if (!plain) throw new Error('Unknown voicing drill ' + id);
  const can = bendableRules(p.base);
  const free = can.filter((k) => p.modes[k] === 'free');
  const dial = p.level === 'strict' ? [] : can.filter((k) => (p.modes[k] ?? 'dial') === 'dial');
  if (!free.length && !dial.length) return plain;
  let mine = builtCache.get(plain);
  if (!mine) builtCache.set(plain, (mine = new Map()));
  const build = (key: string, make: () => VoicingDrill) => { let d = mine!.get(key); if (!d) mine!.set(key, (d = make())); return d; };
  // the drill as the player has it (free rules in), then the bends the dial allows on top
  const freeModes = Object.fromEntries(free.map((k) => [k, 'free'])) as RuleModes;
  const writtenId = drillIdFor(p.base, 'strict', freeModes);
  const written = free.length ? build(writtenId, () => loosen(plain, free, null, writtenId)) : plain;
  if (!dial.length) return written;
  const fullId = drillIdFor(p.base, p.level, p.modes);
  return build(fullId, () => loosen(written, dial, BEND_AT[p.level as Exclude<Strictness, 'strict'>], fullId));
}

/**
 * The root option: besides its own shapes, a style accepts each one with a colour given up for the root (rootless A
 * 3 5 7 9 → 3 5 7 R), where holding the root saves a jump. Only a colour the rules leave free gives way (an unwritten
 * 9, 13, natural 5, or a half-diminished chord's unwritten 11): never the 3rd or 7th, a written colour, an altered
 * 5th, or the last alteration a resolving dominant must keep. The root sits wherever in the stack it fits. These cost a little more than the style's own, so the root is
 * suggested where it saves movement; it is always accepted. Drills without shapes (guide-tone pairs) are unchanged.
 */
function withRoot(d: VoicingDrill): VoicingDrill {
  const own = d.shapes;
  if (!own) return { ...d, id: d.id + ROOT_SUFFIX };
  const shapes = (c: Chord, next?: Chord): Shape[] => {
    const all = own(c, next);
    // written colours stay; an unwritten half-diminished 11 may give way to the root (Bm7♭5: D F A B)
    const keep = new Set([c.third, c.seventh, ...writtenColours(c), ...c.fifths.filter((f) => f !== 7)]);
    const altered = c.dominant && all.length > 0 && all.every((sh) => sh.rels.some((r) => ALTERATIONS.includes(r)));
    const out = [...all];
    const seen = new Set(all.map((sh) => sh.rels.join()));
    const add = (sh: Shape, rels: number[]) => {
      if (altered && !rels.some((x) => ALTERATIONS.includes(x))) return;
      // over a slash chord the root given room is its bass, on the bottom
      const v: Shape = slashShape({ name: sh.name ? `${sh.name} + R` : '+ R', rels, primary: false, odd: (sh.primary ? 0 : sh.odd ?? 1) + 1, ...(sh.gaps ? { gaps: sh.gaps } : {}) }, c);
      const k = v.rels.join();
      if (seen.has(k)) return;
      if (shapeSpan(v) > d.maxSpan) return;
      seen.add(k);
      out.push(v);
    };
    for (const sh of all) {
      if (sh.rels.includes(0)) continue;
      sh.rels.forEach((r, i) => {
        if (keep.has(r)) return;
        // a shape with exact spacing keeps the root where the colour was; otherwise it may sit anywhere in the stack
        // that fits (Bm7♭5's A shape D E F A, the E given up: D F A B, not D B F A)
        if (sh.gaps) { add(sh, sh.rels.map((x, j) => (j === i ? 0 : x))); return; }
        const rest = sh.rels.filter((_, j) => j !== i);
        for (let p = 0; p <= rest.length; p++) add(sh, [...rest.slice(0, p), 0, ...rest.slice(p)]);
      });
    }
    return out;
  };
  return { ...d, id: d.id + ROOT_SUFFIX, shapes, ...fromShapes(shapes) }; // (its shapes are what `loosen` uses)
}

/** Every order of a list (a shape's notes; at most six). */
function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

/**
 * A drill with some of its preference rules loosened: its own shapes first, then those that break one of `kinds`.
 * `pen` null: the rules are free (the extras are the drill's own, a little dearer than its textbook shapes);
 * a number: they bend (each extra tagged with its rule, priced at what bending must save, so suggestions bend only
 * where it pays), and the result keeps `d` as `strict`, the drill a bend must beat.
 */
function loosen(d: VoicingDrill, kinds: Bend[], pen: number | null, id: string): VoicingDrill {
  const has = (k: Bend) => kinds.includes(k);
  const own = d.shapes;
  const rooted = has('root') && own ? withRoot(d).shapes! : null;
  const key = (sh: Shape) => sh.rels.join() + '|' + (sh.gaps?.join() ?? '');
  const extra = (sh: Shape, bend: NonNullable<Shape['bend']>): Shape => pen === null
    ? { ...sh, primary: false, odd: Math.max(sh.odd ?? 1, (sh.primary ? 0 : sh.odd ?? 1) + 1), bend: undefined, penalty: undefined }
    : { ...sh, primary: false, bend, penalty: pen };
  const shapes = own && ((c: Chord, next?: Chord): Shape[] => {
    const base = own(c, next);
    const seen = new Set(base.map(key));
    const out = [...base];
    const add = (sh: Shape, bend: NonNullable<Shape['bend']>) => {
      const k = key(sh);
      if (seen.has(k) || shapeSpan(sh) > d.maxSpan) return;
      seen.add(k);
      out.push(extra(sh, bend));
    };
    // a resolving dominant the drill alters, left natural: its shapes as if it didn't resolve
    if (has('alter') && mustAlter(d, c, next)) for (const sh of own(c)) add(sh, 'alter');
    if (rooted) for (const sh of rooted(c, next)) add(sh, 'root');
    if (has('shape') && d.looseShapes) {
      for (const sh of base) if (!sh.gaps) for (const rels of permutations(sh.rels)) add({ name: '', rels, primary: false }, 'shape');
    }
    return out;
  });
  // the player's own voicings match any stacking of their rules: an unaltered resolving dominant is the 'alter' rule
  const alter = has('alter') && d.alterResolving;
  const match = d.match && ((sorted: number[], c: Chord, next?: Chord): Shape | null => {
    const m = d.match!(sorted, c, next);
    if (m || !alter || !mustAlter(d, c, next)) return m;
    const loose = d.match!(sorted, c);
    return loose && extra(loose, 'alter');
  });
  // the player's own keep their notes rules, widened on a dominant that may stay natural
  const widen = (c: Chord, next?: Chord) => alter && mustAlter(d, c, next);
  const notes: Pick<VoicingDrill, 'required' | 'colors'> = match ? {
    required: (c, next) => (widen(c, next) ? d.required(c, next).filter((r) => d.required(c).includes(r)) : d.required(c, next)),
    colors: (c, next) => {
      if (!widen(c, next)) return d.colors(c, next);
      const req = new Set(d.required(c, next).filter((r) => d.required(c).includes(r)));
      return [...new Set([...d.required(c, next), ...d.colors(c, next), ...d.required(c), ...d.colors(c)])].filter((r) => !req.has(r)).sort((a, b) => a - b);
    },
  } : shapes ? fromShapes(shapes) : { required: d.required, colors: d.colors };
  const out: VoicingDrill = { ...d, id, ...(shapes ? { shapes } : {}), ...notes, ...(match ? { match } : {}) };
  if (pen === null) {
    if (has('alter')) out.alterResolving = false; // a resolving dominant may stay natural
    if (has('form')) out.formFree = true; // the A/B picks don't bind
  } else {
    Object.assign(out, { strict: d, bendAt: pen, bendKinds: kinds });
  }
  return out;
}

/** How many notes a drill wants over a chord (upper structures use five on dominants, four elsewhere). */
export function voicingSize(drill: VoicingDrill, chord: Chord, next?: Chord): number {
  const shapes = drill.shapes?.(chord, next);
  return shapes?.length ? shapes[0].rels.length : drill.size;
}

const relOf = (midi: number, c: Chord) => mod(midi - c.root.pc, 12);

/** The widest voicing a drill suggests in a range: its own limit, or the hand's reach if that's smaller. */
export const spanLimit = (drill: VoicingDrill, range: Range): number =>
  Math.min(drill.shapes ? drill.maxSpan : MAX_SPAN, range.reach ?? Infinity);

/** The interval from each note of a shape to the next, stacked as closely as its gaps allow. */
function shapeSteps(sh: Pick<Shape, 'rels' | 'gaps'>): number[] {
  return sh.rels.slice(1).map((r, i) => 1 + mod(r - sh.rels[i] - 1, 12) + 12 * (sh.gaps?.[i] ?? 0));
}

/** How wide a shape is when stacked as closely as possible (each note the next one up, plus any gaps). */
export function shapeSpan(sh: Pick<Shape, 'rels' | 'gaps'>): number {
  return shapeSteps(sh).reduce((a, b) => a + b, 0);
}

/**
 * Which hint keys to stripe: the target notes around the suggested voicing (a couple of semitones either side),
 * not every octave of the range. With no suggestion, the whole range.
 */
export function hintWindow(best: number[], range: Range): Range {
  if (!best.length) return range;
  // an exception's voicing may sit outside the range: keep its own notes in the window
  const lo = best[0], hi = best[best.length - 1];
  return { lo: Math.min(lo, Math.max(range.lo, lo - 2)), hi: Math.max(hi, Math.min(range.hi, hi + 2)) };
}

/** The drill's shapes over a chord that fit the hand (all of them if none would). */
export function shapesInReach(drill: VoicingDrill, chord: Chord, range?: Range, next?: Chord): Shape[] {
  const all = drill.shapes?.(chord, next) ?? [];
  if (range?.reach === undefined) return all;
  const fit = all.filter((sh) => shapeSpan(sh) <= range.reach!);
  return fit.length ? fit : all;
}

export interface VoicingCheck {
  /** Notes that don't belong in this drill's voicing of the chord. */
  wrong: number[];
  /** Required rels that are missing. */
  missing: number[];
  /** A pitch class appears twice. */
  doubled: boolean;
  count: number;
  /** Notes the drill wants over this chord. */
  size: number;
  /** Right notes, right number of them. */
  ok: boolean;
  /** Notes outside the register range. */
  below: number[];
  above: number[];
  /** The drill's shape this voicing matches ('' for unnamed shapes), or null. */
  shape: string | null;
  /** Right notes, but not one of the drill's shapes. */
  badShape: boolean;
  /** Rootless A or B (see `voicingForm`): null when the drill doesn't voice in A/B or the notes aren't either. */
  form: AbForm | null;
  /** Right notes and shape, but the chord has a picked form (`chord.form`) and this is the other one. */
  wrongForm: boolean;
  /** The bottom two notes are closer than their low-interval limit allows. */
  muddy: boolean;
  /** Wider than the player's hand span. */
  tooWide: boolean;
  /** A right voicing in itself, but the drill wants this dominant altered (see mustAlter). */
  unaltered: boolean;
  inRange: boolean;
  /** How the rules bend for this chord, when no legal voicing fits the range (null: they don't). */
  stretch: RuleException | null;
  /** This voicing is right only by that exception (outside the range, or muddy where that's allowed). */
  exception: boolean;
  /** The preference rules this voicing bends (a drill at a looser strictness): none for one that keeps them all. */
  bends: Bend[];
}

export function checkVoicing(notes: number[], chord: Chord, drill: VoicingDrill, range: Range, next?: Chord): VoicingCheck {
  if (drill.formFree && chord.form) chord = { ...chord, form: undefined };
  const req = drill.required(chord, next);
  const size = voicingSize(drill, chord, next);
  const allowed = new Set([...req, ...drill.colors(chord, next)]);
  const rels = notes.map((n) => relOf(n, chord));
  const wrong = notes.filter((_, i) => !allowed.has(rels[i]));
  const missing = req.filter((r) => !rels.includes(r));
  const doubled = new Set(rels).size !== rels.length;
  const notesOk = wrong.length === 0 && missing.length === 0 && !doubled && notes.length === size;
  const shape = drill.shapes ? matchShape(notes, chord, drill, next) : null;
  const badShape = notesOk && !!drill.shapes && !shape;
  const form = drill.shapes ? formFrom(shape, notes, chord, drill, next) : null;
  // a picked form is asked for only where the drill can give it in the range
  const otherForm = notesOk && !badShape && !!chord.form && form !== chord.form;
  // at a looser strictness the other form bends the pick, where the drill as written could give the picked one
  const formBent = otherForm && !!drill.bendKinds?.includes('form') && formAvailable(chord, drill.strict!, range, next);
  const wrongForm = otherForm && !formBent && formAvailable(chord, drill, range, next);
  const ok = notesOk && !badShape && !wrongForm;
  const bends: Bend[] = ok ? [...(shape?.bend ? [shape.bend] : []), ...(formBent ? ['form' as const] : [])] : [];
  const unaltered = !ok && mustAlter(drill, chord, next) && checkVoicing(notes, chord, drill, range).ok;
  const stretch = ruleException(chord, drill, range, next);
  const r = stretch?.range ?? range;
  const below = notes.filter((n) => n < r.lo);
  const above = notes.filter((n) => n > r.hi);
  const mud = isMuddy(notes);
  const muddy = mud && stretch?.kind !== 'mud';
  const tooWide = range.reach !== undefined && notes.length > 1 && notes[notes.length - 1] - notes[0] > range.reach;
  const inRange = !below.length && !above.length && !muddy && !tooWide;
  const exception = !!stretch && ok && inRange && (notes.some((n) => n < range.lo || n > range.hi) || mud);
  return {
    wrong, missing, doubled, count: notes.length, size, ok, shape: shape?.name ?? null, badShape, form, wrongForm,
    below, above, muddy, tooWide, unaltered, inRange, stretch, exception, bends,
  };
}

/** The keys of an upper structure's triad in a voicing, from the voicing's shape name ("II triad"); null for other shapes. */
export function triadKeys(notes: number[], shape: string | null, chord: Chord): { sym: string; degree: string; notes: number[] } | null {
  const t = shape ? upperTriad(shape, chord) : null;
  return t && { sym: t.sym, degree: t.degree, notes: [...notes].sort((a, b) => a - b).filter((n) => t.pcs.includes(mod(n, 12))) };
}

/** The upper-structure triad a voicing puts on top, if it's in one of the drill's triad shapes (see `upperTriad`). */
export function voicingTriad(notes: number[], chord: Chord, drill: VoicingDrill, next?: Chord): { sym: string; degree: string; notes: number[] } | null {
  const sorted = [...notes].sort((a, b) => a - b);
  return triadKeys(sorted, drill.shapes ? matchShape(sorted, chord, drill, next)?.name ?? null : null, chord);
}

/** A rootless voicing's form: A has the 3rd at the bottom (3 · 5/13 · 7 · 9), B the 7th (7 · 9 · 3 · 5/13). */
export type AbForm = 'A' | 'B';

/** The form a shape's name gives: "A", "B", and Root OK's "A + R" / "B + R". */
export const shapeForm = (name: string | null | undefined): AbForm | null => {
  const m = name ? /^([AB])(?: \+ R)?$/.exec(name) : null;
  return m ? (m[1] as AbForm) : null;
};

/**
 * A or B read off the notes alone, whatever the drill: four different notes within an octave, no root, holding the
 * 3rd and 7th (the 6th on a 6 chord, the 4th on sus); the 3rd at the bottom is A, the 7th B (Dm7: F A C E is A,
 * C E F A is B). Diminished chords have no A/B (any inversion is the same shape). Null for anything else.
 */
export function rootlessForm(notes: number[], chord: Chord): AbForm | null {
  const s = [...new Set(notes)].sort((a, b) => a - b);
  if (s.length !== 4 || s[3] - s[0] >= 12 || chord.type === 'dim7') return null;
  const rels = s.map((n) => relOf(n, chord));
  if (new Set(rels).size !== 4 || rels.includes(0) || !rels.includes(chord.third) || !rels.includes(chord.seventh)) return null;
  return rels[0] === chord.third ? 'A' : rels[0] === chord.seventh ? 'B' : null;
}

/** Does the drill voice this chord in A/B? Its shapes here are A and B, or it's the player's own one-hand voicing. */
export function voicesAB(drill: VoicingDrill, chord: Chord, next?: Chord): boolean {
  if (!drill.shapes) return false;
  if (drill.formOf) return true;
  if (drill.id.startsWith('my:')) return drill.reach !== 'wide';
  return drill.shapes(chord, next).some((sh) => shapeForm(sh.name));
}

function formFrom(shape: Shape | null, notes: number[], chord: Chord, drill: VoicingDrill, next?: Chord): AbForm | null {
  if (!voicesAB(drill, chord, next)) return null;
  if (drill.formOf) return drill.formOf([...notes].sort((a, b) => a - b), chord);
  // a shape the drill knows names its form; the player's own voicings, and voicings off the drill's shapes
  // (wrong notes, too wide), are read off the notes
  if (shape && !drill.id.startsWith('my:')) return shapeForm(shape.name);
  return rootlessForm(notes, chord);
}

/**
 * A voicing's rootless form, A or B, as the drill sees it: by the shape it matches, or read off the notes when it
 * matches none. Null when the drill doesn't voice this chord in A/B (shells, 4ths, drop 2, diminished…).
 */
/**
 * A repeated chord keeps the voicing before it, unless its bar has an A/B form picked that the held voicing isn't in:
 * each bar's pick stands on its own, so the chord is re-voiced in the picked form.
 */
export function holdsOver(held: number[], chord: Chord, drill: VoicingDrill): boolean {
  return !chord.form || voicingForm(held, chord, drill) === chord.form;
}

export function voicingForm(notes: number[], chord: Chord, drill: VoicingDrill, next?: Chord): AbForm | null {
  if (!notes.length || !drill.shapes) return null;
  const sorted = [...notes].sort((a, b) => a - b);
  return formFrom(matchShape(sorted, chord, drill, next), sorted, chord, drill, next);
}

/** The shape a voicing (sorted low to high) is in, if it's one of the drill's shapes within its span. */
function matchShape(sorted: number[], chord: Chord, drill: VoicingDrill, next?: Chord): Shape | null {
  if (!sorted.length || !drill.shapes || sorted[sorted.length - 1] - sorted[0] > drill.maxSpan) return null;
  if (drill.match) return drill.match(sorted, chord, next);
  const rels = sorted.map((n) => relOf(n, chord));
  const steps = sorted.slice(1).map((n, i) => n - sorted[i]);
  return drill.shapes(chord, next).find((sh) => sh.rels.length === rels.length && sh.rels.every((r, i) => r === rels[i])
    && (!sh.gaps || shapeSteps(sh).every((s, i) => s === steps[i]))) ?? null;
}

function isMuddy(sorted: number[]): boolean {
  if (sorted.length < 2) return false;
  const limit = LOW_INTERVAL_LIMITS[sorted[1] - sorted[0]];
  return limit !== undefined && sorted[0] < limit;
}

export interface Movement {
  /** Total semitones moved, matching voices bottom to top. */
  moved: number;
  /** Notes held exactly (same key). */
  common: number;
}

/**
 * Hand movement from one voicing to the next. Voices are matched in order from the bottom, which gives
 * the smallest total movement for voicings of the same size. When the sizes differ, the smaller voicing's
 * notes are matched (in order) to the larger's where that moves least, and each extra note comes from the
 * nearest note of the smaller one.
 */
export function movement(prev: number[], next: number[]): Movement | null {
  if (!prev.length || !next.length) return null;
  const a = [...prev].sort((x, y) => x - y);
  const b = [...next].sort((x, y) => x - y);
  const common = b.filter((n) => a.includes(n)).length;
  if (a.length === b.length) {
    let moved = 0;
    a.forEach((n, i) => { moved += Math.abs(b[i] - n); });
    return { moved, common };
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  const extra = (n: number) => Math.min(...s.map((x) => Math.abs(x - n)));
  // row[j]: least cost matching the first i notes of s into the first j of l (row 0: no notes of s matched yet)
  const row0 = [0];
  for (let j = 1; j <= l.length; j++) row0.push(row0[j - 1] + extra(l[j - 1]));
  let prevRow = row0;
  for (let i = 1; i <= s.length; i++) {
    const row = [Infinity];
    for (let j = 1; j <= l.length; j++) {
      row.push(Math.min(row[j - 1] + extra(l[j - 1]), prevRow[j - 1] + Math.abs(s[i - 1] - l[j - 1])));
    }
    prevRow = row;
  }
  return { moved: prevRow[l.length], common };
}

function combinations<T>(items: T[], k: number): T[][] {
  if (k <= 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, k - 1).map((c) => [first, ...c]), ...combinations(rest, k)];
}

// ---------------------------------------------------------------- how a voicing sounds

const meanOf = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const topOf = (v: number[]) => v[v.length - 1];

/** Where a drill's voicings like to sit, kept inside the range. */
function centreIn(drill: VoicingDrill, range: Range): number {
  return Math.min(Math.max(drill.taste.centre, range.lo + 6), range.hi - 6);
}

/** Harsh intervals in a voicing (sorted low to high): a half step on top, half steps inside, minor 9ths. */
export function roughness(v: number[]): number {
  let r = 0;
  for (let i = 1; i < v.length; i++) if (v[i] - v[i - 1] === 1) r += i === v.length - 1 ? 1 : 0.4;
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (v[j] - v[i] === 13) r += 0.5;
  return r;
}

/**
 * What a voicing costs on its own, before any movement: register, roughness and colours (the shape's colour
 * choice, and how it suits `next`, the chord it's heading to). In semitone-equivalents.
 */
export function soundCost(v: number[], chord: Chord, drill: VoicingDrill, range: Range, next?: Chord, shape?: Shape | null): number {
  const p = soundParts(v, chord, drill, range, next, shape);
  return p.register + p.rough + p.colour + p.bend;
}

/** `soundCost` part by part (they add up to it): register, roughness, colour, bends. */
export interface SoundParts { register: number; rough: number; colour: number; bend: number }

export function soundParts(v: number[], chord: Chord, drill: VoicingDrill, range: Range, next?: Chord, shape?: Shape | null): SoundParts {
  const t = drill.taste;
  const sh = shape === undefined ? matchShape(v, chord, drill, next) : shape;
  const colour = sh ? (sh.odd ?? (sh.primary ? 0 : 1)) + colourFit(sh.rels, chord, next) : 0;
  return {
    register: t.register * Math.max(0, Math.abs(meanOf(v) - centreIn(drill, range)) - 3),
    rough: t.rough * roughness(v),
    colour: t.colour * colour,
    bend: bendPenalty(v, chord, drill, range, next, sh),
  };
}

/** What bending rules costs a voicing (0 at Strict, or keeping every rule): each bend, at the drill's `bendAt`. */
export function bendPenalty(v: number[], chord: Chord, drill: VoicingDrill, range: Range, next?: Chord, shape?: Shape | null): number {
  if (drill.bendAt === undefined) return 0;
  const sh = shape === undefined ? matchShape(v, chord, drill, next) : shape;
  const form = !!chord.form && !!drill.bendKinds?.includes('form') && formFrom(sh, v, chord, drill, next) !== chord.form && formAvailable(chord, drill.strict!, range, next);
  return (sh?.penalty ?? 0) + (form ? drill.bendAt : 0);
}

/** Cost of a move: semitones moved, plus a top-note leap of more than a whole step. */
function stepCost(a: number[], b: number[], drill: VoicingDrill): number {
  const m = movement(a, b)?.moved ?? Infinity;
  return m + drill.taste.top * Math.max(0, Math.abs(topOf(a) - topOf(b)) - 2);
}

/** A voicing and what it costs (sound, and any bends); `pen`: the bends' part of it. */
interface Candidate { v: number[]; cost: number; pen: number }

/**
 * The exception to the rules for one chord: when no voicing that keeps every rule fits the range, the rules bend
 * in this order, as little as they can, and voicings of the first kind that works count as right:
 * 'register': the range stretches `by` semitones at both ends (at most MAX_STRETCH);
 * 'mud': then a muddy interval at the bottom is allowed too (in the range stretched by `by`, 0 = not stretched).
 * Notes, shapes, the drill's width and the hand span never bend.
 */
export interface RuleException { kind: 'register' | 'mud'; by: number; range: Range }
/** How far the register may stretch: an octave, so any shape the hand can hold finds a place. */
export const MAX_STRETCH = 12;

/**
 * Each drill's voicings, by chord and range. Keyed by the drill itself, not its id: the player's own voicings keep
 * their id through every edit, and each edit builds a new drill.
 */
let cache = new WeakMap<VoicingDrill, Map<string, CandidateSet>>();
/** A chord's voicings; `formless`: the chord's picked form has none in range, so they're every form. */
interface CandidateSet { list: Candidate[]; ex: RuleException | null; formless?: boolean }

/** Forget every drill's cached voicings. */
export function clearVoicingCaches(): void {
  cache = new WeakMap();
}

/** How the rules bend for `chord` in `range` (null: a legal voicing fits). */
export function ruleException(chord: Chord, drill: VoicingDrill, range: Range, next?: Chord): RuleException | null {
  return candidateSet(chord, drill, range, next).ex;
}

/** Voicings of the first rung of the exception ladder that has any (see RuleException). */
function candidates(chord: Chord, drill: VoicingDrill, range: Range, next?: Chord): Candidate[] {
  return candidateSet(chord, drill, range, next).list;
}

/** Whether the chord's picked form (`chord.form`) has voicings in range: then only they're suggested, and asked for. */
export const formAvailable = (chord: Chord, drill: VoicingDrill, range: Range, next?: Chord): boolean =>
  !!chord.form && !candidateSet(chord, drill, range, next).formless;

function candidateSet(chord: Chord, drill: VoicingDrill, range: Range, next?: Chord): CandidateSet {
  if (drill.formFree && chord.form) chord = { ...chord, form: undefined };
  const key = `${chord.sym}|${chord.root.pc}${chord.type}|${chord.form ?? ''}|${range.lo}-${range.hi}/${range.reach ?? ''}|${next?.sym ?? ''}`;
  let mine = cache.get(drill);
  if (!mine) cache.set(drill, (mine = new Map()));
  const hit = mine.get(key);
  if (hit) return hit;
  const stretched = (by: number): Range => ({ ...range, lo: range.lo - by, hi: range.hi + by });
  let found: CandidateSet = { list: legalIn(chord, drill, range, range, next, false), ex: null };
  for (const kind of ['register', 'mud'] as const) {
    for (let by = kind === 'register' ? 1 : 0; !found.list.length && by <= MAX_STRETCH; by++) {
      const r = stretched(by);
      const list = legalIn(chord, drill, r, range, next, kind === 'mud');
      if (list.length) found = { list, ex: { kind, by, range: r } };
    }
  }
  // a picked form the drill can't give here: every form, as if nothing were picked
  if (!found.list.length && chord.form) found = { ...candidateSet({ ...chord, form: undefined }, drill, range, next), formless: true };
  if (mine.size > 500) mine.clear();
  mine.set(key, found);
  return found;
}

/** Voicings keeping the drill's rules inside `within` (muddy ones too, if `mud`), costed for the player's `range`. */
function legalIn(chord: Chord, drill: VoicingDrill, within: Range, range: Range, next: Chord | undefined, mud: boolean): Candidate[] {
  const out: Candidate[] = [];
  const span = spanLimit(drill, range);
  // a looser drill may play the other form than the one picked, where the drill as written has the picked one
  const bendForm = !!drill.bendKinds?.includes('form') && !!chord.form && formAvailable(chord, drill.strict!, range, next);
  const keep = (v: number[], shape: Shape | null) => {
    if (chord.form && !bendForm && formFrom(shape, v, chord, drill, next) !== chord.form) return;
    if (v[0] >= within.lo && v[v.length - 1] <= within.hi && v[v.length - 1] - v[0] <= span && (mud || !isMuddy(v))) {
      out.push({ v, cost: soundCost(v, chord, drill, range, next, shape), pen: bendPenalty(v, chord, drill, range, next, shape) });
    }
  };
  if (drill.shapes) {
    for (const sh of drill.shapes(chord, next)) {
      const pcs = sh.rels.map((r) => mod(chord.root.pc + r, 12));
      for (let m = within.lo + mod(pcs[0] - within.lo, 12); m <= within.hi; m += 12) {
        const v = [m];
        shapeSteps(sh).forEach((s) => v.push(v[v.length - 1] + s));
        keep(v, sh);
      }
    }
  } else {
    const req = drill.required(chord, next);
    for (const extra of combinations(drill.colors(chord, next), drill.size - req.length)) {
      const pcs = [...req, ...extra].map((r) => mod(chord.root.pc + r, 12));
      const place = (i: number, acc: number[]) => {
        if (i === pcs.length) { keep([...acc].sort((x, y) => x - y), null); return; }
        for (let m = within.lo + mod(pcs[i] - within.lo, 12); m <= within.hi; m += 12) place(i + 1, [...acc, m]);
      };
      place(0, []);
    }
  }
  return out;
}

/** Every valid voicing of `chord` for the drill, in range and within its span (and the hand's). */
export function candidateVoicings(chord: Chord, drill: VoicingDrill, range: Range, next?: Chord): number[][] {
  return candidates(chord, drill, range, next).map((c) => c.v);
}

/**
 * A chord repeated over bars (So What's 16 bars of Dm7) isn't held on one voicing: it moves between the good voicings
 * near the one it started on, as a pianist would (Bill Evans planing the So What shape up the mode and back; an A
 * voicing answered by its B; an inversion up and back). The choices: the drill's voicings of the chord keeping its
 * rules, the same number of notes, every voice within `REPEAT_REACH` of the first bar's (`home`), sounding within
 * `REPEAT_TASTE` of the best of them; in order up the keyboard. Bar `r` of the run (0 = the change itself) takes the
 * one `REPEAT_WAVE` steps from home: up one, back, down one, back; with five or more to choose from, up two and down
 * two. A wave that runs off an end turns back. The run's last bar (`ahead`, the changes after it, starts on another
 * chord) takes the one that leads on best instead, how it sounds counted in. Pure, the same every time.
 */
export const REPEAT_REACH = 7; // a 5th: the other A/B form is an inversion away
export const REPEAT_TASTE = 4;
export const REPEAT_WAVE: readonly number[] = [0, 1, 0, -1];
export const REPEAT_WAVE_WIDE: readonly number[] = [0, 1, 2, 1, 0, -1, -2, -1];

export function repeatVoicing(home: number[], chord: Chord, drill: VoicingDrill, range: Range, next: Chord | undefined, r: number, prev?: number[], ahead: Chord[] = []): number[] {
  if (drill.walk) return walkVoicing(home, chord, drill, range, r, prev);
  const all = candidates(chord, drill, range, next).filter((c) => !c.pen && c.v.length === home.length);
  if (!all.length) return home;
  const best = Math.min(...all.map((c) => c.cost));
  const near = all.filter((c) => c.cost <= best + REPEAT_TASTE && c.v.every((n, i) => Math.abs(n - home[i]) <= REPEAT_REACH)).map((c) => c.v);
  const key = (v: number[]) => v.join();
  if (!near.some((v) => key(v) === key(home))) near.push(home);
  const seen = new Set<string>();
  const list = near.filter((v) => !seen.has(key(v)) && !!seen.add(key(v)))
    .sort((x, y) => x[x.length - 1] - y[y.length - 1] || meanOf(x) - meanOf(y));
  if (list.length < 2) return home;
  if (r > 0 && leadsOn(chord, ahead)) {
    const togo = costToGo(ahead, drill, range), costs = new Map(all.map((c) => [key(c.v), c.cost]));
    const total = (v: number[]) => (costs.get(key(v)) ?? 0) + togo(v);
    return list.reduce((a, b) => (total(b) < total(a) - 1e-9 ? b : a));
  }
  const wave = list.length >= 5 ? REPEAT_WAVE_WIDE : REPEAT_WAVE;
  const at = list.findIndex((v) => key(v) === key(home));
  const step = wave[mod(r, wave.length)];
  let i = at + step;
  if (i < 0 || i >= list.length) i = at - step; // off an end: the other way
  return list[Math.max(0, Math.min(list.length - 1, i))];
}

/** A walking drill's voicings of a chord in the range, bottom to top: each is one step from its neighbours. */
export function walkPositions(chord: Chord, drill: VoicingDrill, range: Range): number[][] {
  return [...candidateVoicings(chord, drill, range)].sort((a, b) => a[0]! - b[0]! || meanOf(a) - meanOf(b));
}

const indexIn = (list: number[][], v: number[] | undefined): number => (v ? list.findIndex((x) => x.join() === v.join()) : -1);

/** Where a walk starts on a chord: its home shape, the lowest with a step to spare below it. */
function walkHome(chord: Chord, drill: VoicingDrill, range: Range): number[] | null {
  const list = walkPositions(chord, drill, range);
  const at = list.flatMap((v, i) => (isWalkHome(v, chord, drill) ? [i] : []));
  return list[at.find((i) => i > 0) ?? at[0] ?? 0] ?? null;
}

/** Whether a voicing is a walk's home shape on the chord, in any octave. */
export const isWalkHome = (v: number[], chord: Chord, drill: VoicingDrill): boolean =>
  drill.shapes!(chord)[0]!.rels.every((r, i) => v[i] !== undefined && relOf(v[i]!, chord) === r);

/** Whether a voicing is the passing diminished of the chord it's played over, not the chord itself. */
export const isPassingDim = (v: number[], chord: Chord): boolean => v.length > 0 && v.every((n) => PASSING_DIM.includes(relOf(n, chord)));

/** How many steps apart two voicings of a walk are (null: one isn't in it). */
export function walkSteps(from: number[], to: number[], chord: Chord, drill: VoicingDrill, range: Range): number | null {
  const list = walkPositions(chord, drill, range), a = indexIn(list, from), b = indexIn(list, to);
  return a >= 0 && b >= 0 ? Math.abs(a - b) : null;
}

/** Whether two voicings of a walk are one step apart. */
export function isWalkStep(from: number[], to: number[], chord: Chord, drill: VoicingDrill, range: Range): boolean {
  return walkSteps(from, to, chord, drill, range) === 1;
}

/**
 * Bar `r` of a walk from `home`: up an octave, down to a step below home, and up again (16 bars round, over seven
 * shapes), always one step a bar. Where the range ends sooner it turns there and goes further down instead. With the
 * voicing before (`prev`) off that path, the step from it toward the path.
 */
function walkVoicing(home: number[], chord: Chord, drill: VoicingDrill, range: Range, r: number, prev?: number[]): number[] {
  const list = walkPositions(chord, drill, range);
  let h = indexIn(list, home);
  if (h < 0 || (drill.passing && isPassingDim(home, chord))) h = indexIn(list, walkHome(chord, drill, range) ?? undefined);
  if (h < 0 || list.length < 2) return home;
  const top = Math.min(list.length - 1, h + drill.walk!(chord));
  const bottom = Math.max(0, Math.min(h, top) - 1 - (h + drill.walk!(chord) - top));
  const len = top - bottom;
  const on = (k: number) => { const p = mod(h - bottom + k, 2 * len); return bottom + (p <= len ? p : 2 * len - p); };
  const p = r > 0 ? indexIn(list, prev) : -1, want = on(r);
  if (p < 0 || Math.abs(want - p) === 1) return list[want]!;
  const step = Math.sign(want - p) || Math.sign(on(r + 1) - want);
  // by turns: the voicing before was the other kind's (the chord on the diminished's beat), so the next of this kind is two along
  const by = drill.passing && (want - p) % 2 === 0 ? 2 * step : step;
  return list[p + by] ?? list[p - by] ?? list[want]!;
}

export interface Smoothest { moved: number; voicings: number[][] }

/**
 * The smallest movement any valid voicing of `chord` needs from `prev`, and the voicings that achieve it,
 * the best-sounding first (colours that suit `next`, register, a smooth top note).
 */
export function smoothest(prev: number[], chord: Chord, drill: VoicingDrill, range: Range, next?: Chord): Smoothest | null {
  let best: Smoothest | null = null;
  const cost = new Map<number[], number>();
  for (const c of candidates(chord, drill, range, next)) {
    const m = movement(prev, c.v);
    if (!m) continue;
    // a bend counts as the movement it must save: a bent voicing is smoother only when it saves that much
    const moved = m.moved + c.pen;
    cost.set(c.v, c.cost - c.pen + stepCost(prev, c.v, drill) - m.moved);
    if (!best || moved < best.moved) best = { moved, voicings: [c.v] };
    else if (moved === best.moved) best.voicings.push(c.v);
  }
  best?.voicings.sort((x, y) => cost.get(x)! - cost.get(y)!);
  return best;
}

/** Whether the changes after a chord start on another one: this is its last bar. */
const leadsOn = (chord: Chord, ahead: Chord[]): boolean => !!ahead[0] && !ahead[0].nc && ahead[0].sym !== chord.sym;

/**
 * A sensible first voicing with nothing to move from: good-sounding, centred where the style sits, compact. With the
 * changes `ahead`, and the chord lasting this one change, how well it leads on counts too.
 */
export function startingVoicing(chord: Chord, drill: VoicingDrill, range: Range, next?: Chord, ahead: Chord[] = []): number[] | null {
  if (drill.walk) return walkHome(chord, drill, range);
  const centre = centreIn(drill, range);
  let best: number[] | null = null;
  let score = Infinity;
  const togo = leadsOn(chord, ahead) ? costToGo(ahead, drill, range) : () => 0;
  // with nothing to move from, a bend saves nothing: keep the rules (unless only bends fit)
  const all = candidates(chord, drill, range, next);
  const kept = all.filter((c) => !c.pen);
  for (const { v, cost } of kept.length ? kept : all) {
    const sc = Math.abs(meanOf(v) - centre) + 0.1 * (v[v.length - 1] - v[0]) + cost + togo(v);
    if (sc < score) { score = sc; best = v; }
  }
  return best;
}

/** The first of `ahead` that isn't `chord` again: where a chord held for several bars goes. */
const nextDifferent = (chord: Chord, ahead: Chord[]): Chord | undefined => ahead.find((c) => c.sym !== chord.sym);

/** How many changes after the current one a plan looks at. */
export const LOOKAHEAD = 4;

/**
 * Cost-to-go: for a voicing of the current chord, the least total cost (moves plus how each voicing sounds)
 * through the `ahead` chords (dynamic programming over every valid voicing of each).
 */
function costToGo(ahead: Chord[], drill: VoicingDrill, range: Range): (v: number[]) => number {
  if (!ahead.length) return () => 0;
  const layers = ahead.map((c, i) => candidates(c, drill, range, nextDifferent(c, ahead.slice(i + 1))));
  let cost = layers[layers.length - 1].map((c) => c.cost);
  for (let i = layers.length - 2; i >= 0; i--) {
    const next = layers[i + 1];
    const nextCost = cost;
    cost = layers[i].map((c) => c.cost + Math.min(...next.map((n, k) => stepCost(c.v, n.v, drill) + nextCost[k])));
  }
  const first = layers[0];
  const firstCost = cost;
  return (v) => (first.length ? Math.min(...first.map((n, k) => stepCost(v, n.v, drill) + firstCost[k])) : 0);
}

export interface Lookahead {
  /** Least total cost from `prev` through this chord and the ones ahead. */
  bestScore: number;
  /** Total cost through the chords ahead if you play `v` now. */
  scoreOf(v: number[]): number;
  /** The voicing to suggest: the best plan (smallest move now among equals). */
  suggestion: number[] | null;
}

/**
 * Plan a few changes ahead. Following the locally smoothest move can walk the hand into the bottom of the
 * range and force a big jump later, or pick colours that don't suit where the tune goes; a plan sees that
 * coming and may move further now to avoid it.
 */
export function lookahead(prev: number[], chord: Chord, ahead: Chord[], drill: VoicingDrill, range: Range): Lookahead {
  const togo = costToGo(ahead, drill, range);
  const next = nextDifferent(chord, ahead);
  const scoreOf = (v: number[]) => stepCost(prev, v, drill) + soundCost(v, chord, drill, range, next) + togo(v);
  let bestScore = Infinity;
  let pick: { v: number[]; now: number } | null = null;
  for (const c of candidates(chord, drill, range, next)) {
    const score = stepCost(prev, c.v, drill) + c.cost + togo(c.v);
    const now = movement(prev, c.v)?.moved ?? Infinity;
    if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) < 1e-9 && pick && now < pick.now)) {
      bestScore = Math.min(bestScore, score);
      pick = { v: c.v, now };
    }
  }
  return { bestScore, scoreOf, suggestion: pick?.v ?? null };
}

/** The voicing to suggest for `chords[0]`, planning through the rest of `chords`; a starting voicing if there's no `prev`. */
export function plannedVoicing(prev: number[] | null, chords: Chord[], drill: VoicingDrill, range: Range): number[] | null {
  if (drill.walk) return walkHome(chords[0]!, drill, range); // a new chord starts at home
  if (!chords.length) return null;
  if (!prev) return startingVoicing(chords[0], drill, range, nextDifferent(chords[0], chords.slice(1)), chords.slice(1));
  return lookahead(prev, chords[0], chords.slice(1), drill, range).suggestion;
}

// ---------------------------------------------------------------- why this voicing

/** How a suggestion was chosen: a fresh start, the smoothest move, or the best plan a few changes ahead. */
export type WhyMode = 'start' | 'smoothest' | 'plan';

/**
 * What a voicing costs, part by part, in semitone-equivalents (the same numbers the suggestion is chosen by).
 * `move`: semitones the hand moves from the voicing before; `top`: a top-note leap past a whole step;
 * `register`, `rough`, `colour`, `bend`: `soundParts`; `ahead`: the least cost of the changes after it (plan only; at a start, where the chord lasts one change);
 * `centre`: at a start, how far it sits from where the style lives, and how spread out it is.
 */
export interface WhyParts { move: number; top: number; register: number; rough: number; colour: number; bend: number; ahead: number; centre: number }

export interface WhyOption {
  v: number[];
  parts: WhyParts;
  /** What the mode ranks by (smoothest: movement plus bends first, then the rest). */
  score: number;
  /** Semitones moved from the voicing before (0 at a start). */
  moved: number;
  /** The drill's shape it's in, by name, if it has one. */
  shape: string | null;
  /** It bends a preference rule (a looser strictness). */
  bent: boolean;
}

export interface VoicingWhy {
  mode: WhyMode;
  /** How many voicings keep the drill's rules here (by the exception, if one was needed). */
  count: number;
  exception: RuleException | null;
  /** Every voicing that keeps the rules, ranked as the mode ranks them: `options[0]` is the suggestion. */
  options: WhyOption[];
  /** Index into `options` of the smoothest move (least movement, bends counted as movement); -1 at a start. */
  smoothest: number;
}

const sumParts = (p: WhyParts): number => p.move + p.top + p.register + p.rough + p.colour + p.bend + p.ahead + p.centre;

/**
 * Why `chords[0]` gets the voicing it's suggested: every voicing that keeps the drill's rules, costed part by part
 * and ranked exactly as `startingVoicing` (no `prev`), `smoothest` or `lookahead` (`chords[1..]` ahead) rank them.
 * `next`: the chord it's heading to, as the suggestion was given it.
 */
export function explainVoicing(prev: number[] | null, chords: Chord[], next: Chord | undefined, drill: VoicingDrill, range: Range, suggest: 'smoothest' | 'plan'): VoicingWhy {
  const chord = chords[0];
  const mode: WhyMode = !prev?.length ? 'start' : suggest;
  const ahead = chords.slice(1);
  // the plan reads the next chord off the chords ahead, as `lookahead` does
  const nx = mode === 'plan' ? nextDifferent(chord, ahead) : next;
  const set = candidateSet(chord, drill, range, nx);
  const togo = mode === 'plan' || (mode === 'start' && suggest === 'plan' && leadsOn(chord, ahead)) ? costToGo(ahead, drill, range) : () => 0;
  const centre = centreIn(drill, range);
  let list = set.list;
  if (mode === 'start') { const kept = list.filter((c) => !c.pen); if (kept.length) list = kept; }
  const seen = new Set<string>();
  const options: (WhyOption & { tie: number })[] = [];
  for (const c of list) {
    const key = c.v.join();
    if (seen.has(key)) continue;
    seen.add(key);
    const sp = soundParts(c.v, chord, drill, range, nx);
    const moved = mode === 'start' ? 0 : movement(prev!, c.v)?.moved ?? Infinity;
    if (!Number.isFinite(moved)) continue;
    const parts: WhyParts = {
      move: moved,
      top: mode === 'start' ? 0 : drill.taste.top * Math.max(0, Math.abs(topOf(prev!) - topOf(c.v)) - 2),
      ...sp,
      ahead: togo(c.v),
      centre: mode === 'start' ? Math.abs(meanOf(c.v) - centre) + 0.1 * (c.v[c.v.length - 1] - c.v[0]) : 0,
    };
    const sh = matchShape(c.v, chord, drill, nx);
    // smoothest: movement and bends first; how it sounds (and the top note) only breaks ties
    const score = mode === 'smoothest' ? moved + sp.bend : sumParts(parts);
    const tie = mode === 'smoothest' ? sumParts(parts) - moved - sp.bend : mode === 'plan' ? moved : 0;
    options.push({ v: c.v, parts, score, moved, shape: sh?.name ?? null, bent: c.pen > 0, tie });
  }
  options.sort((a, b) => (Math.abs(a.score - b.score) > 1e-9 ? a.score - b.score : a.tie - b.tie));
  // the suggestion itself first, whatever ties the sort left
  const chosen = mode === 'start' ? startingVoicing(chord, drill, range, next, suggest === 'plan' ? ahead : [])
    : mode === 'plan' ? lookahead(prev!, chord, ahead, drill, range).suggestion
    : smoothest(prev!, chord, drill, range, next)?.voicings[0] ?? null;
  const at = chosen ? options.findIndex((o) => o.v.join() === chosen.join()) : -1;
  if (at > 0) options.unshift(...options.splice(at, 1));
  const sm = mode === 'start' ? null : mode === 'smoothest' ? chosen : smoothest(prev!, chord, drill, range, next)?.voicings[0] ?? null;
  const smooth = sm ? options.findIndex((o) => o.v.join() === sm.join()) : -1;
  return { mode, count: options.length, exception: set.ex, options: options.map(({ tie: _t, ...o }) => o), smoothest: smooth };
}
