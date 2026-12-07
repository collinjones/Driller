// The player's own voicings: rules they set (one hand or two, how many notes, which tones must, may or never sound,
// where the root and the other tones sit, how wide, which intervals between neighbouring notes…) made into a voicing
// drill like the built-in ones, so the grader, hints, plans, chart shapes, Auto-play and the rules dialog all use it.
//
// One predicate decides: `setsFor` (which notes, per chord) and `spacingFault` (how they're stacked). The drill
// suggests from a vocabulary of the best-sounding stackings (capped, so plans stay fast) and accepts any voicing
// the predicate passes, in the vocabulary or not. Pure.
import type { Chord } from './chords';
import { mod } from './notes';
import { cleanName } from './progressions';
import { chordScale, closeShapes, plainDominant, resolvesTo, type Shape } from './voicingShapes';
import { DEFAULT_TASTE, roughness, wantedColours, type VoicingDrill } from './voicings';

/** A tone's place in a chord: root, 3rd (the 4th on sus chords), 5th, 7th (6th on sixth chords), or a colour slot. */
export type Role = 'R' | '3' | '5' | '7' | '9' | '11' | '13';
export const ROLES: Role[] = ['R', '3', '5', '7', '9', '11', '13'];
/** The tones besides the root, each must / may / never. */
export type Tone = Exclude<Role, 'R'>;
export const TONES: Tone[] = ['3', '5', '7', '9', '11', '13'];
export type Need = 'must' | 'may' | 'never';
/** The root: never played, free, somewhere in the voicing, or on the bottom or top. */
export type RootPlace = 'none' | 'any' | 'in' | 'bottom' | 'top';
/** Plain dominants (nothing written): natural colours only, the player's pick, or altered when they resolve. */
export type DomRule = 'natural' | 'free' | 'alter';

/** Neighbour intervals, 1 (a half step) to 11 (a major 7th); 12 stands for anything wider than an octave. */
export const STEP_KINDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export const stepKind = (semis: number): number => Math.min(semis, 12);

/** Each hand of a two-hand voicing spans at most a 10th. */
export const HAND_REACH = 16;
export const MIN_NOTES = 2;
export const MAX_NOTES = 6;
/** Widest voicing a spec may ask for: one hand, a 10th; two hands, three octaves. */
export const SPAN_LIMIT = { 1: 16, 2: 36 } as const;

export interface VoicingSpec {
  id: string;
  name: string;
  hands: 1 | 2;
  /** Notes in each voicing, 2-6 (a chord with too few tones to give takes fewer). */
  notes: number;
  root: RootPlace;
  tones: Record<Tone, Need>;
  /** Roles the bottom / top note may be (empty: any). The root's own place (bottom / top) overrides these. */
  bottom: Role[];
  top: Role[];
  /** Width, bottom note to top, in semitones. */
  minSpan: number;
  maxSpan: number;
  /** Intervals allowed between neighbouring notes (STEP_KINDS). */
  steps: number[];
  /** Two hands: notes in the left hand (0 = any split, as long as each hand can reach its notes). */
  lhNotes: number;
  /** Two hands, a set split: the widest step from the left hand's top note to the right hand's bottom one. */
  handGap: number;
  /** No half step between the top two notes (the top note is heard as the melody). */
  noTopHalf: boolean;
  /** No minor 9th between any two notes. */
  noMinor9: boolean;
  dominants: DomRule;
  /** Semitones of movement above the smoothest that still count as smooth. */
  leeway: number;
}

const ALL_STEPS = [...STEP_KINDS];

/** A fresh spec: four notes, rootless, 3rd and 7th, colours free (much like rootless A/B, any spacing). */
export function defaultSpec(id: string, hands: 1 | 2 = 1): VoicingSpec {
  return {
    id, name: hands === 2 ? 'My two-hand voicing' : 'My voicing', hands,
    notes: hands === 2 ? 5 : 4,
    root: hands === 2 ? 'bottom' : 'none',
    tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' },
    bottom: [], top: [],
    minSpan: 0, maxSpan: hands === 2 ? 28 : 12,
    steps: ALL_STEPS.filter((s) => hands === 2 || s < 12),
    lhNotes: hands === 2 ? 2 : 0, handGap: 7,
    noTopHalf: true, noMinor9: true,
    dominants: 'natural', leeway: 2,
  };
}

/** Ready starting points for the builder. */
export const TEMPLATES: { id: string; name: string; spec: Partial<VoicingSpec> }[] = [
  { id: 'rootless', name: 'Rootless, 4 notes', spec: { hands: 1, notes: 4, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, bottom: ['3', '7'], maxSpan: 11, steps: [1, 2, 3, 4, 5, 6] } },
  { id: 'shell', name: 'Shells, root low', spec: { hands: 1, notes: 3, root: 'bottom', tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'never', 11: 'never', 13: 'never' }, maxSpan: 16 } },
  { id: 'guide-top', name: 'Guide tone on top', spec: { hands: 1, notes: 4, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, top: ['3', '7'], maxSpan: 12 } },
  { id: 'quartal', name: 'Open, 4ths', spec: { hands: 1, notes: 3, root: 'none', tones: { 3: 'may', 5: 'may', 7: 'may', 9: 'may', 11: 'may', 13: 'may' }, steps: [5, 6], maxSpan: 12, noMinor9: true } },
  { id: 'cluster', name: 'Clusters (2nds)', spec: { hands: 1, notes: 4, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, steps: [1, 2, 3, 4], maxSpan: 9, noTopHalf: false } },
  { id: 'spread', name: 'Two-hand spread, 5', spec: { hands: 2, notes: 5, root: 'bottom', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'must', 11: 'may', 13: 'may' }, lhNotes: 2, handGap: 7, minSpan: 14, maxSpan: 28 } },
  { id: 'big', name: 'Two hands, 6, rootless', spec: { hands: 2, notes: 6, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'must', 11: 'may', 13: 'must' }, lhNotes: 3, handGap: 7, maxSpan: 26, steps: [2, 3, 4, 5, 6, 7] } },
];

export function fromTemplate(id: string, templateId: string): VoicingSpec {
  const t = TEMPLATES.find((x) => x.id === templateId);
  const base = defaultSpec(id, t?.spec.hands ?? 1);
  return cleanSpec({ ...base, ...t?.spec, name: t ? `My ${t.name.toLowerCase()}` : base.name, id });
}

// ---------------------------------------------------------------- cleaning (stored specs, and every edit)

const clampInt = (x: unknown, lo: number, hi: number, dflt: number) => {
  const n = Math.round(Number(x));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};
const oneOf = <T extends string>(x: unknown, all: readonly T[], dflt: T): T => (all.includes(x as T) ? (x as T) : dflt);

/** A spec made sound: every field present and in range, the width's ends in order, the left hand's split fitting. */
export function cleanSpec(raw: Partial<VoicingSpec> & { id: string }): VoicingSpec {
  const hands = raw.hands === 2 ? 2 : 1;
  const d = defaultSpec(raw.id, hands);
  const notes = clampInt(raw.notes, MIN_NOTES, MAX_NOTES, d.notes);
  const tones = {} as Record<Tone, Need>;
  for (const t of TONES) tones[t] = oneOf(raw.tones?.[t], ['must', 'may', 'never'] as const, d.tones[t]);
  const roles = (x: unknown) => (Array.isArray(x) ? ROLES.filter((r) => x.includes(r)) : []);
  const limit = SPAN_LIMIT[hands];
  const maxSpan = clampInt(raw.maxSpan, 1, limit, Math.min(d.maxSpan, limit));
  const steps = Array.isArray(raw.steps) ? ALL_STEPS.filter((s) => (raw.steps as unknown[]).includes(s)) : d.steps;
  return {
    id: raw.id,
    name: cleanName(typeof raw.name === 'string' ? raw.name : d.name),
    hands, notes,
    root: oneOf(raw.root, ['none', 'any', 'in', 'bottom', 'top'] as const, d.root),
    tones,
    bottom: roles(raw.bottom), top: roles(raw.top),
    minSpan: clampInt(raw.minSpan, 0, maxSpan, 0), maxSpan,
    steps: steps.length ? steps : d.steps,
    lhNotes: hands === 2 ? clampInt(raw.lhNotes, 0, notes - 1, Math.min(d.lhNotes, notes - 1)) : 0,
    handGap: clampInt(raw.handGap, 1, 24, d.handGap),
    noTopHalf: typeof raw.noTopHalf === 'boolean' ? raw.noTopHalf : d.noTopHalf,
    noMinor9: typeof raw.noMinor9 === 'boolean' ? raw.noMinor9 : d.noMinor9,
    dominants: oneOf(raw.dominants, ['natural', 'free', 'alter'] as const, d.dominants),
    leeway: clampInt(raw.leeway, 0, 6, d.leeway),
  };
}

/** Stored specs, cleaned: bad entries dropped, ids unique, sorted by name. */
export function parseSpecs(raw: unknown): VoicingSpec[] {
  if (!Array.isArray(raw)) return [];
  const out: VoicingSpec[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id || out.some((x) => x.id === r.id)) continue;
    out.push(cleanSpec(r));
  }
  return sortSpecs(out);
}

const sortSpecs = (list: VoicingSpec[]) => [...list].sort((a, b) => a.name.localeCompare(b.name));

/** Add or replace a spec (by id). */
export const putSpec = (list: readonly VoicingSpec[], spec: VoicingSpec): VoicingSpec[] =>
  sortSpecs([...list.filter((s) => s.id !== spec.id), cleanSpec(spec)]);
export const removeSpec = (list: readonly VoicingSpec[], id: string): VoicingSpec[] => list.filter((s) => s.id !== id);

/** Custom drills' ids carry this prefix, so they never clash with built-in ones. */
export const MY_PREFIX = 'my:';
export const specDrillId = (specId: string): string => MY_PREFIX + specId;
export const isMyDrillId = (id: string): boolean => id.startsWith(MY_PREFIX);
export const specIdOf = (drillId: string): string | null => (isMyDrillId(drillId) ? drillId.slice(MY_PREFIX.length) : null);

// ---------------------------------------------------------------- the rules, per chord

/** A tone's role in a chord (rels are semitones above the root). */
export function roleOf(rel: number, c: Chord): Role {
  if (rel === 0) return 'R';
  if (rel === c.third) return '3';
  if (rel === c.seventh) return '7';
  if (c.fifths.includes(rel)) return '5';
  return rel <= 3 ? '9' : rel <= 6 ? '11' : '13';
}

/** What a role is called on screen: "3rd", "7th"… with the chord's own meaning (4th on sus, 6th on sixth chords). */
export const ROLE_NAMES: Record<Role, string> = { R: 'root', 3: '3rd', 5: '5th', 7: '7th', 9: '9th', 11: '11th', 13: '13th' };

const needOf = (spec: VoicingSpec, r: Role): Need => (r === 'R' ? (spec.root === 'none' ? 'never' : spec.root === 'any' ? 'may' : 'must') : spec.tones[r]);

/** The b9, #9 and b13 an altered-dominant rule asks for. */
const ALTERATIONS = [1, 3, 8];

/** One set of notes (rels, sorted) a chord may take, and what its colours cost (0 = textbook). */
interface NoteSet { rels: number[]; odd: number; primary?: boolean }

/**
 * The note sets a spec allows over a chord, at `size` notes: the chord's scale (no avoid notes), less the roles set to
 * never; every must role present (a role the chord has no note for is skipped); then the most of the symbol's written
 * colours that fit, and an altered colour on a resolving plain dominant when the spec says so.
 */
function setsAt(spec: VoicingSpec, c: Chord, next: Chord | undefined, size: number): NoteSet[] {
  const { tones, odd } = chordScale(c);
  const oddOk = !(plainDominant(c) && spec.dominants === 'natural');
  const palette = [...new Set([0, c.third, c.seventh, ...c.fifths, ...tones, ...(oddOk ? odd : [])])]
    .filter((r) => needOf(spec, roleOf(r, c)) !== 'never').sort((a, b) => a - b);
  const musts = ROLES.filter((r) => needOf(spec, r) === 'must' && palette.some((x) => roleOf(x, c) === r));
  let sets: NoteSet[] = [];
  for (const rels of combinations(palette, size)) {
    if (!musts.every((r) => rels.some((x) => roleOf(x, c) === r))) continue;
    sets.push({ rels, odd: rels.filter((r) => odd.includes(r) && !tones.includes(r)).length });
  }
  // a written colour is played: keep the sets holding the most of them (the half-diminished 11 counts as written)
  const want = wantedColours(c).filter((r) => palette.includes(r));
  if (want.length) {
    const score = (s: NoteSet) => want.filter((r) => s.rels.includes(r)).length;
    const best = Math.max(0, ...sets.map(score));
    sets = sets.filter((s) => score(s) === best);
  }
  if (spec.dominants === 'alter' && plainDominant(c) && resolvesTo(c, next)) {
    const altered = sets.filter((s) => s.rels.some((r) => ALTERATIONS.includes(r)));
    if (altered.length) sets = altered;
  }
  return sets;
}

function combinations<T>(items: T[], k: number): T[][] {
  if (k <= 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, k - 1).map((x) => [first, ...x]), ...combinations(rest, k)];
}

/** Where the bottom and top notes may be (null: anywhere), with the root's own place taking over. */
function ends(spec: VoicingSpec): { bottom: Role[] | null; top: Role[] | null } {
  return {
    bottom: spec.root === 'bottom' ? ['R'] : spec.bottom.length ? spec.bottom : null,
    top: spec.root === 'top' ? ['R'] : spec.top.length ? spec.top : null,
  };
}

/**
 * Why a stacking (pitches low to high, any octave) breaks the spec's spacing rules, in a few words; null when it
 * keeps them. Which notes it holds is `setsFor`'s business.
 */
export function spacingFault(spec: VoicingSpec, c: Chord, v: number[]): string | null {
  const n = v.length;
  if (n < 2) return null;
  const role = (m: number) => roleOf(mod(m - c.root.pc, 12), c);
  const { bottom, top } = ends(spec);
  const list = (rs: Role[]) => rs.map((r) => (r === 'R' ? 'the root' : 'the ' + ROLE_NAMES[r])).join(' or ');
  if (bottom && !bottom.includes(role(v[0]))) return `the bottom note must be ${list(bottom)}`;
  if (top && !top.includes(role(v[n - 1]))) return `the top note must be ${list(top)}`;
  const span = v[n - 1] - v[0];
  if (span > spec.maxSpan) return `it spans ${span} semitones; at most ${spec.maxSpan}`;
  if (span < spec.minSpan) return `it spans ${span} semitones; at least ${spec.minSpan}`;
  for (let i = 1; i < n; i++) {
    const s = v[i] - v[i - 1];
    if (!spec.steps.includes(stepKind(s))) return `${INTERVAL_NAMES[stepKind(s)]} between neighbouring notes isn't allowed`;
  }
  if (spec.noTopHalf && v[n - 1] - v[n - 2] === 1) return 'no half step on top';
  if (spec.noMinor9) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (v[j] - v[i] === 13) return 'no minor 9ths';
  if (spec.hands === 2) {
    const fits = (l: number) => v[l - 1] - v[0] <= HAND_REACH && v[n - 1] - v[l] <= HAND_REACH;
    if (spec.lhNotes > 0) {
      const l = Math.min(spec.lhNotes, n - 1);
      if (!fits(l)) return `a hand spans more than a 10th (left hand: the bottom ${l})`;
      if (v[l] - v[l - 1] > spec.handGap) return `the hands are more than ${spec.handGap} semitones apart`;
    } else if (![...Array(n - 1).keys()].some((i) => fits(i + 1))) return 'no split leaves each hand within a 10th';
  }
  return null;
}

/** Interval names by semitones (STEP_KINDS; 12 = wider than an octave). */
export const INTERVAL_NAMES: Record<number, string> = {
  1: 'a half step', 2: 'a whole step', 3: 'a minor 3rd', 4: 'a major 3rd', 5: 'a 4th', 6: 'a tritone', 7: 'a 5th',
  8: 'a minor 6th', 9: 'a major 6th', 10: 'a minor 7th', 11: 'a major 7th', 12: 'more than an octave',
};
export const INTERVAL_SHORT: Record<number, string> = { 1: 'm2', 2: 'M2', 3: 'm3', 4: 'M3', 5: 'P4', 6: 'TT', 7: 'P5', 8: 'm6', 9: 'M6', 10: 'm7', 11: 'M7', 12: '>8ve' };

// ---------------------------------------------------------------- the vocabulary, per chord

/** Voicings suggested per chord at most (each in every octave of the range): enough to move smoothly, few enough to plan fast. */
export const VOCAB = { 1: 40, 2: 48 } as const;
/**
 * Search budget, shared by a chord's note sets (each gets at least NODE_FLOOR), so very open rules still answer
 * quickly. It only bounds what's suggested: the rule check accepts any stacking of any allowed set.
 */
const NODE_BUDGET = 40000;
const NODE_FLOOR = 400;

/** What a chord takes under a spec: its note sets (keyed by sorted rels), the vocabulary, and how many notes. */
export interface ChordTable {
  size: number;
  /** Every note set the rules allow at this size (sorted rels joined), stackable or not past the search budget. */
  sets: Map<string, NoteSet>;
  shapes: Shape[];
  /** Nothing keeps the rules on this chord: the vocabulary is close position instead (the builder warns). */
  fallback: boolean;
}

const shapeName = (rels: number[], c: Chord) => rels.map((r) => roleOf(r, c)).join('·');

/** Every stacking of one note set that keeps the spacing rules, as exact shapes (up to the search budget). */
function stackings(spec: VoicingSpec, c: Chord, set: NoteSet, primary: boolean, budget: number): Shape[] {
  const out: Shape[] = [];
  const k = set.rels.length;
  let nodes = 0;
  const { bottom } = ends(spec);
  const walk = (pos: number[], rels: number[], gaps: number[]) => {
    if (++nodes > budget) return;
    if (pos.length === k) {
      if (!spacingFault(spec, c, pos.map((p) => p + c.root.pc))) out.push({ name: shapeName(rels, c), rels, primary, gaps, ...(primary ? {} : { odd: 1 + set.odd }) });
      return;
    }
    const last = pos[pos.length - 1];
    for (const r of set.rels) {
      if (rels.includes(r)) continue;
      const base = 1 + mod(r - rels[rels.length - 1] - 1, 12);
      for (let oct = 0; ; oct++) {
        const step = base + 12 * oct;
        const at = last + step;
        if (at - pos[0] > spec.maxSpan) break;
        if (!spec.steps.includes(stepKind(step))) continue;
        if (spec.noMinor9 && pos.some((p) => at - p === 13)) continue;
        walk([...pos, at], [...rels, r], [...gaps, oct]);
      }
    }
  };
  for (const r of set.rels) if (!bottom || bottom.includes(roleOf(r, c))) walk([r], [r], []);
  return out;
}

/** How a stacking sounds on its own, for ranking the vocabulary: colours, rough intervals, seconds at the bottom. */
function rank(sh: Shape): number {
  const pos = [sh.rels[0]];
  sh.rels.slice(1).forEach((r, i) => pos.push(pos[i] + 1 + mod(r - sh.rels[i] - 1, 12) + 12 * (sh.gaps?.[i] ?? 0)));
  const lowTight = pos.length > 2 && pos[1] - pos[0] < 3 ? 1 : 0;
  return 1.5 * (sh.primary ? 0 : sh.odd ?? 1) + roughness(pos) + lowTight + 0.03 * (pos[pos.length - 1] - pos[0]);
}

/**
 * The best-sounding `n` stackings, spread over every bottom-and-top pairing: in rounds, the best of each pairing not
 * yet taken. A vocabulary of near-twins (one top note in many inner spacings) leaves the plan nothing to step to.
 */
function varied(shapes: Shape[], n: number): Shape[] {
  const groups = new Map<string, Shape[]>();
  for (const { sh } of shapes.map((sh) => ({ sh, cost: rank(sh) })).sort((a, b) => a.cost - b.cost)) {
    const k = `${sh.rels[0]}|${sh.rels[sh.rels.length - 1]}`;
    groups.set(k, [...(groups.get(k) ?? []), sh]);
  }
  const out: Shape[] = [];
  for (let round = 0; out.length < n && out.length < shapes.length; round++) {
    for (const g of groups.values()) if (g[round] && out.length < n) out.push(g[round]);
  }
  return out;
}

/**
 * The note sets and vocabulary for a chord. A chord with too few tones to give takes fewer notes (sixth and
 * diminished chords, or rules that leave little); one where nothing keeps the rules plays close position.
 */
export function chordTable(spec: VoicingSpec, c: Chord, next?: Chord): ChordTable {
  for (let size = spec.notes; size >= MIN_NOTES; size--) {
    const sets = setsAt(spec, c, next, size);
    const primaryAny = sets.some((s) => s.odd === 0);
    const least = Math.min(...sets.map((s) => s.odd));
    const shapes: Shape[] = [];
    const all = new Map<string, NoteSet>();
    const budget = Math.max(NODE_FLOOR, Math.floor(NODE_BUDGET / Math.max(1, sets.length)));
    for (const s of sets) {
      // when every set has odd colours, the cheapest are the textbook ones here
      const primary = primaryAny ? s.odd === 0 : s.odd === least;
      all.set(s.rels.join(), { ...s, primary });
      shapes.push(...stackings(spec, c, s, primary, budget));
    }
    if (!shapes.length) continue;
    return { size, sets: all, shapes: varied(shapes, VOCAB[spec.hands]), fallback: false };
  }
  const shapes = closeShapes(c, Math.min(spec.notes, 4) < 3 ? 3 : Math.min(spec.notes, 4)).map((sh) => ({ ...sh, name: 'close (fallback)' }));
  return { size: shapes[0]?.rels.length ?? spec.notes, sets: new Map(), shapes, fallback: true };
}

/** The interval from each note of a voicing to the next, as octaves past the closest stacking. */
function gapsOf(sorted: number[]): number[] {
  return sorted.slice(1).map((m, i) => Math.floor((m - sorted[i] - 1) / 12));
}

// ---------------------------------------------------------------- the drill

/**
 * The spec as a drill. Its shapes are the vocabulary (what's suggested); `match` accepts any voicing that keeps the
 * rules; `whyNot` says which rule a voicing with the right notes breaks. Taste centres on the left hand's or both
 * hands' usual register.
 */
export function specDrill(spec: VoicingSpec, id = specDrillId(spec.id)): VoicingDrill {
  const cache = new Map<string, ChordTable>();
  const table = (c: Chord, next?: Chord): ChordTable => {
    const key = c.sym + (spec.dominants === 'alter' && plainDominant(c) && resolvesTo(c, next) ? '|alt' : '');
    let t = cache.get(key);
    if (!t) { t = chordTable(spec, c, next); cache.set(key, t); }
    return t;
  };
  const required = (c: Chord, next?: Chord) => {
    const t = table(c, next);
    if (t.fallback) return [...new Set(t.shapes.flatMap((sh) => sh.rels))].filter((r) => t.shapes.every((sh) => sh.rels.includes(r))).sort((a, b) => a - b);
    const sets = [...t.sets.values()];
    return sets.length ? sets[0].rels.filter((r) => sets.every((s) => s.rels.includes(r))) : [];
  };
  const reach = spec.hands === 2 ? 'wide' : 'left';
  return {
    id,
    name: spec.name,
    level: 'mine',
    description: describeSpec(spec),
    reach,
    size: spec.notes,
    required,
    colors: (c, next) => {
      const t = table(c, next);
      const req = new Set(required(c, next));
      const all = t.fallback ? t.shapes.flatMap((sh) => sh.rels) : [...t.sets.values()].flatMap((s) => s.rels);
      return [...new Set(all)].filter((r) => !req.has(r)).sort((a, b) => a - b);
    },
    shapes: (c, next) => table(c, next).shapes,
    match: (sorted, c, next) => {
      const t = table(c, next);
      const rels = sorted.map((m) => mod(m - c.root.pc, 12));
      const gaps = gapsOf(sorted);
      // close position (the fallback) takes any spacing; the player's own shapes are exact
      const same = (sh: Shape) => sh.rels.every((r, i) => r === rels[i]) && (!sh.gaps || sh.gaps.every((g, i) => g === gaps[i]));
      const known = t.shapes.find((sh) => sh.rels.length === rels.length && same(sh));
      if (known || t.fallback) return known ?? null;
      const set = t.sets.get([...rels].sort((a, b) => a - b).join());
      if (!set || spacingFault(spec, c, sorted)) return null;
      return { name: shapeName(rels, c), rels, gaps, primary: !!set.primary, ...(set.primary ? {} : { odd: 1 + set.odd }) };
    },
    whyNot: (sorted, c) => spacingFault(spec, c, sorted),
    alterResolving: spec.dominants === 'alter',
    maxSpan: spec.maxSpan,
    shapeWord: 'spaced by your rules',
    leeway: spec.leeway,
    taste: { ...DEFAULT_TASTE, centre: spec.hands === 2 ? 62 : 57, top: spec.hands === 2 ? 0.7 : 0.5 },
  };
}

// ---------------------------------------------------------------- in words (the drill's (i) tip)

const NOTE_WORDS = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six'];

/** The spec in a sentence or two: the drill list's description. */
export function describeSpec(spec: VoicingSpec): string {
  const must = TONES.filter((t) => spec.tones[t] === 'must').map((t) => ROLE_NAMES[t]);
  const never = TONES.filter((t) => spec.tones[t] === 'never').map((t) => ROLE_NAMES[t]);
  const root = { none: 'no root', any: 'the root optional', in: 'the root somewhere', bottom: 'the root on the bottom', top: 'the root on top' }[spec.root];
  const parts = [`${NOTE_WORDS[spec.notes]} notes, ${spec.hands === 2 ? 'two hands' : 'one hand'}, ${root}`];
  if (must.length) parts.push(`must hold the ${and(must)}`);
  if (never.length) parts.push(`never the ${and(never)}`);
  const { bottom, top } = ends(spec);
  if (bottom && spec.root !== 'bottom') parts.push(`bottom note: ${bottom.map((r) => ROLE_NAMES[r]).join(' or ')}`);
  if (top && spec.root !== 'top') parts.push(`top note: ${top.map((r) => ROLE_NAMES[r]).join(' or ')}`);
  parts.push(spec.minSpan ? `${spec.minSpan}–${spec.maxSpan} semitones wide` : `at most ${spec.maxSpan} semitones wide`);
  if (spec.steps.length < STEP_KINDS.length) parts.push(`neighbours ${spec.steps.map((s) => INTERVAL_SHORT[s]).join(' ')}`);
  if (spec.hands === 2 && spec.lhNotes) parts.push(`${spec.lhNotes} in the left hand, the hands within ${spec.handGap}`);
  const dom = { natural: 'plain dominants unaltered', free: 'dominants coloured freely', alter: 'resolving dominants altered' }[spec.dominants];
  return parts.join('; ') + `; ${dom}.`;
}

const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// ---------------------------------------------------------------- keeping the rules consistent

const ROOT_MUST: RootPlace[] = ['in', 'bottom', 'top'];
/** Tones every voicing must hold (the root counts when it must be played). */
export const mustCount = (s: VoicingSpec): number => (ROOT_MUST.includes(s.root) ? 1 : 0) + TONES.filter((t) => s.tones[t] === 'must').length;
/** Tones a voicing may use at all: each role not set to never (the root if played). The most notes the rules can fill. */
export const allowedTones = (s: VoicingSpec): number => (s.root === 'none' ? 0 : 1) + TONES.filter((t) => s.tones[t] !== 'never').length;

/** How narrow and how wide any stacking of the spec's notes can be, from the neighbour intervals it allows. */
export function widthBounds(s: VoicingSpec): { lo: number; hi: number } {
  const gaps = s.notes - 1;
  const limit = SPAN_LIMIT[s.hands];
  const widest = s.steps.includes(12) ? limit : Math.max(...s.steps) * gaps;
  return { lo: Math.min(...s.steps) * gaps, hi: Math.min(limit, widest) };
}

/**
 * Why the rules can't all hold, on any chord (null: they can). These are what the builder never lets happen:
 * on a given chord, a spec may still find nothing (see `diagnose`), but never for these reasons.
 */
export function specConflict(s: VoicingSpec): string | null {
  const m = mustCount(s), a = allowedTones(s);
  const w = widthBounds(s);
  if (a < MIN_NOTES) return `a voicing needs at least ${MIN_NOTES} tones it may play`;
  if (m > MAX_NOTES) return `${m} tones would be Must, but a voicing has at most ${MAX_NOTES} notes`;
  if (m > s.notes) return `${m} tones are Must, but there are only ${s.notes} notes: add a note first, or make a tone May`;
  if (s.notes > a) return `only ${a} tones are allowed (the rest are Never), so at most ${a} notes`;
  if (s.maxSpan < w.lo) return `${s.notes} notes at least ${INTERVAL_NAMES[Math.min(...s.steps)]} apart span ${w.lo} semitones or more`;
  if (s.minSpan > w.hi) return `${s.notes} notes at most ${INTERVAL_NAMES[Math.max(...s.steps)]} apart span ${w.hi} semitones at most`;
  return null;
}

/** A change made consistent: the spec after it, what else moved to make room (in words), or why it can't be made. */
export interface Settled { spec: VoicingSpec; note: string | null; blocked: string | null }

/**
 * Make a just-changed spec consistent by moving the other settings, never the one changed: the note count rises to
 * hold every Must or falls to the tones left; the width follows the intervals; a bottom or top note set to Never
 * leaves those lists. What can't be fixed that way is `blocked` (and the builder greys that choice out).
 */
export function settle(raw: VoicingSpec, changed: string): Settled {
  let x = cleanSpec(raw);
  const notes: string[] = [];
  for (const k of ['bottom', 'top'] as const) {
    const gone = x[k].filter((r) => needOf(x, r) === 'never');
    if (gone.length) {
      x = { ...x, [k]: x[k].filter((r) => !gone.includes(r)) };
      notes.push(`${k === 'bottom' ? 'Bottom' : 'Top'} note: not the ${gone.map((r) => ROLE_NAMES[r]).join(' or ')} (Never now)${x[k].length ? '' : ', so any'}`);
    }
  }
  if (changed !== 'notes') {
    const m = mustCount(x), a = allowedTones(x);
    if (m > x.notes && m <= MAX_NOTES && m <= a) { x = { ...x, notes: m }; notes.push(`Notes: ${m}, to hold every Must`); }
    else if (x.notes > a && a >= Math.max(m, MIN_NOTES)) { x = { ...x, notes: a }; notes.push(`Notes: ${a}, the tones left to play`); }
    x = cleanSpec(x); // the left hand's share follows the note count
  }
  if (changed !== 'minSpan' && changed !== 'maxSpan' && changed !== 'width') {
    const w = widthBounds(x);
    if (x.maxSpan < w.lo && w.lo <= SPAN_LIMIT[x.hands]) { x = { ...x, maxSpan: w.lo }; notes.push(`Width: at most ${w.lo}, the least these notes and intervals take`); }
    if (x.minSpan > w.hi) { x = { ...x, minSpan: w.hi }; notes.push(`Width: at least ${w.hi}, the most these notes and intervals reach`); }
  }
  return { spec: x, note: notes.length ? notes.join(' · ') : null, blocked: specConflict(x) };
}

/** A loosening that would let a chord the rules can't voice find voicings: what to say, and the change. */
export interface Fix { label: string; patch: Partial<VoicingSpec> }

/**
 * Which single rule to loosen so a chord gets voicings (each tried on its own, only those that work). Empty: it
 * takes more than one.
 */
export function diagnose(spec: VoicingSpec, c: Chord, next?: Chord): Fix[] {
  const limit = SPAN_LIMIT[spec.hands];
  const tries: (Fix | false)[] = [
    spec.steps.length < STEP_KINDS.length && { label: 'Neighbours: all intervals', patch: { steps: [...STEP_KINDS].filter((k) => spec.hands === 2 || k < 12) } },
    spec.maxSpan < limit && { label: `Width: at most ${limit}`, patch: { maxSpan: limit } },
    spec.minSpan > 0 && { label: 'Width: no minimum', patch: { minSpan: 0 } },
    spec.root !== 'bottom' && spec.bottom.length > 0 && { label: 'Bottom note: any', patch: { bottom: [] } },
    spec.root !== 'top' && spec.top.length > 0 && { label: 'Top note: any', patch: { top: [] } },
    (spec.root === 'bottom' || spec.root === 'top') && { label: 'Root: inside', patch: { root: 'in' } },
    (spec.noTopHalf || spec.noMinor9) && { label: 'Avoid: nothing', patch: { noTopHalf: false, noMinor9: false } },
    spec.hands === 2 && spec.lhNotes > 0 && { label: 'Left hand: any split', patch: { lhNotes: 0 } },
    spec.notes > Math.max(MIN_NOTES, mustCount(spec)) && { label: `Notes: ${spec.notes - 1}`, patch: { notes: spec.notes - 1 } },
    plainDominant(c) && spec.dominants === 'natural' && { label: 'Dominants: free', patch: { dominants: 'free' } },
  ];
  return tries.filter((t): t is Fix => !!t).filter((t) => {
    const x = cleanSpec({ ...spec, ...t.patch });
    return !specConflict(x) && !chordTable(x, c, next).fallback;
  });
}

/** What the builder warns about: rules that can't all hold, and the chords nothing fits. */
export function specProblems(spec: VoicingSpec, chords: Chord[]): { conflict: string | null; noFit: string[] } {
  const conflict = specConflict(spec);
  const seen = new Set<string>();
  const noFit: string[] = [];
  chords.forEach((c, i) => {
    if (seen.has(c.sym)) return;
    seen.add(c.sym);
    if (chordTable(spec, c, chords[i + 1]).fallback) noFit.push(c.sym);
  });
  return { conflict, noFit };
}
