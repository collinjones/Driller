// A voicing drill's rules, stated: read off the same data the grader and the suggestions use (shapes, required
// tones, colours, widths, range, low-interval limits, leeway), so what the player is told is exactly what is
// enforced. Also which chords of a chart need an exception (see RuleException) in the player's range.
import { describe, parseChord, type Chord } from './chords';
import { mod } from './notes';
import { upperTriad } from './voicingShapes';
import {
  candidateVoicings, checkVoicing, LOW_INTERVAL_LIMITS, MAX_STRETCH, movement, mustAlter, plannedVoicing, repeatVoicing, ruleException, shapeSpan, spanLimit, voicingSize,
  type Range, type RuleException, type VoicingDrill,
} from './voicings';

/** The chords the rules are shown on: one of each family, on C. */
export const RULE_CHORDS = ['Cmaj7', 'Cm7', 'C7', 'Cm7b5'];
/** Also checked for note counts: sixth and diminished chords may take fewer. */
const COUNT_CHORDS = [...RULE_CHORDS, 'C6', 'Cdim7'];

/** Where the root goes: always on the bottom, never played, inside only (as a colour), or either way. */
export type RootRule = 'bottom' | 'none' | 'inside' | 'optional';
/** Plain dominants: no colours at all, natural colours unless written, altered when they resolve, or the player's choice. */
export type DominantRule = 'none' | 'natural' | 'alter' | 'free';

export interface ShapeRule {
  name: string;
  /** Interval labels bottom to top, the 3rd an octave up written as the 10th ("3", "b7", "10"…). */
  labels: string[];
  /** Semitones, bottom to top, stacked as closely as the shape allows. */
  span: number;
  /** Fits the player's hand span. */
  fits: boolean;
}

export interface DrillRules {
  hands: 'left' | 'wide';
  range: Range;
  /** Note counts, each with the chords (of COUNT_CHORDS) that take it; one entry when it never changes. */
  sizes: { size: number; syms: string[] }[];
  /** Where the root goes on most chords, and the chords (of COUNT_CHORDS) where it goes otherwise. */
  root: { rule: RootRule; except: { sym: string; rule: RootRule }[] };
  /** Tones every voicing must hold, per chord family (one entry, sym '', when they read the same on all). */
  hold: { sym: string; labels: string[] }[];
  /** Colours a voicing may add, per chord family. */
  colours: { sym: string; labels: string[] }[];
  dominants: DominantRule;
  /** Named shapes per chord family (null: any spacing of the right notes). */
  shapes: { sym: string; shapes: ShapeRule[]; more: number }[] | null;
  /** The drill's own widest voicing, the player's hand span (left hand), and the one that applies. */
  maxSpan: number;
  handSpan?: number;
  width: number;
  /** Low-interval limits: interval (semitones) -> lowest bottom note. */
  mud: Record<number, number>;
  leeway: number;
  /** Each bar of a chord takes the next shape along, one step from the last. */
  walk: boolean;
  /** By turns: the chord, then its passing diminished, two steps a bar. */
  passing: boolean;
}

/** Where the root goes in the drill's voicings of one chord. */
export function rootRule(drill: VoicingDrill, c: Chord): RootRule {
  const shapes = drill.shapes?.(c);
  const rels = shapes ? shapes.map((sh) => sh.rels) : [[...drill.required(c), ...drill.colors(c)]];
  if (shapes?.every((sh) => sh.rels[0] === 0)) return 'bottom';
  if (rels.every((r) => !r.includes(0))) return 'none';
  return shapes?.every((sh) => sh.rels[0] !== 0) ? 'inside' : 'optional';
}

const label = (rel: number, c: Chord) => describe(c.root.pc + rel, c).label;

/** A chord tone's role, the same on every chord: "3rd", "7th"… (sus 4th, 6th on sixth chords). */
function role(rel: number, c: Chord): string {
  if (rel === 0) return 'root';
  if (rel === c.third) return c.third === 5 ? '4th' : '3rd';
  if (rel === c.seventh) return c.isSixth ? '6th' : '7th';
  if (c.fifths.includes(rel)) return '5th';
  return label(rel, c);
}

/** Chord tones first (root, 3rd, 5th, 7th), then colours up from the 9. */
function byRole(rels: number[], c: Chord): number[] {
  const rank = (r: number) => (r === 0 ? 0 : r === c.third ? 1 : c.fifths.includes(r) ? 2 : r === c.seventh ? 3 : 4 + mod(r - 1, 12));
  return [...rels].sort((a, b) => rank(a) - rank(b));
}

/** Per-chord lists, folded into one entry when every chord reads the same. */
function perChord(lists: { sym: string; labels: string[] }[]): { sym: string; labels: string[] }[] {
  return lists.every((l) => l.labels.join() === lists[0].labels.join()) ? [{ sym: '', labels: lists[0].labels }] : lists;
}

/** Shape labels with the octaves its gaps add (R·10: the 3rd an octave up). */
function shapeLabels(rels: number[], gaps: number[] | undefined, c: Chord): string[] {
  let octaves = 0;
  return rels.map((r, i) => {
    octaves += i > 0 ? gaps?.[i - 1] ?? 0 : 0;
    const l = label(r, c);
    return octaves ? l.replace(/\d+/, (n) => String(+n + 7 * octaves)) : l;
  });
}

/** How many shapes per chord family the rules list by name; the rest are counted. */
export const SHAPES_SHOWN = 3;

export function drillRules(drill: VoicingDrill, range: Range): DrillRules {
  const chords = RULE_CHORDS.map(parseChord);
  const bySize = new Map<number, string[]>();
  for (const c of COUNT_CHORDS.map(parseChord)) {
    const n = voicingSize(drill, c);
    bySize.set(n, [...(bySize.get(n) ?? []), c.sym]);
  }
  const sizes = [...bySize].map(([size, syms]) => ({ size, syms })).sort((a, b) => b.syms.length - a.syms.length);

  const roots = COUNT_CHORDS.map(parseChord).map((c) => ({ sym: c.sym, rule: rootRule(drill, c) }));
  const tally = new Map<RootRule, number>();
  for (const r of roots) tally.set(r.rule, (tally.get(r.rule) ?? 0) + 1);
  const main = [...tally].sort((a, b) => b[1] - a[1])[0][0];

  const dom = parseChord('C7');
  // colours past the chord tones: a drill of shells or guide tones has none, so no rule for dominants
  const domColours = drill.colors(dom).filter((r) => ![0, dom.third, dom.seventh, ...dom.fifths].includes(r));
  const dominants: DominantRule = !domColours.length ? 'none' : drill.alterResolving ? 'alter'
    : domColours.some((r) => [1, 3, 8].includes(r)) || drill.level === 'beyond' ? 'free' : 'natural';

  const shapes = drill.shapes ? chords.map((c) => {
    const all = drill.shapes!(c);
    const named = all.filter((sh) => sh.primary);
    const pick = (named.length ? named : all).slice(0, SHAPES_SHOWN);
    return {
      sym: c.sym,
      shapes: pick.map((sh) => ({ name: sh.name, labels: shapeLabels(sh.rels, sh.gaps, c), span: shapeSpan(sh), fits: range.reach === undefined || shapeSpan(sh) <= range.reach })),
      more: all.length - pick.length,
    };
  }) : null;

  return {
    hands: drill.reach,
    range,
    sizes,
    root: { rule: main, except: roots.filter((r) => r.rule !== main) },
    hold: perChord(chords.map((c) => ({ sym: c.sym, labels: byRole(drill.required(c), c).map((r) => role(r, c)) }))),
    colours: perChord(chords.map((c) => ({ sym: c.sym, labels: drill.colors(c).map((r) => (r === 0 ? 'R' : label(r, c))) }))),
    dominants,
    shapes,
    maxSpan: drill.maxSpan,
    handSpan: range.reach,
    width: spanLimit(drill, range),
    mud: LOW_INTERVAL_LIMITS,
    leeway: drill.leeway,
    walk: !!drill.walk,
    passing: !!drill.passing,
  };
}

export interface ChartException { sym: string; ex: RuleException }

/**
 * The chords of a chart (in order, each once) that have no legal voicing in `range`, with how the rules bend for
 * them. `next` of each is the chord after it (colours may depend on where a chord goes).
 */
export function chartExceptions(chords: Chord[], drill: VoicingDrill, range: Range): ChartException[] {
  const out: ChartException[] = [];
  const seen = new Set<string>();
  chords.forEach((c, i) => {
    const next = chords.slice(i + 1).find((n) => n.sym !== c.sym) ?? chords.find((n) => n.sym !== c.sym);
    const ex = ruleException(c, drill, range, next);
    if (ex && !seen.has(c.sym)) { seen.add(c.sym); out.push({ sym: c.sym, ex }); }
  });
  return out;
}


// ---------------------------------------------------------------- examples: the rules shown, not told

/** One picture: a voicing of a chord, right (ok) or breaking a rule, with where the hand came from. */
export interface Pic {
  sym: string;
  notes: number[];
  ok: boolean;
  /** The hand's last voicing (moves), drawn as dots. */
  from?: number[];
  /** A short tag: the shape's name, semitones moved, the width… */
  tag?: string;
  /** Notes to bracket together, and what the bracket says: an upper structure's triad ("A" over G7). */
  group?: { notes: number[]; text: string };
}

export interface RuleExamples {
  /** Each shape the drill uses, on the chart's chords. */
  shapes: Pic[];
  /** The suggested voicings chained through the chart's first changes. */
  moves: Pic[];
  /** A voicing that fits the hand, and the same notes spread too wide. */
  width: Pic[];
  /** A voicing, and the same an octave down where its bottom blurs. Empty when the drill's shapes never get close at the bottom. */
  mud: Pic[];
  /** Altered drills: the dominant left plain, then altered. */
  dominants: Pic[];
  /** Chords of the chart with no legal voicing in range, with the voicing the exception allows. */
  exceptions: Pic[];
}

const DEFAULT_CHORDS = ['Dm7', 'G7', 'Cmaj7'];
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

/**
 * Examples of the drill's rules on `chords` (the chart's, in order; a ii–V–I when empty): real voicings, made
 * and graded by the same functions as play, so every picture marked ok passes and every other one doesn't.
 */
export function ruleExamples(drill: VoicingDrill, range: Range, chartChords: Chord[]): RuleExamples {
  const all = chartChords.length ? chartChords : DEFAULT_CHORDS.map(parseChord);
  // the first changes, a held chord counted once
  const chords = all.filter((c, i) => i === 0 || c.sym !== all[i - 1].sym).slice(0, 4);
  const nextOf = (i: number) => chords[i + 1];
  const check = (v: number[], i: number) => checkVoicing(v, chords[i], drill, range, nextOf(i));

  // moves: the plan, change by change
  const moves: Pic[] = [];
  let prev: number[] | null = null;
  if (drill.walk && chords.length) { // a walk: the first chord's first four bars
    const c = chords[0]!, home = plannedVoicing(null, [c], drill, range);
    for (let r = 0; home && r < 4; r++) {
      const v = repeatVoicing(home, c, drill, range, undefined, r);
      moves.push({ sym: c.sym, notes: v, ok: true, from: prev ?? undefined, tag: prev ? `${movement(prev, v)?.moved ?? 0}` : undefined });
      prev = v;
    }
  } else chords.forEach((c, i) => {
    const v = plannedVoicing(prev, chords.slice(i), drill, range);
    if (!v) return;
    moves.push({ sym: c.sym, notes: v, ok: true, from: prev ?? undefined, tag: prev ? `${movement(prev, v)?.moved ?? 0}` : undefined });
    prev = v;
  });

  // shapes: on each distinct chord, one voicing of each shape (the one nearest the middle of the range)
  const shapes: Pic[] = [];
  const mid = (range.lo + range.hi) / 2;
  const seen = new Set<string>();
  chords.forEach((c, i) => {
    if (seen.has(c.sym) || shapes.length >= 6) return;
    seen.add(c.sym);
    const byShape = new Map<string, number[]>();
    for (const v of candidateVoicings(c, drill, range, nextOf(i))) {
      const k = check(v, i);
      const key = k.shape ?? describe(v[0], c).label; // unnamed: by the bottom note
      const have = byShape.get(key);
      if (!have || Math.abs(mean(v) - mid) < Math.abs(mean(have) - mid)) byShape.set(key, v);
    }
    // two shapes a chord; all of a dominant's upper structures (that's the point of the drill)
    const per = [...byShape.keys()].some((k) => upperTriad(k, c)) ? 3 : 2;
    for (const [key, v] of [...byShape].slice(0, per)) shapes.push({ sym: c.sym, notes: v, ok: true, tag: check(v, i).shape ? key : undefined });
  });

  // width: the first voicing, then its top note an octave up
  const width: Pic[] = [];
  const limit = spanLimit(drill, range);
  if (moves.length) {
    const v = moves[0].notes;
    const wide = [...v.slice(0, -1), v[v.length - 1] + 12].sort((a, b) => a - b);
    if (wide[wide.length - 1] - wide[0] > limit) {
      width.push({ sym: chords[0].sym, notes: v, ok: true, tag: `${v[v.length - 1] - v[0]}` });
      width.push({ sym: chords[0].sym, notes: wide, ok: false, tag: `${wide[wide.length - 1] - wide[0]}` });
    }
  }

  // mud: a right voicing whose octave below is right too, but muddy
  const mud: Pic[] = [];
  for (let i = 0; i < chords.length && !mud.length; i++) {
    const vs = [...candidateVoicings(chords[i], drill, range, nextOf(i))].sort((a, b) => a[0] - b[0]);
    for (const v of vs) {
      const low = v.map((n) => n - 12);
      const k = checkVoicing(low, chords[i], drill, { ...range, lo: 0 }, nextOf(i));
      if (k.ok && k.muddy) { mud.push({ sym: chords[i].sym, notes: v, ok: true }, { sym: chords[i].sym, notes: low, ok: false }); break; }
    }
  }

  // dominants: an altered drill's resolving dominant, plain (wrong) and altered (right)
  const dominants: Pic[] = [];
  const di = chords.findIndex((c, i) => mustAlter(drill, c, nextOf(i)));
  const alt = di >= 0 ? moves.find((m) => m.sym === chords[di].sym)?.notes : undefined;
  if (alt) {
    const plain = candidateVoicings(chords[di], drill, range)
      .filter((v) => !check(v, di).ok && checkVoicing(v, chords[di], drill, range).ok)
      .sort((a, b) => (movement(alt, a)?.moved ?? 99) - (movement(alt, b)?.moved ?? 99))[0];
    if (plain) dominants.push({ sym: chords[di].sym, notes: plain, ok: false }, { sym: chords[di].sym, notes: alt, ok: true });
  }

  // exceptions: across the whole chart, each chord once
  const exceptions: Pic[] = chartExceptions(all, drill, range).slice(0, 3).map((e) => {
    const i = all.findIndex((c) => c.sym === e.sym);
    const next = all.slice(i + 1).find((n) => n.sym !== e.sym);
    const v = plannedVoicing(null, [all[i], ...(next ? [next] : [])], drill, range) ?? [];
    return { sym: e.sym, notes: v, ok: true, tag: e.ex.kind === 'mud' ? 'muddy ok' : `±${e.ex.by}` };
  });

  // an upper structure's triad, named and bracketed wherever one appears
  const triads = (pics: Pic[]) => pics.map((p): Pic => {
    const i = chords.findIndex((c) => c.sym === p.sym);
    const c = i >= 0 ? chords[i] : parseChord(p.sym);
    const shape = p.ok ? checkVoicing(p.notes, c, drill, { lo: 0, hi: 127 }, i >= 0 ? nextOf(i) : undefined).shape : null;
    const t = shape ? upperTriad(shape, c) : null;
    if (!t) return p;
    const tag = p.tag === shape ? `${t.sym} triad (${t.degree})` : p.tag;
    return { ...p, tag, group: { notes: p.notes.filter((n) => t.pcs.includes(mod(n, 12))), text: t.sym } };
  });
  return { shapes: triads(shapes), moves: triads(moves), width, mud, dominants: triads(dominants), exceptions: triads(exceptions) };
}

export { MAX_STRETCH };
