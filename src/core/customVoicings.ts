// The player's own voicings: rules they set (one hand or two, how many notes, which tones must, may or never sound,
// where the root and the other tones sit, how wide, which intervals between neighbouring notes…) made into a voicing
// drill like the built-in ones, so the grader, hints, plans, chart shapes, Auto-play and the rules dialog all use it.
//
// One predicate decides: `setsFor` (which notes, per chord) and `spacingFault` (how they're stacked). The drill
// suggests from a vocabulary of the best-sounding stackings (capped, so plans stay fast) and accepts any voicing
// the predicate passes, in the vocabulary or not. Pure.
import { bassRel, type Chord } from './chords';
import { mod } from './notes';
import { cleanName } from './progressions';
import { chordScale, closeShapes, fallbackShapes, plainDominant, resolvesTo, type Shape } from './voicingShapes';
import { DEFAULT_TASTE, roughness, wantedColours, type VoicingDrill } from './voicings';

/** A tone's place in a chord: root, 3rd (the 4th on sus chords), 5th, 7th (6th on sixth chords), or a colour slot. */
export type Role = 'R' | '3' | '5' | '7' | '9' | '11' | '13';
export const ROLES: Role[] = ['R', '3', '5', '7', '9', '11', '13'];
/** The tones besides the root, each must / may / never. */
export type Tone = Exclude<Role, 'R'>;
export const TONES: Tone[] = ['3', '5', '7', '9', '11', '13'];
/** Must, may, never, or only when the chord symbol writes it ('written': colours, the 9, 11 and 13). */
export type Need = 'must' | 'may' | 'written' | 'never';
export const NEEDS: Need[] = ['must', 'may', 'written', 'never'];
/** The tones that may be set to 'written': the colours. */
export const WRITTEN_OK: Role[] = ['9', '11', '13'];
/**
 * Chord kinds, for tones that differ by kind (minor takes the 11, half-diminished always the 11, major the 9 and 13…).
 * Sixth chords are major or minor; sus and altered dominants are dominants.
 */
export type ChordKind = 'major' | 'dominant' | 'sus' | 'minor' | 'tonicMinor' | 'half' | 'dim';
export const KINDS: { id: ChordKind; label: string; name: string; ex: string }[] = [
  { id: 'major', label: 'maj', name: 'major', ex: 'Cmaj7, C6, Cmaj9' },
  { id: 'dominant', label: '7', name: 'dominant', ex: 'C7, C13, C7♭9, C7alt' },
  { id: 'sus', label: 'sus', name: 'sus', ex: 'C7sus, C9sus' },
  { id: 'minor', label: 'm7', name: 'minor 7th', ex: 'Cm7, Cm9, Cm11' },
  { id: 'tonicMinor', label: 'm6', name: 'tonic minor', ex: 'Cm6, Cm(maj7)' },
  { id: 'half', label: 'ø', name: 'half-diminished', ex: 'Cm7♭5' },
  { id: 'dim', label: '°', name: 'diminished', ex: 'Cdim7' },
];
export function kindOf(c: Chord): ChordKind {
  switch (c.type) {
    case 'm7b5': return 'half';
    case 'dim7': return 'dim';
    case 'm7': return 'minor';
    case 'm6': case 'mMaj7': return 'tonicMinor';
    case '7': case '7#5': return c.third === 5 ? 'sus' : 'dominant';
    default: return 'major';
  }
}
/** A kind's own settings, over the spec's: each role it sets (the root too: whether it's played, not where). */
export type KindNeeds = Partial<Record<Role, Need>> & {
  guides?: number;
  /** The bottom / top note's tones on this kind of chord (empty: any), in place of the spec's own lists. */
  bottom?: Role[];
  top?: Role[];
  /** Tones never together on this kind of chord, in place of the spec's own pairs (half-diminished: the 11 in the root's slot). */
  apart?: string[];
  /** Interval stacks on this kind of chord, in place of the spec's own (empty: none, Neighbours decides there). */
  stacks?: number[][];
};
/** The root: never played, free, somewhere in the voicing, or on the bottom or top. */
export type RootPlace = 'none' | 'any' | 'in' | 'bottom' | 'top';
/** Plain dominants (nothing written): natural colours only, the player's pick, or altered when they resolve. */
export type DomRule = 'natural' | 'free' | 'alter';

/** A forms only, B forms only, both, or as built (no voicing turned: the rules' own stackings, each as it stands). */
export type Forms = 'A' | 'B' | 'AB' | 'built';
export const FORMS: Forms[] = ['A', 'B', 'AB', 'built'];
/** Whether a spec turns voicings into their other form (A only, B only, A & B); 'built' never does. */
export const turnsForms = (s: { forms: Forms }): boolean => s.forms !== 'built';

/**
 * Spacings of a close voicing: close itself (inside an octave), or with notes dropped an octave from it, counted from
 * the top: drop 2 (the second), drop 3 (the third), drop 2 & 4 (the second and fourth). Sax sections and guitar.
 */
export type Drop = 'close' | 'drop2' | 'drop3' | 'drop24';
export const DROPS: Drop[] = ['close', 'drop2', 'drop3', 'drop24'];
export const DROP_NAMES: Record<Drop, string> = { close: 'close', drop2: 'drop 2', drop3: 'drop 3', drop24: 'drop 2 & 4' };

/** Which spacings a voicing (pitches, low to high, no doubled pitch classes) is: the close voicing it comes from, read back. */
export function dropsOf(v: number[]): Drop[] {
  const n = v.length;
  const close = (u: number[]) => u[u.length - 1] - u[0] < 12 && new Set(u.map((m) => mod(m, 12))).size === u.length;
  const fromTop = (u: number[], m: number) => u.length - u.indexOf(m);
  const out: Drop[] = [];
  if (close(v)) out.push('close');
  if (n >= 3) {
    const up = v[0] + 12;
    const u = [...v.slice(1), up].sort((a, b) => a - b);
    if (close(u)) {
      if (fromTop(u, up) === 2) out.push('drop2');
      if (n >= 4 && fromTop(u, up) === 3) out.push('drop3');
    }
  }
  if (n >= 4) {
    const a = v[0] + 12, b = v[1] + 12;
    const u = [...v.slice(2), a, b].sort((x, y) => x - y);
    if (close(u) && new Set([fromTop(u, a), fromTop(u, b)]).size === 2 && [fromTop(u, a), fromTop(u, b)].sort().join() === '2,4') out.push('drop24');
  }
  return out;
}

/** The fewest notes each spacing takes: a drop 2 drops one note under two others, drop 3 and drop 2 & 4 need four. */
export const DROP_MIN: Record<Drop, number> = { close: 2, drop2: 3, drop3: 4, drop24: 4 };
/** Whether every spacing set is a drop (each wider than an octave: at least 13 semitones). */
export const dropsOnly = (s: { drops: Drop[] }): boolean => s.drops.length > 0 && s.drops.every((d) => d !== 'close');

/** How wide a voicing in the spec's spacings can be: close under an octave, drops under two (no limit when off). */
const dropReach = (s: { drops: Drop[] }): number => (!s.drops.length ? Infinity : s.drops.every((d) => d === 'close') ? 12 : 24);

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
  /** Tones set apart for a kind of chord (only those that differ from `tones` and the root's own setting). */
  kinds: Partial<Record<ChordKind, KindNeeds>>;
  /** Guide tones (the 3rd and 7th) every voicing holds at least: 0, 1 (either) or 2 (both). A kind may set its own. */
  guides: number;
  /** Roles the bottom / top note may be (empty: any). The root's own place (bottom / top) overrides these. */
  bottom: Role[];
  top: Role[];
  /**
   * Of the bottom note's roles, the one suggested first (null: none above the others). The others still count, and
   * are suggested where they move less: a shape with another bottom costs a little more (`preferredShape`).
   */
  preferBottom: Role | null;
  /** Width, bottom note to top, in semitones. */
  minSpan: number;
  maxSpan: number;
  /** Intervals allowed between neighbouring notes (STEP_KINDS). */
  steps: number[];
  /**
   * Stacks: exact interval patterns, bottom to top, in semitones (So What: 5 5 5 4). Set, a voicing's intervals must be
   * one of them, note for note, and they stand in for `steps`; each has `notes - 1` intervals. Empty: off.
   */
  stacks: number[][];
  /**
   * What a stack spans: the whole voicing, bottom to top ('all'), or the right hand's notes alone ('rh': two hands,
   * a set split). On the right hand, the left hand's notes and the gap up to the right hand stay free (Neighbours and
   * Left hand decide them), so one stack fits a chord whatever its left hand is: Mu, E | D G C, F | E A D.
   */
  stackHand: 'all' | 'rh';
  /**
   * Tones never played together, as pairs ("R-9": the root or the 9, not both; "5-13": the 13 takes the 5th's place).
   * Slot voicings (sax sections, rootless) are a must or two plus one tone from each pair's group.
   */
  apart: string[];
  /** Spacings a voicing must be one of (`dropsOf`): close, drop 2, drop 3, drop 2 & 4. Empty: any spacing. */
  drops: Drop[];
  /** Two hands: notes in the left hand (0 = any split, as long as each hand can reach its notes). */
  lhNotes: number;
  /** Two hands, a set split: the widest step from the left hand's top note to the right hand's bottom one. */
  handGap: number;
  /**
   * Two hands: the tones each hand plays, when played (empty: either hand). The left hand's always sit below the
   * right hand's: "the left hand plays the 3rd and 7th", in either order. A role is in one list at most.
   */
  lh: Role[];
  rh: Role[];
  /**
   * Which forms are played (`formOf`): A, the 3rd at the bottom (two hands: of the left hand); B, the 7th. The rules
   * build the voicings; the mode then turns each into the form it asks for (`bForm`), even where the turned voicing
   * breaks a spacing rule. 'AB' takes both, and grading takes whichever moves least within the leeway. A voicing with
   * neither guide tone at the bottom is neither form and the mode leaves it be. Two hands need a set split.
   */
  forms: Forms;
  /** No half step between the top two notes (the top note is heard as the melody). */
  noTopHalf: boolean;
  /** No minor 9th between any two notes. */
  noMinor9: boolean;
  /** One note of each tone: no ♭9 with the 9 or ♯9, no ♭5 with the 5 (a voicing's tones are distinct roles). */
  oneEach: boolean;
  dominants: DomRule;
  /** A plain dominant (nothing written) may go sus: the 4th in the 3rd's place (Herbie Hancock, Maiden Voyage). */
  sus: boolean;
  /** Semitones of movement above the smoothest that still count as smooth. */
  leeway: number;
}

const ALL_STEPS = [...STEP_KINDS];

/** A fresh spec: four notes, rootless, 3rd and 7th, colours free (much like rootless A/B, any spacing). */
export function defaultSpec(id: string, hands: 1 | 2 = 1): VoicingSpec {
  return {
    id, name: hands === 2 ? 'My two-hand voicing' : 'My voicing', hands,
    notes: hands === 2 ? 5 : 4,
    root: hands === 2 ? 'bottom' : 'any',
    tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, kinds: {}, guides: 0,
    bottom: [], top: [], preferBottom: null,
    minSpan: 0, maxSpan: hands === 2 ? 28 : 12,
    steps: ALL_STEPS.filter((s) => hands === 2 || s < 12), stacks: [], stackHand: 'all', drops: [], apart: [],
    lhNotes: hands === 2 ? 2 : 0, handGap: 7, lh: [], rh: [], forms: 'A',
    noTopHalf: true, noMinor9: true, oneEach: false,
    dominants: 'natural', sus: false, leeway: 2,
  };
}

/** Mu's chords that aren't major or minor: no root, the 7th, a guide tone on the bottom, no stacks. */
const NO_MU: KindNeeds = { R: 'never', 7: 'must', bottom: ['3', '7'], stacks: [] };

/** Ready starting points for the builder. */
export const TEMPLATES: { id: string; name: string; spec: Partial<VoicingSpec> }[] = [
  { id: 'rootless', name: 'Rootless, 4 notes', spec: { hands: 1, notes: 4, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, bottom: ['3', '7'], maxSpan: 11, steps: [1, 2, 3, 4, 5, 6] } },
  { id: 'shell', name: 'Shells, root low', spec: { hands: 1, notes: 3, root: 'bottom', tones: { 3: 'must', 5: 'never', 7: 'must', 9: 'never', 11: 'never', 13: 'never' }, maxSpan: 16 } },
  { id: 'guide-top', name: 'Guide tone on top', spec: { hands: 1, notes: 4, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, top: ['3', '7'], maxSpan: 12 } },
  { id: 'quartal', name: 'Open, 4ths', spec: { hands: 1, notes: 3, root: 'none', tones: { 3: 'may', 5: 'may', 7: 'may', 9: 'may', 11: 'may', 13: 'may' }, steps: [5, 6], maxSpan: 12, noMinor9: true } },
  { id: 'cluster', name: 'Clusters (2nds)', spec: { hands: 1, notes: 4, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'may', 11: 'may', 13: 'may' }, steps: [1, 2, 3, 4], maxSpan: 9, noTopHalf: false } },
  { id: 'spread', name: 'Two-hand spread, 5', spec: { hands: 2, notes: 5, root: 'bottom', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'must', 11: 'may', 13: 'may' }, lhNotes: 2, handGap: 7, minSpan: 14, maxSpan: 28 } },
  { id: 'guide-lh', name: 'Guide tones left, colours right', spec: { hands: 2, notes: 5, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'must', 11: 'may', 13: 'may' }, lhNotes: 2, lh: ['3', '7'], handGap: 9, maxSpan: 26 } },
  // Mu: 1 2 3 5, one note in the left hand. The 3rd there (the default), the right hand 9 5 R in 4ths (E | D G C);
  // or the root there, the right hand 9 3 5 close (C | D E G). Major and minor only: a dominant takes its 7th.
  { id: 'mu', name: 'Mu (3rd or root left, 4ths right)', spec: {
    hands: 2, notes: 4, root: 'in', tones: { 3: 'must', 5: 'must', 7: 'never', 9: 'must', 11: 'never', 13: 'never' },
    bottom: ['R', '3'], preferBottom: '3', lhNotes: 1, handGap: 14, maxSpan: 28, stackHand: 'rh', stacks: [[5, 5], [2, 3]], forms: 'built',
    kinds: {
      minor: { stacks: [[5, 5], [1, 4]] }, tonicMinor: { stacks: [[5, 5], [1, 4]] },
      // no Mu on the others: a guide tone in the left hand, the rest above it as Neighbours allows (B | D F A on G7)
      dominant: NO_MU, sus: NO_MU, half: { ...NO_MU, 11: 'may' }, dim: { ...NO_MU, 9: 'may', 5: 'may' },
    },
  } },
  { id: 'big', name: 'Two hands, 6, rootless', spec: { hands: 2, notes: 6, root: 'none', tones: { 3: 'must', 5: 'may', 7: 'must', 9: 'must', 11: 'may', 13: 'must' }, lhNotes: 3, handGap: 7, maxSpan: 26, steps: [2, 3, 4, 5, 6, 7] } },
];

/** A template's sound: both forms, unless it says otherwise (a blank voicing is A forms only). */
export function fromTemplate(id: string, templateId: string): VoicingSpec {
  const t = TEMPLATES.find((x) => x.id === templateId);
  const base: VoicingSpec = { ...defaultSpec(id, t?.spec.hands ?? 1), forms: 'AB' };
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
  for (const t of TONES) tones[t] = writtenOk(t, oneOf(raw.tones?.[t], NEEDS, d.tones[t]));
  const root = oneOf(raw.root, ['none', 'any', 'in', 'bottom', 'top'] as const, d.root);
  const guides = clampInt(raw.guides, 0, 2, d.guides);
  const roles = (x: unknown) => (Array.isArray(x) ? ROLES.filter((r) => x.includes(r)) : []);
  // a kind keeps only what differs from the spec's own settings
  const kinds: VoicingSpec['kinds'] = {};
  for (const { id: k } of KINDS) {
    const own = raw.kinds?.[k];
    if (!own || typeof own !== 'object') continue;
    const out: KindNeeds = {};
    for (const r of ROLES) {
      const n = (own as KindNeeds)[r];
      if (!NEEDS.includes(n as Need)) continue;
      const v = writtenOk(r, n as Need);
      if (v !== (r === 'R' ? rootNeed(root) : tones[r])) out[r] = v;
    }
    const g = (own as KindNeeds).guides;
    if (g !== undefined && clampInt(g, 0, 2, guides) !== guides) out.guides = clampInt(g, 0, 2, guides);
    for (const e of ['bottom', 'top'] as const) {
      const list = (own as KindNeeds)[e];
      if (!Array.isArray(list)) continue;
      const mine = roles(list);
      if (mine.join() !== roles(raw[e]).join()) out[e] = mine;
    }
    const ap = (own as KindNeeds).apart;
    if (Array.isArray(ap) && cleanApart(ap).join() !== cleanApart(raw.apart).join()) out.apart = cleanApart(ap);
    const st = (own as KindNeeds).stacks;
    if (Array.isArray(st) && JSON.stringify(cleanStacks(st)) !== JSON.stringify(cleanStacks(raw.stacks))) out.stacks = cleanStacks(st);
    if (Object.keys(out).length) kinds[k] = out;
  }
  const limit = SPAN_LIMIT[hands];
  const maxSpan = clampInt(raw.maxSpan, 1, limit, Math.min(d.maxSpan, limit));
  const lh = hands === 2 ? roles(raw.lh) : [];
  const rh = hands === 2 ? roles(raw.rh).filter((r) => !lh.includes(r)) : [];
  const steps = Array.isArray(raw.steps) ? ALL_STEPS.filter((s) => (raw.steps as unknown[]).includes(s)) : d.steps;
  return {
    id: raw.id,
    name: cleanName(typeof raw.name === 'string' ? raw.name : d.name),
    hands, notes,
    root,
    tones, kinds, guides,
    bottom: roles(raw.bottom), top: roles(raw.top),
    preferBottom: ROLES.includes(raw.preferBottom as Role) && roles(raw.bottom).includes(raw.preferBottom as Role) && roles(raw.bottom).length > 1 && root !== 'bottom' ? raw.preferBottom as Role : null,
    minSpan: clampInt(raw.minSpan, 0, maxSpan, 0), maxSpan,
    steps: steps.length ? steps : d.steps,
    stacks: cleanStacks(raw.stacks),
    // the right hand's stacks need a set split; with any split they're the whole voicing's
    stackHand: hands === 2 && clampInt(raw.lhNotes, 0, notes - 1, 0) > 0 && raw.stackHand === 'rh' ? 'rh' : 'all',
    apart: cleanApart(raw.apart),
    drops: Array.isArray(raw.drops) ? DROPS.filter((d) => (raw.drops as unknown[]).includes(d)) : [],
    lhNotes: hands === 2 ? clampInt(raw.lhNotes, 0, notes - 1, Math.min(d.lhNotes, notes - 1)) : 0,
    handGap: clampInt(raw.handGap, 1, 24, d.handGap),
    lh, rh,
    // a spec stored with the old on/off switch: on was A and B
    forms: oneOf(raw.forms, FORMS, (raw as { bForms?: unknown }).bForms === true ? 'AB' : d.forms),
    noTopHalf: typeof raw.noTopHalf === 'boolean' ? raw.noTopHalf : d.noTopHalf,
    noMinor9: typeof raw.noMinor9 === 'boolean' ? raw.noMinor9 : d.noMinor9,
    oneEach: typeof raw.oneEach === 'boolean' ? raw.oneEach : d.oneEach,
    dominants: oneOf(raw.dominants, ['natural', 'free', 'alter'] as const, d.dominants),
    sus: typeof raw.sus === 'boolean' ? raw.sus : d.sus,
    leeway: clampInt(raw.leeway, 0, 6, d.leeway),
  };
}

/** A pair of tones, in role order, as stored ("R-9"); null when it isn't two different roles. */
export function apartKey(a: Role, b: Role): string | null {
  if (a === b || !ROLES.includes(a) || !ROLES.includes(b)) return null;
  return ROLES.indexOf(a) < ROLES.indexOf(b) ? `${a}-${b}` : `${b}-${a}`;
}
const cleanApart = (x: unknown): string[] => {
  if (!Array.isArray(x)) return [];
  const keys = x.map((k) => (typeof k === 'string' ? apartKey(...(k.split('-') as [Role, Role])) : null)).filter((k): k is string => !!k);
  return ROLES.flatMap((a) => ROLES.map((b) => `${a}-${b}`)).filter((k) => keys.includes(k)); // role order, once each
};
/** The pairs never together on a kind of chord: its own, else the spec's. */
export const apartOf = (s: VoicingSpec, kind?: ChordKind): string[] => (kind && s.kinds[kind]?.apart) || s.apart;
/** A pair's two roles. */
export const apartRoles = (k: string): [Role, Role] => k.split('-') as [Role, Role];

/** The most stacks a spec keeps, and the widest interval in one (two hands: the gap between them). */
export const MAX_STACKS = 64;
export const STACK_STEP_MAX = 24;
const stackKey = (p: number[]) => p.join(' ');
/** Stacks made sound: whole intervals 1–24, 1–5 of them, each pattern once. */
function cleanStacks(x: unknown): number[][] {
  if (!Array.isArray(x)) return [];
  const seen = new Set<string>();
  const out: number[][] = [];
  for (const p of x) {
    if (!Array.isArray(p) || p.length < MIN_NOTES - 1 || p.length > MAX_NOTES - 1) continue;
    const q = p.map((n) => Math.round(Number(n)));
    if (!q.every((n) => Number.isFinite(n) && n >= 1 && n <= STACK_STEP_MAX) || seen.has(stackKey(q))) continue;
    seen.add(stackKey(q));
    out.push(q);
    if (out.length >= MAX_STACKS) break;
  }
  return out;
}

/** Whether stacks are the right hand's alone (two hands, a set split), not the whole voicing's. */
export const rhStacked = (s: VoicingSpec): boolean => s.hands === 2 && s.stackHand === 'rh' && s.lhNotes > 0;
/** The note a stack starts on, from the bottom: the bottom note, or the right hand's lowest. */
export const stackFrom = (s: VoicingSpec, n = s.notes): number => (rhStacked(s) ? Math.min(s.lhNotes, n - 1) : 0);
/** Intervals in each stack: the voicing's, or the right hand's. */
export const stackLen = (s: VoicingSpec): number => s.notes - 1 - stackFrom(s);

/** A stack's width, bottom note to top. */
export const stackSpan = (p: number[]): number => p.reduce((a, b) => a + b, 0);
/** The stacks on a kind of chord: its own (empty: none there), else the spec's. */
export const stacksOf = (s: VoicingSpec, kind?: ChordKind): number[][] => (kind && s.kinds[kind]?.stacks) || s.stacks;
/** The kinds with stacks of their own. */
const stackKinds = (s: VoicingSpec): ChordKind[] => KINDS.map((k) => k.id).filter((k) => s.kinds[k]?.stacks);
/** Every stack, the spec's and each kind's. */
export const allStacks = (s: VoicingSpec): number[][] => [...s.stacks, ...stackKinds(s).flatMap((k) => s.kinds[k]!.stacks!)];
/** The spec with a kind's stacks (or All's, no kind) replaced. */
export const withStacks = (s: VoicingSpec, stacks: number[][], kind?: ChordKind): VoicingSpec =>
  kind ? { ...s, kinds: { ...s.kinds, [kind]: { ...s.kinds[kind], stacks } } } : { ...s, stacks };

/** A stack tried before it's added: its width, why it can't be, what to know, and what else adding it moves. */
export interface StackCheck {
  span: number;
  /** What adding it would leave unplayable or inconsistent (it can't be added). */
  blocked: string | null;
  /** Adds, but with a limit worth knowing (wider than your hand span: never suggested or accepted). */
  warn: string[];
  /** Other settings adding it moves (the width, the note count). */
  note: string | null;
}

/**
 * Whether a stack (intervals bottom to top) can join a spec, before it's added: within reach of one hand or two (each
 * hand a 10th), the hands no farther apart than set, nothing Avoid forbids, a note count matching the others. `reach`:
 * the player's hand span, for one hand.
 */
export function stackCheck(spec: VoicingSpec, p: number[], reach?: number, kind?: ChordKind): StackCheck {
  const mine = stacksOf(spec, kind);
  const span = stackSpan(p);
  const n = p.length + 1;
  const sum = (from: number, to: number) => p.slice(from, to).reduce((a, b) => a + b, 0);
  const out = (blocked: string | null, warn: string[] = [], note: string | null = null): StackCheck => ({ span, blocked, warn, note });
  if (mine.some((q) => q.join() === p.join())) return out('it\'s one of your stacks already');
  const others = allStacks(spec).find((q) => q.length !== p.length);
  if (others) return out(`your other stacks have ${others.length + 1} notes; this one has ${n}`);
  const limit = SPAN_LIMIT[spec.hands];
  if (span > limit) return out(`it spans ${span} semitones; ${spec.hands === 1 ? 'one hand' : 'two hands'} reach at most ${limit}`);
  if (rhStacked(spec)) {
    // the right hand's own: it alone must be in reach; the left hand and the gap are free
    if (span > HAND_REACH) return out(`the right hand would span ${span}; a hand reaches a 10th (16)`);
  } else if (spec.hands === 2) {
    if (spec.lhNotes > 0) {
      const l = Math.min(spec.lhNotes, n - 1);
      if (sum(0, l - 1) > HAND_REACH) return out(`the left hand (its ${l} notes) would span ${sum(0, l - 1)}; a hand reaches a 10th (16)`);
      if (sum(l, p.length) > HAND_REACH) return out(`the right hand (its ${n - l} notes) would span ${sum(l, p.length)}; a hand reaches a 10th (16)`);
      if (p[l - 1] > spec.handGap) return out(`the hands would be ${p[l - 1]} apart (between notes ${l} and ${l + 1}); Left hand allows at most ${spec.handGap}`);
    } else if (![...Array(n - 1).keys()].some((i) => sum(0, i) <= HAND_REACH && sum(i + 1, p.length) <= HAND_REACH)) {
      return out('no split leaves each hand within a 10th (16)');
    }
  }
  if (spec.noTopHalf && p[p.length - 1] === 1) return out('a half step on top, which Avoid keeps out');
  if (spec.noMinor9) for (let i = 0; i < p.length; i++) for (let j = i + 1; j <= p.length; j++) if (sum(i, j) === 13) return out('a minor 9th between two of its notes, which Avoid keeps out');
  const t = settle(cleanSpec(withStacks(spec, [...mine, p], kind)), 'stacks');
  if (t.blocked) return out(t.blocked);
  const warn = spec.hands === 1 && reach !== undefined && span > reach ? [`wider than your hand span (${reach}): never suggested or accepted`] : [];
  return out(null, warn, t.note);
}

/** Whether intervals (bottom to top, semitones) so far start one of the spec's stacks (all of it, when `whole`). */
export function stackFits(spec: VoicingSpec, gaps: number[], whole: boolean, kind?: ChordKind): boolean {
  return stacksOf(spec, kind).some((p) => (whole ? p.length === gaps.length : p.length >= gaps.length) && gaps.every((g, i) => p[i] === g));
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

/**
 * A slash chord read with its bass as the root (`slashRead`: the bass, semitones above the root). The bass takes the
 * root's role, and the chord's own root the role the bass had: on Emaj7/D# the D# is the root and the E the 7th, so
 * "root on the bottom, 3rd, 7th" is D# G# E, as the built-in shells play it.
 */
type SlashRead = Chord & { slashRead?: number };
const slashRead = (c: Chord): SlashRead => ({ ...c, slashRead: bassRel(c) });

/** A tone's role in a chord (rels are semitones above the root; on a slash chord read from its bass, see `SlashRead`). */
export function roleOf(rel: number, c: Chord): Role {
  const b = (c as SlashRead).slashRead;
  if (b !== undefined) {
    if (rel === b) return 'R';
    if (rel === 0) return plainRole(b, c);
  }
  return plainRole(rel, c);
}

function plainRole(rel: number, c: Chord): Role {
  if (rel === 0) return 'R';
  if (rel === c.third) return '3';
  if (rel === c.seventh) return '7';
  if (c.fifths.includes(rel)) return '5';
  return rel <= 3 ? '9' : rel <= 6 ? '11' : '13';
}

/** What a role is called on screen: "3rd", "7th"… with the chord's own meaning (4th on sus, 6th on sixth chords). */
export const ROLE_NAMES: Record<Role, string> = { R: 'root', 3: '3rd', 5: '5th', 7: '7th', 9: '9th', 11: '11th', 13: '13th' };

/** 'written' only for colours; on the 3rd, 5th or 7th it's 'may' (they're in every symbol). */
const writtenOk = (r: Role, n: Need): Need => (n === 'written' && !WRITTEN_OK.includes(r) ? 'may' : n);
/** The root's own setting, from its place: none never, optional may, else must. */
const rootNeed = (p: RootPlace): Need => (p === 'none' ? 'never' : p === 'any' ? 'may' : 'must');

/** A role's setting for a kind of chord (none: the spec's own): 'written' as it stands, unresolved. */
export function kindNeed(spec: VoicingSpec, r: Role, kind?: ChordKind): Need {
  const own = kind && spec.kinds[kind]?.[r];
  return own ?? (r === 'R' ? rootNeed(spec.root) : spec.tones[r]);
}

/**
 * A role's setting on a chord: its kind's, else the spec's; 'written' resolves to may when the symbol writes a colour
 * of that role (the half-diminished 11 counts as written), else never. With no chord, 'written' stays.
 */
function needOf(spec: VoicingSpec, r: Role, c?: Chord): Need {
  const n = kindNeed(spec, r, c && kindOf(c));
  if (n !== 'written' || !c) return n;
  return wantedColours(c).some((x) => roleOf(x, c) === r) ? 'may' : 'never';
}

/** Whether a spec sets any kind apart. */
export const hasKinds = (s: VoicingSpec): boolean => Object.keys(s.kinds).length > 0;

/** The b9, #9 and b13 an altered-dominant rule asks for. */
const ALTERATIONS = [1, 3, 8];

/** One set of notes (rels, sorted) a chord may take, and what its colours cost (0 = textbook). */
interface NoteSet {
  rels: number[];
  odd: number;
  primary?: boolean;
  /** How far it keeps the chord's asks: written colours held, then (Alter V→I) an alteration on a resolving dominant. */
  rank: number;
  /** The chord it's read on, when not the chord itself: a plain dominant gone sus. */
  chord?: Chord;
}

/**
 * The note sets a spec allows over a chord, at `size` notes: the chord's scale (no avoid notes), less the roles set to
 * never; every must role present (a role the chord has no note for is skipped); then the most of the symbol's written
 * colours that fit, and an altered colour on a resolving plain dominant when the spec says so.
 */
function setsAt(spec: VoicingSpec, c: Chord, next: Chord | undefined, size: number): NoteSet[] {
  const { tones, odd } = chordScale(c);
  const oddOk = !(plainDominant(c) && spec.dominants === 'natural');
  const bass = (c as SlashRead).slashRead;
  const palette = [...new Set([0, c.third, c.seventh, ...c.fifths, ...tones, ...(oddOk ? odd : []), ...(bass !== undefined ? [bass] : [])])]
    .filter((r) => needOf(spec, roleOf(r, c), c) !== 'never').sort((a, b) => a - b);
  const musts = ROLES.filter((r) => needOf(spec, r, c) === 'must' && palette.some((x) => roleOf(x, c) === r));
  const guides = guidesOf(spec, c);
  const apart = apartOf(spec, kindOf(c));
  // a written colour is played (the half-diminished 11 counts as written), and Alter V→I alters a resolving dominant:
  // each set is ranked by how far it does; chordTable takes the best-ranked sets the spacing rules can stack
  const want = wantedColours(c).filter((r) => palette.includes(r));
  const alter = spec.dominants === 'alter' && plainDominant(c) && resolvesTo(c, next);
  const sets: NoteSet[] = [];
  for (const rels of combinations(palette, size)) {
    if (!musts.every((r) => rels.some((x) => roleOf(x, c) === r))) continue;
    if (spec.oneEach && new Set(rels.map((x) => roleOf(x, c))).size < rels.length) continue;
    if (apart.length) {
      const has = new Set(rels.map((x) => roleOf(x, c)));
      if (apart.some((k) => apartRoles(k).every((r) => has.has(r)))) continue;
    }
    if ((rels.some((x) => roleOf(x, c) === '3') ? 1 : 0) + (rels.some((x) => roleOf(x, c) === '7') ? 1 : 0) < guides) continue;
    const rank = 2 * want.filter((r) => rels.includes(r)).length + (alter && rels.some((r) => ALTERATIONS.includes(r)) ? 1 : 0);
    sets.push({ rels, odd: rels.filter((r) => odd.includes(r) && !tones.includes(r)).length, rank });
  }
  return sets;
}

/** How many guide tones (the 3rd and the 7th) every voicing on a chord holds at least: its kind's, else the spec's. */
export function guidesOf(spec: VoicingSpec, c: Chord): number {
  return spec.kinds[kindOf(c)]?.guides ?? spec.guides;
}

function combinations<T>(items: T[], k: number): T[][] {
  if (k <= 0) return [[]];
  if (items.length < k) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, k - 1).map((x) => [first, ...x]), ...combinations(rest, k)];
}

/** The chord tones, any of which a diminished 7th's symmetry makes the others: C E♭ G♭ A is E♭dim7 from E♭. */
const DIM_TONES: Role[] = ['R', '3', '5', '7'];
/** Whether an end note of `role` keeps an end rule (`list`): on a diminished 7th any chord tone stands for another. */
export function endOk(list: Role[], role: Role, c: Chord): boolean {
  if (list.includes(role)) return true;
  // a rule naming the root (shells, spreads: the root on the bottom) means the chord's own root
  return c.type === 'dim7' && !list.includes('R') && DIM_TONES.includes(role) && list.some((r) => DIM_TONES.includes(r));
}

/** Where the bottom and top notes may be (null: anywhere), with the root's own place taking over. */
function ends(spec: VoicingSpec, kind?: ChordKind): { bottom: Role[] | null; top: Role[] | null } {
  const own = kind && spec.kinds[kind];
  const bottom = own?.bottom ?? spec.bottom, top = own?.top ?? spec.top;
  return {
    bottom: spec.root === 'bottom' ? ['R'] : bottom.length ? bottom : null,
    top: spec.root === 'top' ? ['R'] : top.length ? top : null,
  };
}

/** The bottom or top note's list on a kind of chord, as the builder shows it (empty: any; the root's place aside). */
export const endList = (spec: VoicingSpec, which: 'bottom' | 'top', kind?: ChordKind): Role[] => (kind && spec.kinds[kind]?.[which]) || spec[which];

/**
 * Why a stacking (pitches low to high, any octave) breaks the spec's spacing rules, in a few words; null when it
 * keeps them. Which notes it holds is `setsFor`'s business.
 */
export function spacingFault(spec: VoicingSpec, c: Chord, v: number[]): string | null {
  const n = v.length;
  if (n < 2) return null;
  const role = (m: number) => roleOf(mod(m - c.root.pc, 12), c);
  const { bottom, top } = ends(spec, kindOf(c));
  const list = (rs: Role[]) => rs.map((r) => (r === 'R' ? 'the root' : 'the ' + ROLE_NAMES[r])).join(' or ');
  if (bottom && !endOk(bottom, role(v[0]), c)) return `the bottom note must be ${list(bottom)}`;
  if (top && !endOk(top, role(v[n - 1]), c)) return `the top note must be ${list(top)}`;
  const span = v[n - 1] - v[0];
  if (span > spec.maxSpan) return `it spans ${span} semitones; at most ${spec.maxSpan}`;
  if (span < spec.minSpan) return `it spans ${span} semitones; at least ${spec.minSpan}`;
  if (stacksOf(spec, kindOf(c)).length) {
    // the stack's intervals (the right hand's alone, when stacks are its); below it, Neighbours decides
    const from = stackFrom(spec, n);
    const gaps = v.slice(from + 1).map((m, i) => m - v[from + i]);
    if (!stackFits(spec, gaps, true, kindOf(c))) return `${from ? 'the right hand\'s' : 'its'} intervals (${gaps.map(intervalShort).join(' ')}) aren't one of your stacks`;
    for (let i = 1; i <= from; i++) {
      const s = v[i] - v[i - 1];
      if (!spec.steps.includes(stepKind(s))) return `${INTERVAL_NAMES[stepKind(s)]} between neighbouring notes isn't allowed`;
    }
  } else {
    for (let i = 1; i < n; i++) {
      const s = v[i] - v[i - 1];
      if (!spec.steps.includes(stepKind(s))) return `${INTERVAL_NAMES[stepKind(s)]} between neighbouring notes isn't allowed`;
    }
  }
  if (spec.drops.length) {
    const has = dropsOf(v);
    if (!spec.drops.some((d) => has.includes(d))) return `it isn't ${spec.drops.map((d) => (d === 'close' ? 'close position' : `a ${DROP_NAMES[d]} voicing`)).join(' or ')}`;
  }
  if (spec.noTopHalf && v[n - 1] - v[n - 2] === 1) return 'no half step on top';
  if (spec.noMinor9) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (v[j] - v[i] === 13) return 'no minor 9ths';
  if (spec.hands === 2) {
    const fits = (l: number) => v[l - 1] - v[0] <= HAND_REACH && v[n - 1] - v[l] <= HAND_REACH;
    const roles = v.map(role);
    if (spec.lhNotes > 0) {
      const l = Math.min(spec.lhNotes, n - 1);
      if (!fits(l)) return `a hand spans more than a 10th (left hand: the bottom ${l})`;
      if (v[l] - v[l - 1] > spec.handGap) return `the hands are more than ${spec.handGap} semitones apart`;
      const wrong = handFault(spec, roles, l);
      if (wrong) return wrong;
    } else {
      const splits = [...Array(n - 1).keys()].map((i) => i + 1).filter(fits);
      if (!splits.length) return 'no split leaves each hand within a 10th';
      if (!splits.some((l) => !handFault(spec, roles, l))) return handFault(spec, roles, splits[0]);
    }
  }
  return null;
}

const roleWord = (r: Role) => (r === 'R' ? 'root' : ROLE_NAMES[r]);

/** Why the bottom `l` notes (the left hand's) and the rest (the right hand's) break the spec's hand for each tone. */
function handFault(spec: VoicingSpec, roles: Role[], l: number): string | null {
  const lhAt = roles.findIndex((r, i) => i >= l && spec.lh.includes(r));
  const rhAt = roles.findIndex((r, i) => i < l && spec.rh.includes(r));
  if (lhAt < 0 && rhAt < 0) return null;
  if (spec.lhNotes > 0) {
    return lhAt >= 0 ? `the ${roleWord(roles[lhAt])} is the left hand's, but it's above the bottom ${l}`
      : `the ${roleWord(roles[rhAt])} is the right hand's, but it's in the bottom ${l}`;
  }
  // any split: the left hand's tones sit below the right hand's
  const hiL = Math.max(...roles.map((r, i) => (spec.lh.includes(r) ? i : -1)));
  const loR = roles.findIndex((r) => spec.rh.includes(r));
  if (hiL >= 0 && loR >= 0 && hiL > loR) return `the ${roleWord(roles[hiL])} (left hand) sits above the ${roleWord(roles[loR])} (right hand)`;
  return 'no split gives each hand its own tones within a 10th';
}

/**
 * How many tones a hand plays in every voicing: its own Must tones, and the root when it's on that hand's end
 * (the bottom note is the left hand's, the top note the right hand's).
 */
export function handMusts(s: VoicingSpec, k: 'lh' | 'rh'): number {
  const own = s[k].filter((r) => kindNeed(s, r) === 'must').length;
  const end = k === 'lh' ? s.root === 'bottom' : s.root === 'top';
  return own + (end && !s[k].includes('R') ? 1 : 0);
}

/**
 * Which form a voicing is: A when its 3rd sits below its 7th (rootless 3·5·7·9, the shell R·3·7), B when the 7th sits
 * below the 3rd (7·9·3·5, R·7·3); null without both guide tones.
 */
export function formOf(c: Chord, v: number[], rootPc = c.root.pc): 'A' | 'B' | null {
  const roles = v.map((m) => roleOf(mod(m - rootPc, 12), c));
  const i3 = roles.indexOf('3'), i7 = roles.indexOf('7');
  return i3 < 0 || i7 < 0 ? null : i3 < i7 ? 'A' : 'B';
}

/**
 * A voicing (pitches or positions, low to high) turned into its other form, within the hand holding its lower guide
 * tone: up, the notes from that guide tone up to the other one rise an octave (3·5·7·9 → 7·9·3·5, R·3·7 → R·7·3);
 * down, the notes from the other guide tone to the top of the hand drop an octave (7·9·3·5 → 3·5·7·9 an octave
 * under, R·7·3 → R·3·7). Null when the guide tones are in different hands, the turn would cross the other hand, or the
 * result isn't the other form.
 */
export function turnForm(spec: VoicingSpec, c: Chord, v: number[], rootPc = c.root.pc, down = false): number[] | null {
  const f = formOf(c, v, rootPc);
  if (!f) return null;
  const n = v.length;
  const roles = v.map((m) => roleOf(mod(m - rootPc, 12), c));
  const g = roles.findIndex((r) => r === '3' || r === '7');
  const k = roles.indexOf(roles[g] === '3' ? '7' : '3');
  const l = leftCount(spec, c, v, rootPc);
  const [lo, hi] = g < l ? [0, l] : [l, n];
  if (k >= hi) return null;
  const hand = v.slice(lo, hi).map((m, j) => {
    const i = j + lo;
    return down ? (i >= k ? m - 12 : m) : (i >= g && i < k ? m + 12 : m);
  }).sort((a, b) => a - b);
  if (lo > 0 && hand[0] <= v[lo - 1]) return null;
  if (hi < n && hand[hand.length - 1] >= v[hi]) return null;
  const out = [...v.slice(0, lo), ...hand, ...v.slice(hi)];
  return formOf(c, out, rootPc) === (f === 'A' ? 'B' : 'A') ? out : null;
}

/** A voicing's other form (A ↔ B): A turns up into B; B turns down into A (up, when down won't go or loses the bottom note's rule). */
export function otherForm(spec: VoicingSpec, c: Chord, v: number[], rootPc = c.root.pc): { notes: number[]; form: 'A' | 'B' } | null {
  const f = formOf(c, v, rootPc);
  if (!f) return null;
  // B turns down, unless that loses the bottom note the rules ask for (a root on the bottom), where it turns up
  const { bottom } = ends(spec, kindOf(c));
  const keeps = (o: number[] | null) => !!o && (!bottom || endOk(bottom, roleOf(mod(o[0] - rootPc, 12), c), c));
  const down = f === 'B' ? turnForm(spec, c, v, rootPc, true) : null;
  const notes = f === 'A' ? turnForm(spec, c, v, rootPc) : keeps(down) ? down : turnForm(spec, c, v, rootPc) ?? down;
  return notes ? { notes, form: f === 'A' ? 'B' : 'A' } : null;
}

/** Why a voicing's form isn't the one the spec asks for (null: it is, or it has no form). */
export function formFault(spec: VoicingSpec, c: Chord, v: number[]): string | null {
  if (spec.forms === 'AB' || spec.forms === 'built') return null;
  const f = formOf(c, v);
  if (spec.forms === 'A' && f === 'B') return 'that\'s a B form (the 7th under the 3rd): A forms only';
  if (spec.forms === 'B' && f === 'A') return 'that\'s an A form (the 3rd under the 7th): B forms only';
  return null;
}

/**
 * How many of a voicing's notes (low to high) are the left hand's: all for one hand; two hands, the set split, or
 * the lowest split that keeps each hand in reach with its own tones.
 */
export function leftCount(spec: VoicingSpec, c: Chord, v: number[], rootPc = c.root.pc): number {
  const n = v.length;
  if (spec.hands === 1) return n;
  if (spec.lhNotes > 0) return Math.min(spec.lhNotes, n - 1);
  const roles = v.map((m) => roleOf(mod(m - rootPc, 12), c));
  const fits = (l: number) => v[l - 1] - v[0] <= HAND_REACH && v[n - 1] - v[l] <= HAND_REACH;
  const splits = [...Array(Math.max(0, n - 1)).keys()].map((i) => i + 1);
  return splits.find((l) => fits(l) && !handFault(spec, roles, l)) ?? splits.find(fits) ?? Math.ceil(n / 2);
}

/** Interval names by semitones (STEP_KINDS; 12 = wider than an octave). */
export const INTERVAL_NAMES: Record<number, string> = {
  1: 'a half step', 2: 'a whole step', 3: 'a minor 3rd', 4: 'a major 3rd', 5: 'a 4th', 6: 'a tritone', 7: 'a 5th',
  8: 'a minor 6th', 9: 'a major 6th', 10: 'a minor 7th', 11: 'a major 7th', 12: 'more than an octave',
};
export const INTERVAL_SHORT: Record<number, string> = { 1: 'm2', 2: 'M2', 3: 'm3', 4: 'M3', 5: 'P4', 6: 'TT', 7: 'P5', 8: 'm6', 9: 'M6', 10: 'm7', 11: 'M7', 12: '>8ve' };
const COMPOUND: Record<number, string> = { 12: '8ve', 13: 'm9', 14: 'M9', 15: 'm10', 16: 'M10', 17: 'P11', 18: '#11', 19: 'P12', 20: 'm13', 21: 'M13', 22: 'm14', 23: 'M14', 24: '2 8ve' };
/** An exact interval's short name, compound ones too (14: M9). */
export const intervalShort = (n: number): string => (n < 12 ? INTERVAL_SHORT[n] : COMPOUND[n] ?? `${n}`);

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
  const { bottom } = ends(spec, kindOf(c));
  const kind = kindOf(c), stacked = stacksOf(spec, kind).length > 0;
  const walk = (pos: number[], rels: number[], gaps: number[]) => {
    if (++nodes > budget) return;
    if (pos.length === k) {
      if (!spacingFault(spec, c, pos.map((p) => p + c.root.pc))) out.push(preferredShape(spec, c, { name: shapeName(rels, c), rels, primary, gaps, ...(primary ? {} : { odd: 1 + set.odd }) }));
      return;
    }
    const last = pos[pos.length - 1];
    for (const r of set.rels) {
      if (rels.includes(r)) continue;
      const base = 1 + mod(r - rels[rels.length - 1] - 1, 12);
      for (let oct = 0; ; oct++) {
        const step = base + 12 * oct;
        const at = last + step;
        if (at - pos[0] > spec.maxSpan || at - pos[0] >= dropReach(spec)) break;
        // this interval is the stack's from note `from` up (the right hand's, or every one); below it, Neighbours
        const from = stackFrom(spec, k);
        if (stacked && pos.length - 1 >= from ? !stackFits(spec, [...pos.slice(1).map((p, i) => p - pos[i]), step].slice(from), false, kind) : !spec.steps.includes(stepKind(step))) continue;
        if (spec.noMinor9 && pos.some((p) => at - p === 13)) continue;
        if (!handOrderOk(spec, c, rels, r)) continue;
        walk([...pos, at], [...rels, r], [...gaps, oct]);
      }
    }
  };
  for (const r of set.rels) if ((!bottom || endOk(bottom, roleOf(r, c), c)) && handOrderOk(spec, c, [], r)) walk([r], [r], []);
  return out;
}

/**
 * A shape with another bottom note than the preferred one (where the preferred one may be the bottom on this chord)
 * is no first choice: it costs `PREFER_COST` semitones more, so it's suggested only where it moves clearly less.
 */
const PREFER_COST = 2;
function preferredShape(spec: VoicingSpec, c: Chord, sh: Shape): Shape {
  const want = spec.preferBottom;
  const { bottom } = ends(spec, kindOf(c));
  if (!want || !bottom?.includes(want) || roleOf(sh.rels[0], c) === want) return sh;
  return { ...sh, primary: false, odd: (sh.primary ? 0 : sh.odd ?? 1) + PREFER_COST };
}

/** Whether tone `r` may go above `rels` (low to high) by the hands' tones: a left-hand tone never over a right-hand one. */
function handOrderOk(spec: VoicingSpec, c: Chord, rels: number[], r: number): boolean {
  if (spec.hands !== 2 || (!spec.lh.length && !spec.rh.length)) return true;
  const role = roleOf(r, c);
  if (spec.lh.includes(role) && rels.some((x) => spec.rh.includes(roleOf(x, c)))) return false;
  if (spec.lhNotes > 0) {
    const i = rels.length; // r's place, from the bottom
    if (i < spec.lhNotes ? spec.rh.includes(role) : spec.lh.includes(role)) return false;
  }
  return true;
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
  const bySize = new Map<number, NoteSet[]>();
  // a plain dominant may go sus: its sus sets (the 4th, no 3rd) join, read on the sus chord, never a first choice
  const sus: Chord | null = spec.sus && plainDominant(c) && c.third === 4 ? { ...c, third: 5 } : null;
  for (let size = spec.notes; size >= MIN_NOTES; size--) {
    const own = setsAt(spec, c, next, size);
    const seen = new Set(own.map((x) => x.rels.join()));
    const susSets = sus ? setsAt(spec, sus, next, size).filter((x) => x.rels.includes(5) && !x.rels.includes(4) && !seen.has(x.rels.join())).map((x) => ({ ...x, odd: x.odd + 3, chord: sus })) : [];
    bySize.set(size, [...own, ...susSets]);
  }
  // the best-ranked sets first (written colours, then an alteration), at the most notes that stack; a colour the
  // spacing rules can't stack at any size gives way, before close position does
  const ranks = [...new Set([...bySize.values()].flat().map((x) => x.rank))].sort((a, b) => b - a);
  for (const rank of ranks) for (const [size, every] of bySize) {
    const sets = every.filter((x) => x.rank === rank);
    if (!sets.length) continue;
    const primaryAny = sets.some((s) => s.odd === 0);
    const least = Math.min(...sets.map((s) => s.odd));
    const shapes: Shape[] = [];
    const all = new Map<string, NoteSet>();
    const budget = Math.max(NODE_FLOOR, Math.floor(NODE_BUDGET / Math.max(1, sets.length)));
    for (const s of sets) {
      // when every set has odd colours, the cheapest are the textbook ones here
      const primary = (primaryAny ? s.odd === 0 : s.odd === least) && !s.chord;
      all.set(s.rels.join(), { ...s, primary });
      shapes.push(...stackings(spec, s.chord ?? c, s, primary && !s.chord, budget));
    }
    if (!shapes.length) continue;
    // one form: turn everything, then pick the vocabulary; both: pick, then add each one's other form
    const vocab = spec.forms === 'built' ? varied(shapes, VOCAB[spec.hands]) : spec.forms === 'AB' ? inForms(spec, c, varied(shapes, VOCAB[spec.hands])) : varied(inForms(spec, c, shapes), VOCAB[spec.hands]);
    return { size, sets: all, shapes: vocab, fallback: false };
  }
  // five notes or more: the root under a rootless voicing; fewer, close position
  const close = spec.notes >= 5 ? fallbackShapes(c, 5) : closeShapes(c, Math.max(3, Math.min(spec.notes, 4)));
  // a written colour is played here too, where close position can hold it
  const want = wantedColours(c);
  const held = (sh: Shape) => want.filter((r) => sh.rels.includes(r)).length;
  const most = Math.max(0, ...close.map(held));
  const shapes = close.filter((sh) => held(sh) === most).map((sh) => ({ ...sh, name: 'close (fallback)' }));
  return { size: shapes[0]?.rels.length ?? spec.notes, sets: new Map(), shapes, fallback: true };
}

/** A shape's notes as positions (semitones above the root's pitch class, the first in 0..11). */
function positions(sh: Shape): number[] {
  const pos = [sh.rels[0]];
  sh.rels.slice(1).forEach((r, i) => pos.push(pos[i] + 1 + mod(r - sh.rels[i] - 1, 12) + 12 * (sh.gaps?.[i] ?? 0)));
  return pos;
}

const shapeKey = (sh: Shape) => sh.rels.join() + '|' + (sh.gaps ?? []).join();

/**
 * The vocabulary in the forms the spec asks for: A only or B only turns each shape of the other form into this one;
 * A and B keeps each and adds its other form after it. Turned shapes are named "(A)" or "(B)".
 */
function inForms(spec: VoicingSpec, c: Chord, vocab: Shape[]): Shape[] {
  const seen = new Set<string>();
  const out: Shape[] = [];
  const add = (sh: Shape) => { if (!seen.has(shapeKey(sh))) { seen.add(shapeKey(sh)); out.push(sh); } };
  const turned = (sh: Shape): Shape | null => {
    const pos = positions(sh);
    const o = otherForm(spec, c, pos, 0);
    if (!o) return null;
    const rels = o.notes.map((p) => mod(p, 12));
    return { ...sh, name: `${shapeName(rels, c)} (${o.form})`, rels, gaps: gapsOf(o.notes) };
  };
  for (const sh of vocab) {
    const f = formOf(c, positions(sh), 0);
    if (spec.forms === 'AB' || !f || f === spec.forms) add(sh);
    if (f && f !== spec.forms) { const t = turned(sh); if (t) add(t); }
  }
  return out;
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
    const key = c.sym + ((c as SlashRead).slashRead !== undefined ? '|slash' : '') + (spec.dominants === 'alter' && plainDominant(c) && resolvesTo(c, next) ? '|alt' : '');
    let t = cache.get(key);
    if (!t) { t = chordTable(spec, c, next); cache.set(key, t); }
    return t;
  };
  /**
   * How a chord's voicings are read. A slash chord whose bass is one of its own tones (G/B, Gadd9/B, C/E, Am7/G) is an
   * inversion: read from its own root, the bass the bottom note (`bottom`), wherever the rules let that tone be the
   * bottom (Mu: Gadd9/B is B | A D G, the 3rd under 9 5 R). It's the one suggested; the readings below still count
   * when played (`later`: matched, never suggested), so a voicing the rules took before is still right. Otherwise a slash chord where the root is played is read
   * from its bass (`SlashRead`); where the root is optional, a voicing without its bass is read as the chord itself, so
   * long as it leaves the root out too (rootless Emaj7/D#: G# B D# F#, the D# its 7th). Rootless specs ignore the slash.
   */
  type Read = { chord: Chord; keep: (rels: number[]) => boolean; bottom?: number; later?: boolean };
  const reads = (c: Chord): Read[] => {
    const need = needOf(spec, 'R', c);
    if (!c.bass || need === 'never') return [{ chord: c, keep: () => true }];
    const b = bassRel(c), view = slashRead(c);
    const rest: Read[] = need === 'must' ? [{ chord: view, keep: (rels) => rels.includes(b) }]
      : [{ chord: view, keep: (rels) => rels.includes(b) }, { chord: c, keep: (rels) => !rels.includes(0) }];
    if (['3', '5', '7'].includes(plainRole(b, c))) {
      const t = table(c);
      if (!t.fallback && t.shapes.some((sh) => sh.rels[0] === b)) return [{ chord: c, keep: (rels) => rels.includes(b), bottom: b }, ...rest.map((r) => ({ ...r, later: true }))];
    }
    return rest;
  };
  /** The note sets and shapes every reading of a chord allows (close position when none has any). */
  const kept = (c: Chord, next?: Chord): { sets: NoteSet[]; shapes: Shape[]; fallback: ChordTable | null } => {
    const rs = reads(c);
    const sets: NoteSet[] = [], shapes: Shape[] = [];
    for (const r of rs) {
      const t = table(r.chord, next);
      if (t.fallback) continue;
      if (r.later) continue; // matched, never suggested
      sets.push(...[...t.sets.values()].filter((x) => r.keep(x.rels)));
      shapes.push(...t.shapes.filter((sh) => r.keep(sh.rels) && (r.bottom === undefined || sh.rels[0] === r.bottom)));
    }
    return shapes.length ? { sets, shapes, fallback: null } : { sets: [], shapes: [], fallback: table(rs[0].chord, next) };
  };
  const required = (c: Chord, next?: Chord) => {
    const k = kept(c, next);
    if (k.fallback) {
      const t = k.fallback;
      return [...new Set(t.shapes.flatMap((sh) => sh.rels))].filter((r) => t.shapes.every((sh) => sh.rels.includes(r))).sort((a, b) => a - b);
    }
    return k.sets.length ? k.sets[0].rels.filter((r) => k.sets.every((s) => s.rels.includes(r))) : [];
  };
  /** The readings a voicing may be heard in (those whose notes it has); none: a slash chord's root without its bass. */
  const readsOf = (sorted: number[], c: Chord): Chord[] => {
    const rels = sorted.map((m) => mod(m - c.root.pc, 12));
    return reads(c).filter((r) => r.keep(rels) && (r.bottom === undefined || rels[0] === r.bottom)).map((r) => r.chord);
  };
  const noBass = (c: Chord) => `on ${c.sym} the root is the bass, ${c.bass?.name}: play it in the root's place`;
  const reach = spec.hands === 2 ? 'wide' : 'left';
  /**
   * Whether a voicing breaking the spacing rules is exactly the other form (`otherForm`) of one that keeps them: the
   * voicings it could have been turned from are it with some notes an octave back (at most 2 × 2^6 to try).
   */
  const turned = (sorted: number[], c: Chord): boolean => {
    if (!turnsForms(spec) || !formOf(c, sorted)) return false;
    const n = sorted.length, target = sorted.join();
    for (const shift of [12, -12]) {
      for (let mask = 1; mask < 1 << n; mask++) {
        const from = sorted.map((m, i) => ((mask >> i) & 1 ? m - shift : m)).sort((a, b) => a - b);
        if (new Set(from).size < n) continue;
        if (otherForm(spec, c, from)?.notes.join() === target && !spacingFault(spec, c, from)) return true;
      }
    }
    return false;
  };
  /** Why a voicing breaks the rules: its form, or its spacing (unless it's another voicing turned into this form). */
  const fault = (sorted: number[], c: Chord): string | null => {
    const f = formFault(spec, c, sorted);
    if (f) return f;
    const sp = spacingFault(spec, c, sorted);
    return sp && turned(sorted, c) ? null : sp;
  };
  /** A voicing keeping the rules in one reading of its chord: the shape it is, or null. */
  const matchIn = (sorted: number[], c: Chord, next?: Chord): Shape | null => {
    const t = table(c, next);
    const rels = sorted.map((m) => mod(m - c.root.pc, 12));
    const gaps = gapsOf(sorted);
    // close position (the fallback) takes any spacing; the player's own shapes are exact
    const same = (sh: Shape) => sh.rels.every((r, i) => r === rels[i]) && (!sh.gaps || sh.gaps.every((g, i) => g === gaps[i]));
    const known = t.shapes.find((sh) => sh.rels.length === rels.length && same(sh));
    if (known || t.fallback) return known ?? null;
    const set = t.sets.get([...rels].sort((a, b) => a - b).join());
    if (!set) return null;
    if (fault(sorted, c)) return null;
    const b = spacingFault(spec, c, sorted) ? ` (${formOf(c, sorted)})` : '';
    return preferredShape(spec, c, { name: shapeName(rels, c) + b, rels, gaps, primary: !!set.primary, ...(set.primary ? {} : { odd: 1 + set.odd }) });
  };
  return {
    id,
    name: spec.name,
    level: 'mine',
    description: describeSpec(spec),
    reach,
    size: spec.notes,
    required,
    colors: (c, next) => {
      const k = kept(c, next);
      const req = new Set(required(c, next));
      const all = k.fallback ? k.fallback.shapes.flatMap((sh) => sh.rels) : k.sets.flatMap((s) => s.rels);
      return [...new Set(all)].filter((r) => !req.has(r)).sort((a, b) => a - b);
    },
    shapes: (c, next) => { const k = kept(c, next); return k.fallback ? k.fallback.shapes : k.shapes; },
    match: (sorted, c0, next) => {
      for (const c of readsOf(sorted, c0)) { const m = matchIn(sorted, c, next); if (m) return m; }
      return null;
    },
    formOf: (sorted, c) => formOf(readsOf(sorted, c)[0] ?? c, sorted),
    whyNot: (sorted, c) => {
      const rs = readsOf(sorted, c);
      if (!rs.length) return noBass(c);
      const why = rs.map((r) => fault(sorted, r));
      return why.includes(null) ? null : why[0];
    },
    alterResolving: spec.dominants === 'alter',
    // a B form spans at most the A's width or an octave less a step
    // a turned voicing may be an octave wider, at most the hand's limit
    maxSpan: turnsForms(spec) ? Math.min(SPAN_LIMIT[spec.hands], spec.maxSpan + 12) : spec.maxSpan,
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
  if (spec.guides) parts.push(GUIDE_WORDS[spec.guides]);
  const written = TONES.filter((t) => spec.tones[t] === 'written').map((t) => ROLE_NAMES[t]);
  if (written.length) parts.push(`the ${and(written)} only when written`);
  for (const k of KINDS) {
    const own = spec.kinds[k.id];
    if (!own) continue;
    const said = ROLES.filter((r) => own[r]).map((r) => `${r === 'R' ? 'root' : ROLE_NAMES[r]} ${own[r] === 'written' ? 'if written' : own[r]}`);
    if (own.guides !== undefined) said.push(GUIDE_WORDS[own.guides]);
    if (own.stacks) said.push(own.stacks.length ? `stacked ${own.stacks.map((p) => p.map(intervalShort).join(' ')).join(', ')}` : 'no stacks');
    if (own.apart) said.push(own.apart.length ? `never ${own.apart.map((k) => apartRoles(k).map((r) => (r === 'R' ? 'root' : ROLE_NAMES[r])).join(' with ')).join(', ')}` : 'any tones together');
    for (const e of ['bottom', 'top'] as const) {
      if (own[e]) said.push(`${e} note ${own[e]!.length ? own[e]!.map((r) => (r === 'R' ? 'root' : ROLE_NAMES[r])).join(' or ') : 'any'}`);
    }
    parts.push(`on ${k.name} chords: ${said.join(', ')}`);
  }
  const { bottom, top } = ends(spec);
  if (bottom && spec.root !== 'bottom') parts.push(`bottom note: ${bottom.map((r) => ROLE_NAMES[r]).join(' or ')}${spec.preferBottom ? `, the ${ROLE_NAMES[spec.preferBottom]} first` : ''}`);
  if (top && spec.root !== 'top') parts.push(`top note: ${top.map((r) => ROLE_NAMES[r]).join(' or ')}`);
  parts.push(spec.minSpan ? `${spec.minSpan}–${spec.maxSpan} semitones wide` : `at most ${spec.maxSpan} semitones wide`);
  if (!spec.stacks.length && spec.steps.length < STEP_KINDS.length) parts.push(`neighbours ${spec.steps.map((s) => INTERVAL_SHORT[s]).join(' ')}`);
  if (spec.hands === 2 && spec.lhNotes) parts.push(`${spec.lhNotes} in the left hand, the hands within ${spec.handGap}`);
  if (spec.hands === 2 && spec.lh.length) parts.push(`left hand: the ${and(spec.lh.map(roleWord))}`);
  if (spec.hands === 2 && spec.rh.length) parts.push(`right hand: the ${and(spec.rh.map(roleWord))}`);
  if (spec.apart.length) parts.push(`never ${spec.apart.map((k) => apartRoles(k).map((r) => (r === 'R' ? 'root' : ROLE_NAMES[r])).join(' with ')).join(', ')}`);
  if (spec.drops.length) parts.push(`spaced ${spec.drops.map((d) => DROP_NAMES[d]).join(' or ')}`);
  if (spec.stacks.length) parts.push(`${rhStacked(spec) ? 'the right hand ' : ''}stacked ${spec.stacks.slice(0, 4).map((p) => p.map(intervalShort).join(' ')).join(', ')}${spec.stacks.length > 4 ? ` and ${spec.stacks.length - 4} more` : ''}`);
  parts.push({ A: 'A forms only (the 3rd under the 7th)', B: 'B forms only (the 7th under the 3rd)', AB: 'A and B forms', built: 'each voicing as built' }[spec.forms]);
  const dom = { natural: 'plain dominants unaltered', free: 'dominants coloured freely', alter: 'resolving dominants altered' }[spec.dominants] + (spec.sus ? ', or sus' : '');
  return parts.join('; ') + `; ${dom}.`;
}

const GUIDE_WORDS = ['no guide tone needed', 'at least one guide tone', 'both guide tones'];
const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

// ---------------------------------------------------------------- keeping the rules consistent

/** Tones every voicing must hold (the root counts when it must be played); on a kind of chord, with its own settings. */
export const mustCount = (s: VoicingSpec, kind?: ChordKind): number => ROLES.filter((r) => kindNeed(s, r, kind) === 'must').length;
/** Tones a voicing may use at all: each role not set to never (the root if played). The most notes the rules can fill. */
export const allowedTones = (s: VoicingSpec, kind?: ChordKind): number => ROLES.filter((r) => kindNeed(s, r, kind) !== 'never').length;
/** The most Musts any kind of chord asks for. */
const mostMusts = (s: VoicingSpec): number => Math.max(mustCount(s), ...KINDS.filter((k) => s.kinds[k.id]).map((k) => mustCount(s, k.id)));

/** How narrow and how wide any stacking of the spec's notes can be, from the neighbour intervals it allows. */
export function widthBounds(s: VoicingSpec, kind?: ChordKind): { lo: number; hi: number } {
  const gaps = s.notes - 1;
  const sums = stacksOf(s, kind).filter((p) => p.length === stackLen(s)).map((p) => p.reduce((a, b) => a + b, 0));
  // the right hand's stacks: the left hand and the gap under them as Neighbours allows
  if (sums.length && rhStacked(s)) return { lo: Math.min(...sums) + Math.min(...s.steps) * s.lhNotes, hi: SPAN_LIMIT[s.hands] };
  if (sums.length) return { lo: Math.min(...sums), hi: Math.min(SPAN_LIMIT[s.hands], Math.max(...sums)) };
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
  const odd = allStacks(s).find((p) => p.length !== stackLen(s));
  if (odd) return `a stack (${odd.map(intervalShort).join(' ')}) has ${odd.length + 1} notes, but ${rhStacked(s) ? `the right hand has ${stackLen(s) + 1}` : `the voicing has ${s.notes}`}`;
  // each kind with stacks of its own, or none where All has some, fits the width as well
  for (const k of stackKinds(s)) {
    const kw = widthBounds(s, k), name = KINDS.find((x) => x.id === k)!.name;
    const own = stacksOf(s, k).length > 0;
    if (s.maxSpan < kw.lo) return own ? `on ${name} chords every stack spans ${kw.lo} semitones or more` : `on ${name} chords (no stacks) ${s.notes} notes span ${kw.lo} semitones or more`;
    if (s.minSpan > kw.hi) return own ? `on ${name} chords no stack spans more than ${kw.hi} semitones` : `on ${name} chords (no stacks) ${s.notes} notes span ${kw.hi} semitones at most`;
  }
  if (s.stacks.length && s.maxSpan < w.lo) return `every stack spans ${w.lo} semitones or more`;
  if (s.stacks.length && s.minSpan > w.hi) return `no stack spans more than ${w.hi} semitones`;
  if (s.maxSpan < w.lo) return `${s.notes} notes at least ${INTERVAL_NAMES[Math.min(...s.steps)]} apart span ${w.lo} semitones or more`;
  if (s.minSpan > w.hi) return `${s.notes} notes at most ${INTERVAL_NAMES[Math.max(...s.steps)]} apart span ${w.hi} semitones at most`;
  const few = s.drops.find((d) => DROP_MIN[d] > s.notes);
  if (few) return `${DROP_NAMES[few]} takes at least ${DROP_MIN[few]} notes, but there are only ${s.notes}`;
  if (dropsOnly(s) && SPAN_LIMIT[s.hands] < 13) return 'a drop is wider than an octave';
  if (dropsOnly(s) && s.maxSpan < 13) return `a drop is wider than an octave, but the width is at most ${s.maxSpan}`;
  if (s.drops.length === 1 && s.drops[0] === 'close' && s.minSpan > 11) return `close position fits inside an octave, but the width is at least ${s.minSpan}`;
  if (guideRoom(s) < s.guides) return `${s.guides === 2 ? 'both guide tones' : 'a guide tone'} must be played, but the 3rd or 7th is Never`;
  return kindConflict(s) ?? handConflict(s);
}

/** How many of the 3rd and 7th a kind of chord may play at all. */
const guideRoom = (s: VoicingSpec, kind?: ChordKind) => (['3', '7'] as Role[]).filter((r) => kindNeed(s, r, kind) !== 'never').length;

/**
 * Why a kind's own settings can't hold (null: they can). A kind that leaves fewer tones than notes is fine (its
 * chords take fewer notes, as sixth chords do); too many Musts, or too few tones to voice at all, isn't.
 */
function kindConflict(s: VoicingSpec): string | null {
  for (const k of KINDS) {
    if (!s.kinds[k.id]) continue;
    const m = mustCount(s, k.id), a = allowedTones(s, k.id);
    if (guideRoom(s, k.id) < (s.kinds[k.id]?.guides ?? s.guides)) return `on ${k.name} chords the guide tones are Never, so a voicing can't hold ${s.kinds[k.id]?.guides ?? s.guides} of them`;
    if (a < MIN_NOTES) return `on ${k.name} chords, a voicing needs at least ${MIN_NOTES} tones it may play`;
    if (m > s.notes) return `on ${k.name} chords ${m} tones are Must, but there are only ${s.notes} notes`;
  }
  return null;
}

/** Why the hands' tones can't hold (null: they can). */
function handConflict(s: VoicingSpec): string | null {
  if (s.hands !== 2) return null;
  if (s.root === 'bottom' && s.rh.includes('R')) return 'the root is on the bottom, so it\'s the left hand\'s';
  if (s.root === 'top' && s.lh.includes('R')) return 'the root is on top, so it\'s the right hand\'s';
  const { bottom, top } = ends(s);
  if (bottom && bottom.every((r) => s.rh.includes(r))) return 'the bottom note is the left hand\'s, but every tone it may be is the right hand\'s';
  if (top && top.every((r) => s.lh.includes(r))) return 'the top note is the right hand\'s, but every tone it may be is the left hand\'s';
  const ml = handMusts(s, 'lh'), mr = handMusts(s, 'rh');
  if (s.lhNotes > 0 && ml > s.lhNotes) return `the left hand must play ${ml} tones, but has only ${s.lhNotes} notes`;
  if (s.lhNotes > 0 && mr > s.notes - s.lhNotes) return `the right hand must play ${mr} tones, but has only ${s.notes - s.lhNotes} notes`;
  if (ml + mr > s.notes) return `the hands must play ${ml + mr} tones, but there are only ${s.notes} notes`;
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
  for (const { id, name } of KINDS) for (const k of ['bottom', 'top'] as const) {
    const list = x.kinds[id]?.[k];
    const gone = list?.filter((r) => kindNeed(x, r, id) === 'never') ?? [];
    if (!list || !gone.length) continue;
    x = cleanSpec({ ...x, kinds: { ...x.kinds, [id]: { ...x.kinds[id], [k]: list.filter((r) => !gone.includes(r)) } } });
    notes.push(`${k === 'bottom' ? 'Bottom' : 'Top'} note on ${name} chords: not the ${gone.map((r) => ROLE_NAMES[r]).join(' or ')} (Never there)`);
  }
  for (const k of ['bottom', 'top'] as const) {
    const gone = x[k].filter((r) => kindNeed(x, r) === 'never');
    if (gone.length) {
      x = { ...x, [k]: x[k].filter((r) => !gone.includes(r)) };
      notes.push(`${k === 'bottom' ? 'Bottom' : 'Top'} note: not the ${gone.map((r) => ROLE_NAMES[r]).join(' or ')} (Never now)${x[k].length ? '' : ', so any'}`);
    }
  }
  // stacks fix the note count: a new one sets it; a new count drops the stacks that no longer fit
  // (the right hand's stacks fix its count: the left hand's notes come on top, and a new left hand moves the total)
  const stackChange = changed === 'stacks' || changed === 'stackHand' || (changed === 'lhNotes' && rhStacked(x));
  const every = allStacks(x);
  if (stackChange && every.length && every.every((p) => p.length === every[0].length) && every[0].length !== stackLen(x)
    && every[0].length + 1 + stackFrom(x, MAX_NOTES) <= MAX_NOTES) {
    x = cleanSpec({ ...x, notes: every[0].length + 1 + stackFrom(x, MAX_NOTES) });
    notes.push(`Notes: ${x.notes}, as the stacks have${rhStacked(x) ? ' (right hand) and the left hand' : ''}`);
  } else if (every.some((p) => p.length !== stackLen(x))) {
    const fit = (l: number[][]) => l.filter((p) => p.length === stackLen(x));
    const kept = fit(x.stacks);
    notes.push(fit(every).length ? `Stacks: only the ${x.notes}-note ones kept` : 'Stacks: off (they had another number of notes)');
    x = { ...x, stacks: kept };
    for (const k of stackKinds(x)) x = withStacks(x, fit(x.kinds[k]!.stacks!), k);
  }
  // a spacing needs its notes: a new drop raises the count; a new count drops the spacings it can't make
  if (changed === 'drops') {
    const need = Math.max(0, ...x.drops.map((d) => DROP_MIN[d]));
    if (need > x.notes && need <= allowedTones(x)) { x = cleanSpec({ ...x, notes: need }); notes.push(`Notes: ${need}, as ${x.drops.filter((d) => DROP_MIN[d] === need).map((d) => DROP_NAMES[d]).join(' and ')} takes`); }
    if (dropsOnly(x) && x.maxSpan < 13 && SPAN_LIMIT[x.hands] >= 13) { x = { ...x, maxSpan: Math.min(SPAN_LIMIT[x.hands], 17) }; notes.push(`Width: at most ${x.maxSpan}, as a drop is wider than an octave`); }
    if (x.drops.length && x.forms !== 'built') { x = { ...x, forms: 'built' }; notes.push('Forms: as built (turning a voicing would undo its spacing)'); }
    if (x.drops.length === 1 && x.drops[0] === 'close' && x.minSpan > 11) { x = { ...x, minSpan: 0 }; notes.push('Width: no floor, as close position fits inside an octave'); }
  } else if (x.drops.some((d) => DROP_MIN[d] > x.notes)) {
    const kept = x.drops.filter((d) => DROP_MIN[d] <= x.notes);
    notes.push(kept.length ? `Spacing: only ${kept.map((d) => DROP_NAMES[d]).join(' or ')} (too few notes for the rest)` : 'Spacing: any (too few notes for a drop)');
    x = { ...x, drops: kept };
  }
  if (changed !== 'notes' && !stackChange) {
    const m = mostMusts(x), a = allowedTones(x);
    if (m > x.notes && m <= MAX_NOTES && m <= a) { x = { ...x, notes: m }; notes.push(`Notes: ${m}, to hold every Must`); }
    else if (x.notes > a && a >= Math.max(m, MIN_NOTES)) { x = { ...x, notes: a }; notes.push(`Notes: ${a}, the tones left to play`); }
    x = cleanSpec(x); // the left hand's share follows the note count
  }
  if (x.hands === 2) x = settleHands(x, changed, notes);
  // a stack added holds within the width: the width grows (or its floor drops) to take it, never silently unplayed
  if (stackChange && allStacks(x).length) {
    const sums = allStacks(x).map(stackSpan);
    const hi = Math.max(...sums), lo = Math.min(...sums);
    if (hi > x.maxSpan && hi <= SPAN_LIMIT[x.hands]) { x = { ...x, maxSpan: hi }; notes.push(`Width: at most ${hi}, to hold every stack`); }
    if (lo < x.minSpan) { x = { ...x, minSpan: lo }; notes.push(`Width: at least ${lo}, to hold every stack`); }
  }
  if (changed !== 'minSpan' && changed !== 'maxSpan' && changed !== 'width') {
    const w = widthBounds(x);
    if (x.maxSpan < w.lo && w.lo <= SPAN_LIMIT[x.hands]) { x = { ...x, maxSpan: w.lo }; notes.push(`Width: at most ${w.lo}, the least these notes and intervals take`); }
    if (x.minSpan > w.hi) { x = { ...x, minSpan: w.hi }; notes.push(`Width: at least ${w.hi}, the most these notes and intervals reach`); }
  }
  return { spec: x, note: notes.length ? notes.join(' · ') : null, blocked: specConflict(x) };
}

/** The hands' tones made to fit: whatever wasn't just changed gives way (a hand's tones, the bottom/top lists, the split). */
function settleHands(x: VoicingSpec, changed: string, notes: string[]): VoicingSpec {
  const handChanged = changed === 'lh' || changed === 'rh';
  const drop = (k: 'lh' | 'rh' | 'bottom' | 'top', gone: Role[], why: string) => {
    if (!gone.length) return;
    x = { ...x, [k]: x[k].filter((r) => !gone.includes(r)) };
    const label = { lh: 'Left hand', rh: 'Right hand', bottom: 'Bottom note', top: 'Top note' }[k];
    notes.push(`${label}: not the ${gone.map(roleWord).join(' or ')} (${why})${x[k].length || k === 'lh' || k === 'rh' ? '' : ', so any'}`);
  };
  if (!handChanged) {
    if (x.root === 'bottom') drop('rh', x.rh.filter((r) => r === 'R'), 'the root is on the bottom');
    if (x.root === 'top') drop('lh', x.lh.filter((r) => r === 'R'), 'the root is on top');
    if (changed === 'bottom') drop('rh', x.rh.filter((r) => x.bottom.includes(r)), 'it may be the bottom note');
    if (changed === 'top') drop('lh', x.lh.filter((r) => x.top.includes(r)), 'it may be the top note');
  } else {
    drop('bottom', x.bottom.filter((r) => x.rh.includes(r)), 'the right hand\'s now');
    drop('top', x.top.filter((r) => x.lh.includes(r)), 'the left hand\'s now');
  }
  // a set split makes room for the tones each hand must play
  if (changed !== 'lhNotes' && x.lhNotes > 0) {
    const ml = handMusts(x, 'lh'), mr = handMusts(x, 'rh');
    const want = ml > x.lhNotes ? ml : mr > x.notes - x.lhNotes ? x.notes - mr : x.lhNotes;
    if (want !== x.lhNotes && want >= Math.max(1, ml) && x.notes - want >= Math.max(1, mr)) {
      x = { ...x, lhNotes: want };
      notes.push(`Left hand: ${want} note${want === 1 ? '' : 's'}, to hold its tones`);
    }
  }
  return x;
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
    allStacks(spec).length > 0 && { label: 'Stacks: off', patch: { stacks: [], kinds: Object.fromEntries(Object.entries(spec.kinds).map(([k, v]) => [k, { ...v, stacks: undefined }])) } },
    !allStacks(spec).length && spec.steps.length < STEP_KINDS.length && { label: 'Neighbours: all intervals', patch: { steps: [...STEP_KINDS].filter((k) => spec.hands === 2 || k < 12) } },
    spec.maxSpan < limit && { label: `Width: at most ${limit}`, patch: { maxSpan: limit } },
    spec.minSpan > 0 && { label: 'Width: no minimum', patch: { minSpan: 0 } },
    spec.root !== 'bottom' && spec.bottom.length > 0 && { label: 'Bottom note: any', patch: { bottom: [] } },
    spec.root !== 'top' && spec.top.length > 0 && { label: 'Top note: any', patch: { top: [] } },
    (spec.root === 'bottom' || spec.root === 'top') && { label: 'Root: inside', patch: { root: 'in' } },
    (spec.noTopHalf || spec.noMinor9) && { label: 'Avoid: nothing', patch: { noTopHalf: false, noMinor9: false } },
    spec.hands === 2 && spec.lhNotes > 0 && { label: 'Left hand: any split', patch: { lhNotes: 0 } },
    spec.hands === 2 && (spec.lh.length > 0 || spec.rh.length > 0) && { label: 'Hands: any tone in either', patch: { lh: [], rh: [] } },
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
