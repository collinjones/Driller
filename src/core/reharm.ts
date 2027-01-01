// Practice reharmonisations: a chart with chords swapped or added for the player to voice. All are chart transforms,
// so the backing, the chart view and the grader see the new chords as ordinary changes. Three families:
//   Substitute (a different chord in a written one's place, for as long): secondary dominants (Am7 -> A7 before Dm7),
//     the V's tritone sub or backdoor dominant (G7 -> Db7, Dm7 G7 -> Fm7 Bb7 into C), the minor iv (Fmaj7 -> Fm6
//     before C). Backdoor and minor iv are borrowed from the parallel minor: the common cases of modal interchange.
//   Embellish (a chord added on the last beat before a change): approach chords, below.
//   Color (the same dominant, recoloured): sus before the 7 (Dm7 G7 -> G7sus4 G7), and 13 -> alt, below.
//   Tension on the V: a dominant that resolves is split in two, natural (13) then altered: the same shape with one
//     or two inner voices moving to the alterations (G13 -> G7alt -> Cmaj7: E to Eb, A to Ab/Bb). A plain dominant
//     becomes 13 then the altered colour picked (7alt, 7b9b13, 7#9b13 or 13b9); one written altered (E7#9) becomes
//     13 then the chord as written (E13 -> E7#9). Where the split falls and which dominants split are options too.
//   Approach chords: the last beat before each new chord borrows a chord that leads into it: the same chord a half
//     step above or below (side-slipping; Chromatic picks the side the bass is coming from), its dominant (a secondary
//     dominant), a diminished 7th a half step below (passing), a diminished 7th on its root (common tone), or the
//     same chord a major 3rd below (a chromatic mediant).
import { buildChart, type BarSpec, type Chart } from './chart';
import { parseChord, type Chord } from './chords';
import { mod, simpleName, spell } from './notes';
import type { VoicingDrill } from './voicings';
import { plainDominant, resolvesTo } from './voicingShapes';

export type Approach = 'off' | 'chromatic' | 'above' | 'below' | 'dominant' | 'diminished' | 'commonTone' | 'mediant';

export const APPROACHES: { id: Approach; name: string; tip: string }[] = [
  { id: 'off', name: 'Off', tip: 'No approach chords: the chart as written.' },
  { id: 'chromatic', name: 'Chromatic', tip: 'The same chord a half step away, on the side the bass comes from, so it keeps moving the same way (Cmaj7 C♯m7 → Dm7, Fmaj7 E♭m7 → Dm7).' },
  { id: 'above', name: '½ step above', tip: 'The same chord a half step above, on the last beat before it (E♭m7 → Dm7).' },
  { id: 'below', name: '½ step below', tip: 'The same chord a half step below, on the last beat before it (C♯m7 → Dm7).' },
  { id: 'dominant', name: 'Its dominant', tip: 'A secondary dominant: the V7 of the next chord, on the last beat before it (A7 → Dm7).' },
  { id: 'diminished', name: 'Diminished passing', tip: 'A diminished 7th a half step below the next chord, the bass passing up into it (Cmaj7 C♯dim7 → Dm7). It is the next chord\'s V7♭9 without its root.' },
  { id: 'commonTone', name: 'Common-tone °7', tip: 'A diminished 7th on the next chord\'s own root, the root held while the rest lean in (Cdim7 → Cmaj7). Before major and dominant chords only.' },
  { id: 'mediant', name: 'Chromatic mediant', tip: 'The same chord a major 3rd below the next one: a jump to a far key that shares a note, then home (A♭maj7 → Cmaj7, B♭m7 → Dm7).' },
];

export const isApproach = (x: unknown): x is Approach => APPROACHES.some((a) => a.id === x);

/** What the altered half of a plain dominant is called: the colours the natural 9 and 13 move to. */
export type AltColour = 'auto' | 'alt' | 'b9b13' | 's9b13' | 'b9' | 's5';

export const ALT_COLOURS: { id: AltColour; name: string; suffix: string; tip: string }[] = [
  { id: 'auto', name: 'Auto', suffix: '7alt', tip: 'Picked per dominant from where it goes: into a minor chord ♭9 ♭13, into a major chord ♯9 ♭13, into another dominant just ♭9 (13♭9), and plain 7alt when it goes nowhere.' },
  { id: 'alt', name: 'Alt', suffix: '7alt', tip: 'Any alterations, your pick: ♭9 or ♯9, ♭5 or ♭13 (G13 → G7alt). Suggested as ♯9 ♭13; any altered voicing counts.' },
  { id: 'b9b13', name: '♭9♭13', suffix: '7b9b13', tip: 'Both colours down a half step: 9 → ♭9, 13 → ♭13 (G13 → G7♭9♭13).' },
  { id: 's9b13', name: '♯9♭13', suffix: '7#9b13', tip: 'The 9 up to ♯9, the 13 down to ♭13 (G13 → G7♯9♭13).' },
  { id: 'b9', name: '13♭9', suffix: '13b9', tip: 'Only the 9 moves, down to ♭9; the 13 stays (G13 → G13♭9).' },
  { id: 's5', name: '9♯5', suffix: '9#5', tip: 'Only the 13 moves, down to ♯5 (♭13); the 9 stays: the whole-tone sound (G13 → G9♯5).' },
];
export const isAltColour = (x: unknown): x is AltColour => ALT_COLOURS.some((a) => a.id === x);

/**
 * The colour Auto gives a plain dominant, from the chord it goes to: a minor chord already has b9 and b13 in its key,
 * a major chord takes #9 b13, another dominant (a chain) gets only the lightest move, and with nowhere to go, 7alt.
 */
export function autoAltColour(next?: Chord): Exclude<AltColour, 'auto'> {
  if (!next) return 'alt';
  if (next.dominant) return 'b9';
  return next.third === 3 ? 'b9b13' : next.third === 4 ? 's9b13' : 'alt';
}

/** Where the altered part starts: halfway through the dominant, on its last two beats or last beat, or from its first beat (no natural part). */
export type SplitAt = 'whole' | 'half' | 'last2' | 'last';
export const SPLIT_ATS: { id: SplitAt; name: string; tip: string }[] = [
  { id: 'whole', name: 'Whole', tip: 'Altered from its first beat, for as long as the dominant lasts: no natural part.' },
  { id: 'half', name: 'Half', tip: 'Natural for the first half of the dominant, altered for the second.' },
  { id: 'last2', name: 'Last 2', tip: 'Altered on the last two beats only (the last beat of a two-beat dominant).' },
  { id: 'last', name: 'Last 1', tip: 'Altered on the last beat only: the tension right before it resolves.' },
];
export const isSplitAt = (x: unknown): x is SplitAt => SPLIT_ATS.some((a) => a.id === x);

/**
 * Which dominants split: those that resolve (down a 5th, or a half step), every one, or each by its role: one going down
 * a 5th or coming after its ii splits, and any other plain one turns lydian dominant (7#11), all through.
 */
export type TensionWhich = 'resolving' | 'all' | 'role';
export const isTensionWhich = (x: unknown): x is TensionWhich => x === 'resolving' || x === 'all' || x === 'role';

/** Why a chord is in the chart: written there, or put there by a practice option (`sub`: in a written chord's place). */
export type Added = 'tension' | 'approach' | 'sub' | 'dark' | 'dial' | 'passing';

/** What the V of a V → I becomes: itself, its tritone sub (G7 → D♭7), or the backdoor dominant (G7 → B♭7). */
export type DomSub = 'off' | 'tritone' | 'backdoor';
export const DOM_SUBS: { id: DomSub; name: string; tip: string }[] = [
  { id: 'off', name: 'Written', tip: 'The V as written.' },
  { id: 'tritone', name: 'Tritone', tip: 'Tritone sub: the dominant a tritone away, sharing its 3rd and 7th, so the bass falls a half step into the I (Dm7 G7 → Dm7 D♭7 → Cmaj7).' },
  { id: 'backdoor', name: 'Backdoor', tip: 'Backdoor: the ♭VII7, borrowed from the parallel minor, and the ii before it becomes the iv (Dm7 G7 → Fm7 B♭7 → Cmaj7). Into a major chord only.' },
];
export const isDomSub = (x: unknown): x is DomSub => DOM_SUBS.some((a) => a.id === x);

/** Substitute and Color's own switches (13 → alt has its own options below). */
export interface SubOptions {
  /** A chord moving down a 5th turns dominant (Am7 → A7 before Dm7); a ii before its V is left a ii. */
  secondary?: boolean;
  /** What a resolving V becomes (into a major chord, for the backdoor). */
  domSub?: DomSub;
  /** A major IV going home (to I, or down to iii) turns minor for its second half: Fmaj7 Fm6 → Cmaj7. */
  minorIv?: boolean;
  /** A resolving dominant's sus first: its ii becomes the V's sus (Dm7 G7 → G7sus4 G7), or with no ii, its first half. */
  sus?: boolean;
}

export interface ReharmOptions extends SubOptions {
  /** Split resolving dominants: natural, then altered (or altered all through, `at: 'whole'`). */
  tension: boolean;
  /** What a plain dominant's altered half is called (default 7alt). */
  alt?: AltColour;
  /** Where the altered half starts (default halfway). */
  at?: SplitAt;
  /** The picked colour replaces what a dominant is written with (E7#9, G13, G7b9...), not only a plain G7. */
  override?: boolean;
  /** Which dominants split (default those that resolve). */
  which?: TensionWhich;
  approach: Approach;
  /** The chart loops (more than one chorus): the end approaches the top. */
  loop: boolean;
}

interface Cell { bar: number; sym: string; beats: number; added?: Added }
interface Run { from: number; to: number; bar: number; sym: string; beats: number; added?: Added } // cells [from, to)

const rootName = (sym: string): string => /^[A-G](b|#)?/.exec(sym)![0];
/** The symbol after the root, without a slash bass: "m7" of "Dm7/C". */
const quality = (sym: string): string => sym.replace(/^[A-G](b|#)?/, '').replace(/\/.*$/, '');

function runs(cells: Cell[]): Run[] {
  const out: Run[] = [];
  cells.forEach((c, i) => {
    const last = out[out.length - 1];
    if (last && last.sym === c.sym && last.added === c.added) { last.to = i + 1; last.beats += c.beats; }
    else out.push({ from: i, to: i + 1, bar: c.bar, sym: c.sym, beats: c.beats, added: c.added });
  });
  return out;
}

/**
 * Split a run at `at` beats from its start: the cells before keep their symbol, the ones after take `after`.
 * Returns the new cell list.
 */
function splitRun(cells: Cell[], run: Run, at: number, after: (c: Cell) => Cell): Cell[] {
  const out = cells.slice(0, run.from);
  let pos = 0;
  for (let i = run.from; i < run.to; i++) {
    const c = cells[i];
    if (pos + c.beats <= at) out.push(c);
    else if (pos >= at) out.push(after(c));
    else out.push({ ...c, beats: at - pos }, after({ ...c, beats: pos + c.beats - at }));
    pos += c.beats;
  }
  return [...out, ...cells.slice(run.to)];
}

/** Each run's next chord: the run after it, or (looping) the first. */
const nextRun = (rs: Run[], i: number, loop: boolean): Run | undefined => rs[i + 1] ?? (loop && rs.length > 1 ? rs[0] : undefined);
/** The one before it, or (looping) the last. */
const prevRun = (rs: Run[], i: number, loop: boolean): Run | undefined => rs[i - 1] ?? (loop && rs.length > 1 ? rs[rs.length - 1] : undefined);

/**
 * A dominant written altered (b9, #9, b5, #5/b13, alt): E7#9, G7b9b13, G7alt, G7#5 / G+7 (the #5 is the b13:
 * whole-tone), G7b5 (the b5 is the #11, the tritone sub's sound). It may carry a #11 as well (G7#9#11, G7b9#11),
 * and a natural 13 beside an altered 9 (G13b9, G13#9: the 13 stays, the 9 moves). A #11 or 13 with nothing
 * altered (G7#11, G13#11) is a natural colour: left as written.
 */
function writtenAltered(c: Chord): boolean {
  const f = c.flags;
  const fifth = c.fifths.some((x) => x !== 7); // b5 or #5
  const altered = f.b9 || f.s9 || f.b13 || f.alt || fifth;
  return (c.type === '7' || c.type === '7#5') && c.third === 4 && altered && (!f.n13 || ((f.b9 || f.s9) && !f.b13 && !fifth));
}

/** Why a dominant was split or left alone (see tensionReport). */
export type TensionWhy = 'split' | 'noResolve' | 'end' | 'short' | 'slash' | 'sus' | 'written' | 'altered' | 'lydian';

/** By role: whether a dominant is a cadence's V, going down a 5th or coming after its ii (Fm7 B♭7, wherever it goes). */
function cadential(c: Chord, next?: Chord, prev?: Chord): boolean {
  const fourthUp = (a: Chord, b: Chord) => mod(b.root.pc - a.root.pc, 12) === 5;
  return (!!next && fourthUp(c, next)) || (!!prev && (prev.type === 'm7' || prev.type === 'm7b5') && fourthUp(prev, c));
}

/** Whether (and how) a dominant splits, or changes all through (`whole`: altered from its first beat, or lydian); `why` says what stopped it. Non-dominants give null. */
function tensionVerdict(sym: string, beats: number, next: string | undefined, prev: string | undefined, o: Pick<ReharmOptions, 'alt' | 'which' | 'override' | 'at'>): { why: TensionWhy; halves?: [string, string]; whole?: string } | null {
  const c = parseChord(sym);
  if (!c.dominant) return null;
  const r = rootName(sym);
  if (sym.includes('/')) return { why: 'slash' };
  if (c.third !== 4) return { why: 'sus' };
  const pick = o.alt ?? 'alt';
  const colour = pick === 'auto' ? autoAltColour(next ? parseChord(next) : undefined) : pick;
  const halves: [string, string] | null = plainDominant(c) || o.override ? [r + '13', r + ALT_COLOURS.find((a) => a.id === colour)!.suffix]
    : writtenAltered(c) ? [r + '13', sym] : null;
  if (!halves) return { why: 'written' };
  if (o.which === 'role') {
    if (!cadential(c, next ? parseChord(next) : undefined, prev ? parseChord(prev) : undefined))
      return !next ? { why: 'end' } : plainDominant(c) ? { why: 'lydian', whole: r + '7#11' } : { why: 'noResolve' };
  } else if ((o.which ?? 'resolving') === 'resolving' && !resolvesTo(c, next ? parseChord(next) : undefined)) return { why: next ? 'noResolve' : 'end' };
  if (o.at === 'whole') return halves[1] === sym ? { why: 'altered' } : { why: 'split', whole: halves[1] };
  if (beats < 2) return { why: 'short' };
  return { why: 'split', halves };
}

/** The dominant that gets split, and what its halves are called: G13 then G7alt (or then E7#9, as written). */
export function tensionSplit(sym: string, next?: Chord, o: Pick<ReharmOptions, 'alt' | 'which' | 'override'> = {}): [string, string] | null {
  return tensionVerdict(sym, 2, next?.sym, undefined, o)?.halves ?? null;
}

/** Beats into a dominant of `beats` where its altered half starts. */
export function splitPoint(beats: number, at: SplitAt = 'half'): number {
  if (at === 'whole') return 0;
  return at === 'half' ? Math.ceil(beats / 2) : Math.max(1, beats - (at === 'last2' ? 2 : 1));
}

/** One dominant in the chart as written, and what 13 → alt did with it. */
export interface TensionNote {
  /** Bar index (0-based) where it starts. */
  bar: number;
  sym: string;
  beats: number;
  /** The chord after it (the top, when the chart loops). */
  next?: string;
  why: TensionWhy;
  /** Split: its two halves, and how many beats each gets. */
  halves?: [string, string];
  lengths?: [number, number];
  /** Lydian, or altered from its first beat: what it becomes, all through. */
  whole?: string;
}

/** Every dominant in the chart, and whether it was split (and if not, why not): what the 13 → alt card lists. */
export function tensionReport(chart: Chart, opts: Omit<ReharmOptions, 'tension' | 'approach'>): TensionNote[] {
  // the dominants as Substitute and sus leave them (a tritone sub's D♭7 is the one split)
  const subbed = hasSubs(opts) ? substitute(chart, opts) : chart;
  const rs = runs(subbed.segments.filter((s) => s.added !== 'approach' && s.added !== 'tension').map((s) => ({ bar: s.bar, sym: s.sym, beats: s.beats })));
  const out: TensionNote[] = [];
  rs.forEach((r, i) => {
    const next = nextRun(rs, i, opts.loop)?.sym;
    const v = tensionVerdict(r.sym, r.beats, next, prevRun(rs, i, opts.loop)?.sym, opts);
    if (!v) return;
    const at = splitPoint(r.beats, opts.at);
    out.push({ bar: rs[i].bar, sym: r.sym, beats: r.beats, ...(next && { next }), why: v.why, ...(v.whole && { whole: v.whole }),
      ...(v.halves && { halves: v.halves, lengths: [at, r.beats - at] as [number, number] }) });
  });
  return out;
}

/**
 * What to do on a split dominant's halves (ASCII labels; the UI prettifies): on the natural half, what's coming;
 * on the altered half, what moves. Null for any other chord.
 */
export function tensionCue(sym: string, added: Added | undefined, next?: string): string | null {
  if (added !== 'tension') return null;
  if (sym === rootName(sym) + '7#11') return 'Lydian dominant: it isn\'t going down a 5th, so add the #11 and leave the 9 and 13 natural.';
  const natural = sym === rootName(sym) + '13';
  if (natural) {
    if (!next || rootName(next) !== rootName(sym)) return null;
    return `13 -> alt: natural now, ${next} next. Keep the shape; then ${moves(parseChord(next))}.`;
  }
  return `13 -> alt: from the natural shape, ${moves(parseChord(sym))}.`;
}

/** What the natural 9 and 13 move to on an altered half, from its symbol. */
function moves(c: Chord): string {
  const f = c.flags;
  if (f.alt) return 'the 13 down to b13 and the 9 to b9 or #9';
  const nine = f.b9 && f.s9 ? 'the 9 to b9 and #9' : f.b9 ? 'the 9 down to b9' : f.s9 ? 'the 9 up to #9' : '';
  const thirteen = f.b13 || c.fifths.includes(8) ? 'the 13 down to b13' : f.n13 ? 'the 13 stays' : '';
  const eleven = f.s11 ? 'add the #11' : '';
  if (!nine && thirteen && !f.n13) return [`${thirteen}, the 9 stays`, eleven].filter(Boolean).join(', '); // whole-tone: G9#5
  return [nine, thirteen, eleven].filter(Boolean).join(', ') || 'the colours alter';
}

/** The chord that approaches `target` from `prev` (null when it would add nothing). */
export function approachChord(target: string, prev: string, kind: Approach): string | null {
  if (kind === 'off') return null;
  const t = parseChord(target), p = parseChord(prev);
  if (kind === 'chromatic') {
    // the side the bass comes from (rising into the target: from below); a tritone away, from above
    const d = mod(t.root.pc - p.root.pc, 12);
    if (d === 1 || d === 11) return null; // already a half step away
    kind = d >= 1 && d <= 5 ? 'below' : 'above';
  }
  if (kind === 'commonTone' && (t.third !== 4 || target.includes('/'))) return null; // a major or dominant target
  const pc = t.root.pc + (kind === 'dominant' ? 7 : kind === 'above' ? 1 : kind === 'mediant' ? -4 : kind === 'commonTone' ? 0 : -1);
  const name = kind === 'commonTone' ? rootName(target) : simpleName(pc, kind !== 'below' && kind !== 'diminished');
  const sym = name + (kind === 'dominant' ? '7' : kind === 'diminished' || kind === 'commonTone' ? 'dim7' : quality(target));
  if (kind === 'commonTone') return sym === prev ? null : sym;
  if (sym === target || sym === prev || mod(p.root.pc - pc, 12) === 0) return null; // already there (a V, a tritone sub)
  return sym;
}

/** The chart with the practice chords added. The bars keep their lengths; a bar that changes stops being a "%". */
export function reharm(chart: Chart, opts: ReharmOptions): Chart {
  let cells: Cell[] = chart.segments.map((s) => ({ bar: s.bar, sym: s.sym, beats: s.beats, ...(s.added && { added: s.added }) }));
  if (hasSubs(opts)) cells = subCells(cells, opts);
  if (opts.tension) {
    // right to left, so splitting a run doesn't move the ones still to do
    const rs = runs(cells), prevs = rs.map((_, i) => prevRun(rs, i, opts.loop)?.sym);
    for (let i = rs.length - 1; i >= 0; i--) {
      const r = rs[i], next = nextRun(rs, i, opts.loop);
      const v = r.added === 'approach' || r.added === 'tension' || r.added === 'dark' ? null : tensionVerdict(r.sym, r.beats, next?.sym, prevs[i], opts);
      if (v?.whole) { cells = cells.map((c, k) => (k >= r.from && k < r.to ? { ...c, sym: v.whole!, added: 'tension' } : c)); continue; }
      if (v?.why !== 'split') continue;
      const split = v.halves!;
      cells = splitRun(cells, r, splitPoint(r.beats, opts.at), (c) => ({ ...c, sym: split[1], added: 'tension' }));
      // the first half (still unmarked: an altered half written as the chart has it keeps the same symbol)
      for (let k = r.from; k < cells.length && cells[k].sym === r.sym && cells[k].added !== 'tension'; k++) cells[k] = { ...cells[k], sym: split[0], added: 'tension' };
    }
  }
  if (opts.approach !== 'off') {
    const rs = runs(cells);
    for (let i = rs.length - 1; i >= 0; i--) {
      const r = rs[i], next = nextRun(rs, i, opts.loop);
      if (!next || (r.added && r.added !== 'sub' && r.added !== 'dark') || r.beats < 2) continue;
      const sym = approachChord(next.sym, r.sym, opts.approach);
      if (sym) cells = splitRun(cells, r, r.beats - 1, (c) => ({ ...c, sym, added: 'approach' }));
    }
  }
  return rebuild(chart, cells);
}

/**
 * Think's Darkest setting: a minor 7th going up a 4th turns altered dominant (Gm7 → G7alt before Cm7), for its last bar where
 * it's held over several. The ii of a written V stays, and so does a chord in `keep` (by segment: the player picked its
 * scale). One chord for one: the segments keep their places, so picks by position still fit.
 */
export function darken(chart: Chart, opts: { loop: boolean; keep?: boolean[] }): Chart {
  const cells: Cell[] = chart.segments.map((s) => ({ bar: s.bar, sym: s.sym, beats: s.beats, ...(s.added && { added: s.added }) }));
  const rs = runs(cells);
  let any = false;
  rs.forEach((r, i) => {
    const next = nextRun(rs, i, opts.loop);
    if (!next || r.added || r.sym.includes('/')) return;
    const c = parseChord(r.sym), to = parseChord(next.sym);
    if (c.nc || to.nc || c.type !== 'm7' || to.dominant || up(r.sym, next.sym) !== 5) return;
    const last = cells[r.to - 1]!.bar;
    for (let k = r.from; k < r.to; k++) {
      if (cells[k]!.bar !== last || opts.keep?.[k]) continue;
      cells[k] = { ...cells[k]!, sym: rootName(r.sym) + '7alt', added: 'dark' };
      any = true;
    }
  });
  return any ? rebuild(chart, cells) : chart;
}

/** Whether any of Substitute's or sus's switches is on. */
export const hasSubs = (o: SubOptions): boolean => !!(o.secondary || (o.domSub && o.domSub !== 'off') || o.minorIv || o.sus);

/** The chart with only Substitute and sus applied: what 13 → alt and approach chords then work on. */
export function substitute(chart: Chart, opts: SubOptions & { loop: boolean }): Chart {
  return rebuild(chart, subCells(chart.segments.map((s) => ({ bar: s.bar, sym: s.sym, beats: s.beats })), opts));
}

/** Interval in semitones from one run's root up to another's. */
const up = (from: string, to: string): number => mod(parseChord(to).root.pc - parseChord(from).root.pc, 12);
/** A V7 going down a 5th to its target (not a slash chord, not sus). */
const resolvingV = (sym: string, next?: string): boolean => {
  const c = parseChord(sym);
  return !!next && c.dominant && c.third === 4 && !sym.includes('/') && up(sym, next) === 5;
};

/**
 * Substitute, then sus, in that order: a secondary dominant can then be tritone-subbed (A7 → E♭7 → Dm7), and sus
 * only touches a V still as written. Each pass maps runs to new ones, right to left, so splits don't move the rest.
 */
function subCells(cells: Cell[], o: SubOptions & { loop: boolean }): Cell[] {
  const pass = (f: (rs: Run[], i: number, next: Run | undefined) => Cell[] | null) => {
    const rs = runs(cells);
    for (let i = rs.length - 1; i >= 0; i--) {
      if (rs[i].added && rs[i].added !== 'sub') continue;
      const out = f(rs, i, nextRun(rs, i, o.loop));
      if (out) cells = out;
    }
  };
  const swap = (r: Run, sym: string) => [...cells.slice(0, r.from), ...cells.slice(r.from, r.to).map((c) => ({ ...c, sym, added: 'sub' as const })), ...cells.slice(r.to)];
  if (o.secondary) pass((rs, i, next) => {
    const r = rs[i], c = parseChord(r.sym);
    if (!next || r.added || c.dominant || r.sym.includes('/') || next.sym.includes('/')) return null;
    if (c.type === 'dim7' || c.type === 'm7b5' || (c.third !== 3 && c.third !== 4)) return null;
    if (up(r.sym, next.sym) !== 5) return null;
    // a ii before its V stays a ii (its V as written: right to left, `next` is the run as it was)
    if (c.third === 3 && parseChord(next.sym).dominant) return null;
    return swap(r, rootName(r.sym) + '7');
  });
  if (o.domSub && o.domSub !== 'off') pass((rs, i, next) => {
    const r = rs[i];
    if (!resolvingV(r.sym, next?.sym)) return null;
    const t = parseChord(next!.sym);
    if (o.domSub === 'tritone') return swap(r, simpleName(parseChord(r.sym).root.pc + 6, true) + '7');
    if (t.dominant || t.third !== 4) return null; // the backdoor goes home to major
    const out = swap(r, simpleName(t.root.pc + 10, true) + '7');
    const prev = rs[i - 1];
    // its ii (a m7 a 5th above the V) becomes the iv: Dm7 G7 → Fm7 B♭7
    if (prev && !prev.added && parseChord(prev.sym).type === 'm7' && !prev.sym.includes('/') && up(r.sym, prev.sym) === 7) {
      cells = out;
      return swap(prev, simpleName(t.root.pc + 5, true) + 'm7');
    }
    return out;
  });
  if (o.minorIv) pass((rs, i, next) => {
    const r = rs[i], c = parseChord(r.sym);
    if (!next || r.added || c.dominant || c.third !== 4 || c.type === '7#5' || r.sym.includes('/')) return null;
    const t = parseChord(next.sym), d = up(r.sym, next.sym);
    if (!((d === 7 && !t.dominant && t.third === 4) || (d === 11 && t.third === 3 && !t.dominant && t.type === 'm7'))) return null; // IV → I, IV → iii
    const iv = rootName(r.sym) + 'm6';
    if (r.beats < 2) return swap(r, iv);
    return splitRun(cells, r, splitPoint(r.beats, 'half'), (x) => ({ ...x, sym: iv, added: 'sub' }));
  });
  if (o.sus) pass((rs, i, next) => {
    const r = rs[i];
    if (r.added || !resolvingV(r.sym, next?.sym)) return null;
    const sus = rootName(r.sym) + '7sus4', prev = rs[i - 1];
    // the ii over the V's root is its sus (Dm7/G = G9sus4): the ii-V becomes sus → 7
    if (prev && !prev.added && parseChord(prev.sym).third === 3 && parseChord(prev.sym).type === 'm7' && !prev.sym.includes('/') && up(r.sym, prev.sym) === 7) return swap(prev, sus);
    if (r.beats < 2) return null;
    // no ii: the V's own first half (the 7 left as written, for 13 → alt to split further)
    const out = splitRun(cells, r, splitPoint(r.beats, 'half'), (x) => ({ ...x, added: 'tension' }));
    // the cells left unmarked are the first half: they turn sus; the marker on the second half comes off again
    const end = r.to + out.length - cells.length; // one more cell when the split falls inside one
    return out.map((x, k) => (k < r.from || k >= end ? x : x.added ? { bar: x.bar, sym: x.sym, beats: x.beats } : { ...x, sym: sus, added: 'sub' as const }));
  });
  return cells;
}

/** The chart with each segment's symbol as given, one for one; one changed that no other option added is marked `added`. */
export function respell(chart: Chart, syms: string[], added: Added): Chart {
  if (chart.segments.every((s, i) => s.sym === syms[i])) return chart;
  return rebuild(chart, chart.segments.map((s, i) => {
    const mark = s.added ?? (s.sym === syms[i] ? undefined : added);
    return { bar: s.bar, sym: syms[i]!, beats: s.beats, ...(mark && { added: mark }) };
  }));
}

/** The diminished 7th that leads back to a chord: its V7♭9 without the root, named from the half step below (C: B°7). */
export function passingDim(chord: Chord): string {
  const name = spell(chord.root, 7, 11);
  return (/bb|##/.test(name) ? simpleName(chord.root.pc + 11, !name.includes('#')) : name) + 'dim7';
}

/**
 * Every chord of two beats or more gives its second half (beat 3 of a bar) to its passing diminished: Cm7 → Cm7 B°7.
 * The band plays it; the voicing drill hears it as the next step of the chord's own walk (`Segment.over`).
 */
export function passingDims(chart: Chart): Chart {
  const over: (Chord | null)[] = [];
  const cells = chart.segments.flatMap((s): Cell[] => {
    const cell = { bar: s.bar, sym: s.sym, beats: s.beats, ...(s.added && { added: s.added }) };
    over.push(null);
    if (s.beats < 2 || s.chord.nc || s.added === 'approach') return [cell];
    over.push(s.chord);
    const first = Math.ceil(s.beats / 2);
    return [{ ...cell, beats: first }, { bar: s.bar, sym: passingDim(s.chord), beats: s.beats - first, added: 'passing' }];
  });
  const out = rebuild(chart, cells);
  out.segments.forEach((s, i) => { if (over[i]) s.over = over[i]!; });
  return out;
}

function rebuild(chart: Chart, cells: Cell[]): Chart {
  const specs: BarSpec[] = chart.bars.map((b) => {
    const mine = cells.filter((c) => c.bar === b.index);
    return { beats: b.beats, chords: mine.map((c) => c.sym), durations: mine.map((c) => c.beats), added: mine.map((c) => c.added) };
  });
  specs.forEach((s, i) => {
    const prev = specs[i - 1];
    s.repeat = chart.bars[i].repeat && !!prev && s.chords.join() === prev.chords.join() && s.durations!.join() === prev.durations!.join();
  });
  return buildChart(specs, chart.form); // bar for bar, so the written form still fits
}

/** Whether splitting a dominant changes what the drill plays (guide tones and shells sound the same either way). */
export function tensionMatters(drill: VoicingDrill): boolean {
  const c = parseChord('C');
  const set = (sym: string) => [...drill.required(parseChord(sym), c), ...drill.colors(parseChord(sym), c)].sort((a, b) => a - b).join();
  return set('G13') !== set('G7alt');
}
