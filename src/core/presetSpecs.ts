// Every built-in voicing drill written as the voicing builder's rules (a VoicingSpec), so the player can open a preset in
// the builder and edit a copy. Where the builder has no rule yet for part of a style, the copy comes close, and
// `missing` names what it can't yet say (shown in the builder). As the builder gains rules, the copies get exact,
// and then the presets themselves will run from these specs.
import { cleanSpec, defaultSpec, type Tone, type Need, type VoicingSpec } from './customVoicings';
import { VOICING_DRILLS } from './voicings';

/** The rules the builder doesn't have yet, by what a preset leans on. */
export type MissingRule = 'quality' | 'stack' | 'triad' | 'register' | 'handTones' | 'walk';

export const MISSING_WORDS: Record<MissingRule, string> = {
  quality: 'a choice between tone sets on one chord type',
  stack: 'a stack in one hand',
  triad: 'a triad in the right hand',
  register: 'where in the range it sits',
  handTones: 'a hand playing one of a few tone pairs',
  walk: 'a shape that moves one step every bar',
};

export interface PresetSpec {
  spec: Partial<VoicingSpec>;
  /** What the copy can't say yet (empty: the rules are the style's own). */
  missing: MissingRule[];
  /** Where an otherwise exact copy knowingly grades differently, in words (presetSpecs.test lists the chords). */
  differs?: string;
}

const STACK_DIFFERS = 'on a minor-major 7th, where no stack holds both guide tones, close position doesn\'t count as well';
/**
 * Kenny Barron: two stacks of 5ths a half step apart, R 5 9 | ♭3 ♭7 11 (Dm11: D A E | F C G); on major chords the lydian
 * one, a whole step apart, R 5 9 | 3 7 ♯11 (Cmaj7: C G D | E B F♯). The other kinds stack freely: dominants the root,
 * 5th and 7th under the 3rd and colours, ø R ♭5 ♭7 under ♭3 11 ♭13; sixth and diminished chords take five.
 */
const BARRON = [7, 7, 1, 7, 7];
const SIX_KINDS: VoicingSpec['kinds'] = {
  major: { 13: 'may', stacks: [[7, 7, 2, 7, 7]] },
  dominant: { 5: 'may', 11: 'may', 13: 'may', stacks: [] },
  sus: { 5: 'may', 11: 'may', 13: 'may', stacks: [] },
  tonicMinor: { 7: 'may', 13: 'may', stacks: [] },
  half: { 9: 'never', 13: 'may', stacks: [] },
  dim: { 9: 'may', 11: 'may', stacks: [] },
};
const DROP2_DIFFERS = 'a dominant plays its written ♯11 or ♭13, as every voicing does; a 7♭9 or 7alt may put its ♭13 in the 5th\'s place';
const ROOTLESS_DIFFERS = 'a minor-major 7th takes the 13 only when written, and a 7alt may take the ♭5 as well as the ♭13';

const t = (s: string): Record<Tone, Need> => {
  // six letters for 3 5 7 9 11 13: m(ust) y (ma-y) w(ritten) n(ever)
  const need = (ch: string): Need => (ch === 'm' ? 'must' : ch === 'y' ? 'may' : ch === 'w' ? 'written' : 'never');
  const [a, b, c, d, e, f] = [...s].map(need);
  return { 3: a, 5: b, 7: c, 9: d, 11: e, 13: f };
};

/**
 * Rootless A/B: 3 · 5 or 13 · 7 · 9, the 11 only where written; minor's 13 only where written; half-diminished takes
 * the 11 for the 9 beside the 5 (♭3 11 ♭5 ♭7); diminished is its four chord tones, the root among them.
 */
const ROOTLESS_KINDS: VoicingSpec['kinds'] = {
  minor: { 13: 'written' },
  tonicMinor: { 13: 'written' },
  half: { 5: 'must', 9: 'never', 11: 'must', 13: 'never' },
  dim: { R: 'must', 5: 'must', 9: 'never' },
};

/** Stacked styles (4ths, So What, Corea): at least one guide tone; a dominant both (its tritone); minor none (modal 4ths). */
const STACK_KINDS: VoicingSpec['kinds'] = { dominant: { guides: 2 }, minor: { guides: 0 } };

/** Chick Corea: three steps of 2nds, 3rds and 4ths, at least one 2nd and one 4th (or tritone), one 3rd at most, inside an octave. */
const COREA_STACKS: number[][] = (() => {
  const out: number[][] = [];
  for (const a of [2, 3, 5, 6]) for (const b of [2, 3, 5, 6]) for (const c of [2, 3, 5, 6]) {
    const p = [a, b, c];
    if (a + b + c <= 11 && p.includes(2) && (p.includes(5) || p.includes(6)) && p.filter((x) => x === 3).length <= 1) out.push(p);
  }
  return out;
})();

/** Basie's stabs: the 3rd and 7th and one rootless colour, close; half-diminished takes its 11 (or ♭5); diminished the root or ♭5. */
const BASIE_KINDS: VoicingSpec['kinds'] = {
  minor: { 13: 'written' },
  tonicMinor: { 13: 'written' },
  half: { 9: 'never', 13: 'never', 11: 'may' },
  dim: { R: 'may', 9: 'never', 11: 'never', 13: 'never' },
};

/**
 * Drop 2, a sax section's four: the root or the 9, the 3rd, the 5th or what takes its place (a written 11 or 13; on a
 * dominant or sus, the 13 with the 9), the 7th. Half-diminished: the 11 for the root; diminished: its four tones.
 */
const DROP2_KINDS: VoicingSpec['kinds'] = {
  dominant: { 13: 'may' },
  sus: { 13: 'may' },
  half: { 9: 'never', 13: 'never', 5: 'must', apart: ['R-11'] },
  dim: { R: 'must' },
};

const LH_STEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

/** Each built-in drill as rules, by drill id. Fundamentals keep plain dominants natural; beyond, free. */
export const PRESET_SPECS: Record<string, PresetSpec> = {
  'lh-guide-pairs': {
    spec: { hands: 1, notes: 2, root: 'none', tones: t('mnmnnn'), maxSpan: 12, noTopHalf: false, leeway: 0, dominants: 'natural' },
    missing: [],
  },
  'lh-shells-2': {
    spec: { hands: 1, notes: 2, root: 'bottom', tones: t('ynynnn'), steps: [...LH_STEPS, 12], maxSpan: 16, noTopHalf: false, dominants: 'natural' },
    missing: ['register'],
  },
  'lh-shells-3': {
    spec: { hands: 1, notes: 3, root: 'bottom', tones: t('mnmnnn'), maxSpan: 16, noTopHalf: false, dominants: 'natural' },
    missing: ['register'],
  },
  'lh-rootless-4': {
    spec: { hands: 1, notes: 4, root: 'none', tones: t('mymmwy'), kinds: ROOTLESS_KINDS, bottom: ['3', '7'], maxSpan: 11, dominants: 'natural', oneEach: true },
    missing: [],
    differs: ROOTLESS_DIFFERS,
  },
  'lh-rootless-alt': {
    spec: { hands: 1, notes: 4, root: 'none', tones: t('mymmwy'), kinds: ROOTLESS_KINDS, bottom: ['3', '7'], maxSpan: 11, dominants: 'alter', oneEach: true },
    missing: [],
    differs: ROOTLESS_DIFFERS,
  },
  'lh-quartal': {
    spec: { hands: 1, notes: 3, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 1, stacks: [[5, 5], [6, 5], [5, 6], [5, 4]], maxSpan: 11, noTopHalf: false, forms: 'built', dominants: 'free' },
    missing: ['register'],
    differs: STACK_DIFFERS,
  },
  'lh-fourths-scale': {
    spec: { hands: 1, notes: 3, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 0, stacks: [[5, 5], [6, 5], [5, 6]], maxSpan: 12, noTopHalf: false, forms: 'built', dominants: 'free' },
    missing: ['walk'],
  },
  'lh-bite': {
    spec: { hands: 1, notes: 3, root: 'any', tones: t('yyyyyy'), guides: 0, stacks: [[1, 4], [1, 3]], maxSpan: 11, noTopHalf: false, forms: 'built', dominants: 'free' },
    missing: ['quality'],
  },
  'wide-so-what': {
    spec: { hands: 2, notes: 5, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 1, stacks: [[5, 5, 5, 4], [6, 5, 5, 5], [6, 5, 5, 4]], maxSpan: 22, lhNotes: 2, handGap: 6, noTopHalf: false, forms: 'built', dominants: 'free', leeway: 3 },
    missing: [],
  },
  'wide-so-what-scale': {
    spec: { hands: 2, notes: 5, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 1, stacks: [[5, 5, 5, 4], [5, 5, 5, 3], [6, 5, 5, 3], [5, 5, 6, 3], [5, 6, 5, 3], [6, 5, 5, 5]], maxSpan: 22, lhNotes: 2, handGap: 6, noTopHalf: false, forms: 'built', dominants: 'free', leeway: 3 },
    missing: ['walk'],
  },
  'wide-so-what-inv': {
    spec: { hands: 2, notes: 5, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 1, stacks: [[5, 5, 5, 4], [4, 5, 5, 5], [5, 4, 5, 5], [5, 5, 4, 5], [5, 5, 5, 5], [6, 5, 5, 5]], maxSpan: 22, lhNotes: 2, handGap: 6, noTopHalf: false, forms: 'built', dominants: 'free', leeway: 3 },
    missing: ['walk'],
  },
  'wide-fourths-scale': {
    spec: { hands: 2, notes: 5, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 0, stacks: [[5, 5, 5, 5], [6, 5, 5, 5], [5, 6, 5, 5], [5, 5, 6, 5], [5, 5, 5, 6]], maxSpan: 24, lhNotes: 2, handGap: 6, noTopHalf: false, forms: 'built', dominants: 'free' },
    missing: ['walk'],
  },
  'wide-herbie': {
    spec: { hands: 2, notes: 4, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 1, stacks: [[5, 5, 4], [6, 5, 5], [6, 5, 4], [4, 5, 5]], maxSpan: 17, lhNotes: 0, noTopHalf: false, forms: 'built', dominants: 'free', sus: true },
    missing: ['register'],
    differs: STACK_DIFFERS,
  },
  'lh-corea': {
    spec: { hands: 1, notes: 4, root: 'any', tones: t('yyyyyy'), kinds: STACK_KINDS, guides: 1, stacks: COREA_STACKS, maxSpan: 11, noTopHalf: false, forms: 'built', dominants: 'free' },
    missing: ['register'],
  },
  'lh-neo-soul': {
    spec: { hands: 1, notes: 4, root: 'none', tones: t('mnmmyy'), steps: LH_STEPS, maxSpan: 11, noTopHalf: false, dominants: 'free' },
    missing: ['quality', 'register'],
  },
  'wide-drop2': {
    spec: { hands: 2, notes: 4, root: 'any', tones: t('mymyww'), kinds: DROP2_KINDS, apart: ['R-9', 'R-11', 'R-13', '5-11', '5-13', '11-13'], drops: ['drop2'], maxSpan: 17, lhNotes: 0, oneEach: true, noTopHalf: false, noMinor9: false, forms: 'built', dominants: 'natural' },
    missing: ['register'],
    differs: DROP2_DIFFERS,
  },
  'wide-drop2-inv': {
    spec: { hands: 2, notes: 4, root: 'any', tones: t('mmmnnn'), drops: ['drop2'], maxSpan: 19, lhNotes: 1, oneEach: true, noTopHalf: false, noMinor9: false, forms: 'built', dominants: 'natural' },
    missing: ['walk'],
  },
  'wide-drop2-dim': {
    spec: { hands: 2, notes: 4, root: 'any', tones: t('mmmnnn'), drops: ['drop2'], maxSpan: 19, lhNotes: 1, oneEach: true, noTopHalf: false, noMinor9: false, forms: 'built', dominants: 'natural' },
    missing: ['walk'],
  },
  'wide-drop2-scale': {
    spec: { hands: 2, notes: 4, root: 'any', tones: t('mmmnnn'), drops: ['drop2'], maxSpan: 19, lhNotes: 1, oneEach: true, noTopHalf: false, noMinor9: false, forms: 'built', dominants: 'natural' },
    missing: ['walk'],
  },
  'wide-basie': {
    spec: { hands: 2, notes: 3, root: 'none', tones: t('mymywy'), kinds: BASIE_KINDS, steps: LH_STEPS, maxSpan: 11, lhNotes: 0, noTopHalf: false, oneEach: true, forms: 'built', dominants: 'natural' },
    missing: ['register'],
    differs: ROOTLESS_DIFFERS,
  },
  'wide-bossa': {
    spec: { hands: 2, notes: 4, root: 'none', tones: t('mymmwy'), kinds: ROOTLESS_KINDS, drops: ['drop2', 'drop3'], maxSpan: 20, lhNotes: 0, oneEach: true, noTopHalf: false, noMinor9: false, forms: 'built', dominants: 'free' },
    missing: [],
    differs: ROOTLESS_DIFFERS,
  },
  'wide-shells': {
    spec: { hands: 2, notes: 3, root: 'bottom', tones: t('mnmnnn'), maxSpan: 28, lhNotes: 1, handGap: 24, noTopHalf: false, forms: 'built', dominants: 'natural' },
    missing: ['register'],
  },
  'wide-spread': {
    spec: { hands: 2, notes: 5, root: 'bottom', tones: t('mymmyy'), maxSpan: 28, lhNotes: 2, handGap: 7, dominants: 'natural', leeway: 3 },
    missing: ['handTones', 'register'],
  },
  'wide-shell-4ths': {
    spec: { hands: 2, notes: 5, root: 'any', tones: t('mymyyy'), maxSpan: 30, lhNotes: 2, lh: ['3', '7'], handGap: 7, dominants: 'natural', leeway: 3 },
    missing: ['stack', 'quality', 'register'],
  },
  'wide-six': {
    spec: {
      hands: 2, notes: 6, root: 'bottom', tones: t('mmmmmn'), kinds: SIX_KINDS, stacks: [BARRON], maxSpan: 32, lhNotes: 3, handGap: 9,
      noTopHalf: false, noMinor9: false, forms: 'built', dominants: 'free', leeway: 4,
    },
    missing: ['quality', 'register'],
  },
  'wide-upper': {
    spec: { hands: 2, notes: 5, root: 'none', tones: t('mymyyy'), maxSpan: 24, lhNotes: 2, lh: ['3', '7'], handGap: 9, dominants: 'free', leeway: 3 },
    missing: ['triad', 'quality'],
  },
  'wide-upper-thirds': {
    spec: { hands: 2, notes: 5, root: 'any', tones: t('yyyyyy'), kinds: { dominant: { stacks: [[6, 3, 5, 3]] } }, guides: 0, stacks: [[5, 5, 5, 4]], maxSpan: 24, lhNotes: 2, handGap: 6, noTopHalf: false, forms: 'built', dominants: 'free' },
    missing: ['walk', 'triad'],
  },
  'wide-neo-soul': {
    spec: { hands: 2, notes: 6, root: 'bottom', tones: t('mymmyy'), kinds: { half: { 9: 'never', 11: 'must', top: ['3', '5', '7', '11'] } }, maxSpan: 30, lhNotes: 2, lh: ['7'], handGap: 7, dominants: 'free', leeway: 4 },
    missing: ['quality', 'register'],
  },
};

/** Whether a built-in drill has rules to copy (every one should: the test checks). */
export const hasPresetSpec = (drillId: string): boolean => drillId in PRESET_SPECS;

/**
 * A built-in drill's rules as a new voicing of the player's own, under `id`, named after it ("Rootless A/B (copy)"),
 * with both forms: the presets take A and B.
 */
export function presetSpec(drillId: string, id: string): { spec: VoicingSpec; missing: MissingRule[]; differs?: string } | null {
  const p = PRESET_SPECS[drillId];
  if (!p) return null;
  const hands = p.spec.hands ?? 1;
  const base = defaultSpec(id, hands);
  const name = (VOICING_DRILLS[drillId]?.name ?? drillId).split(' · ')[0];
  return { spec: cleanSpec({ ...base, forms: 'AB', ...p.spec, id, name: `${name} (copy)` }), missing: p.missing, differs: p.differs };
}

/** The builder's line about a copy: where it came from, and what it can't say yet. */
export function presetNote(drillId: string, missing: readonly MissingRule[], differs?: string): string {
  const name = (VOICING_DRILLS[drillId]?.name ?? drillId).split(' · ')[0];
  if (!missing.length) return `A copy of ${name}: the same rules${differs ? `, except that ${differs}` : ''}. Yours to change.`;
  return `A copy of ${name}, close but not the same: the builder can't yet set ${missing.map((m) => MISSING_WORDS[m]).join(', ')}.`;
}
