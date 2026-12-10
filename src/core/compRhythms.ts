// Comping rhythms for Auto-play: where in each bar a voicing is struck. Pure.
//
// A rhythm belongs to the bars, not to the chords: a two-bar pattern (Bossa) runs across whatever chords fall in
// it. Auto-play gives each strike the chord it sits in, or the next one when it lands just before a change (an
// anticipation), and strikes any chord the pattern misses on its first beat.
import type { Feel } from './backing';
import { STEP_HELD, STEPS, type CustomRhythm, type Step } from './customRhythms';

/** One strike: `at` beats into the bar, held `dur` beats at most (Infinity: until the next strike). */
export interface Hit {
  at: number;
  dur: number;
  vel: number;
}

export type RhythmId = 'held' | 'charleston' | 'reverse' | 'push' | 'twoFour' | 'quarters' | 'bossa' | 'mixed';

export const COMP_RHYTHMS: { id: RhythmId; name: string; description: string }[] = [
  { id: 'charleston', name: 'Charleston', description: 'Beat 1, then the "and" of 2, held over the bar: the basic swing comping figure.' },
  { id: 'reverse', name: 'Reverse Charleston', description: 'The "and" of 1, then beat 3: lands just after the downbeat, leaving the 1 to the bass.' },
  { id: 'push', name: 'Anticipated (push)', description: 'Each bar\'s chord pushed onto the "and" of 4 of the bar before, then a short stab on 3.' },
  { id: 'twoFour', name: '2 and 4', description: 'Short stabs on beats 2 and 4, with the hi-hat.' },
  { id: 'quarters', name: 'Quarter notes', description: 'Four short chords to the bar, accents on 2 and 4 (Freddie Green\'s guitar, on piano).' },
  {
    id: 'bossa', name: 'Bossa (two bars)',
    description: 'A two-bar pattern in straight eighths, with the drums\' clave: 1, "and" of 2, 4 | 2, "and" of 3. It runs across the chords: a chord held for two bars gets all of it.',
  },
  { id: 'held', name: 'Held (one per chord)', description: 'One long chord on each change: the clearest way to hear the voice leading.' },
  { id: 'mixed', name: 'Mixed', description: 'Varies from bar to bar between Charleston, reverse Charleston, the push and 2 and 4, like a comper would.' },
];

/** What Auto-play comps in: a built-in rhythm or one of the player's own. */
export type Rhythm = RhythmId | CustomRhythm;

export const DEFAULT_RHYTHM: RhythmId = 'charleston';
export const isRhythm = (id: string): id is RhythmId => COMP_RHYTHMS.some((r) => r.id === id);
export const rhythmName = (id: string): string => COMP_RHYTHMS.find((r) => r.id === id)?.name ?? id;

/** The swung "and": two-thirds through the beat; Brazilian is straight. */
const andOf = (feel: Feel) => (feel === 'brazilian' ? 0.5 : 2 / 3);

/**
 * Bossa over two bars, in straight eighths (the 3-2 clave): 1, &2, 4 | 2, &3. As sixteenths in one bar it reads
 * 1 (e &) a (2 e) & (a 3 e) & (a 4) e (& a); spread over two bars each sixteenth is an eighth.
 */
const BOSSA: Hit[][] = [
  [{ at: 0, dur: 1.25, vel: 0.9 }, { at: 1.5, dur: 1.25, vel: 0.75 }, { at: 3, dur: 1.25, vel: 0.8 }],
  [{ at: 1, dur: 1.25, vel: 0.8 }, { at: 2.5, dur: 1.25, vel: 0.8 }],
];

/** The rhythms Mixed picks from, one per bar. */
const MIX: RhythmId[] = ['charleston', 'reverse', 'push', 'charleston', 'twoFour', 'reverse'];

/** A fixed shuffle of bar numbers, so Mixed is the same every time through. */
function mixPick(bar: number): RhythmId {
  // 32-bit integer mixing (Math.imul): a plain multiply runs past 2^53's exact range and picked only two of the six
  let h = Math.imul(bar + 1, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return MIX[(h >>> 0) % MIX.length];
}

/**
 * The strikes in a bar `beats` long: bar `bar` of the chart (two-bar patterns use its parity, as the drums'
 * clave does). Held has none: every chord is struck on its first beat.
 */
export function barHits(id: Rhythm, bar: number, beats: number, feel: Feel = 'swing'): Hit[] {
  const a = andOf(feel);
  if (typeof id === 'object') return customHits(id, bar, a).filter((h) => h.at < beats);
  const r = id === 'mixed' ? mixPick(bar) : id;
  let hits: Hit[];
  switch (r) {
    case 'charleston': hits = [{ at: 0, dur: 0.6, vel: 0.95 }, { at: 1 + a, dur: Infinity, vel: 0.8 }]; break;
    case 'reverse': hits = [{ at: a, dur: 1, vel: 0.9 }, { at: 2, dur: Infinity, vel: 0.8 }]; break;
    case 'push': hits = [{ at: 2, dur: 0.5, vel: 0.75 }, { at: 3 + a, dur: 1.6, vel: 0.95 }]; break;
    case 'twoFour': hits = [{ at: 1, dur: 0.5, vel: 0.85 }, { at: 3, dur: 0.5, vel: 0.85 }]; break;
    case 'quarters': hits = [0, 1, 2, 3].map((k) => ({ at: k, dur: 0.55, vel: k % 2 ? 0.8 : 0.65 })); break;
    case 'bossa': hits = BOSSA[bar % 2]; break;
    default: hits = [];
  }
  return hits.filter((h) => h.at < beats); // a shorter bar (3/4): what fits
}

/** A grid step's strike: on the beat, or on its (swung) "and"; a stab is short, a held chord lasts to the next strike. */
function customHits(r: CustomRhythm, bar: number, and: number): Hit[] {
  const steps = r.bars[bar % r.bars.length] ?? [];
  const out: Hit[] = [];
  steps.forEach((s, k) => {
    if (!s) return;
    const held = s === STEP_HELD;
    out.push({ at: Math.floor(k / 2) + (k % 2 ? and : 0), dur: held ? Infinity : 0.5, vel: held ? 0.9 : 0.8 });
  });
  return out;
}

/**
 * A built-in rhythm as a grid, to start a new rhythm of the player's own from (Held: one chord on 1).
 * `bars` overrides how many bars to take (its picture shows Mixed over two).
 */
export function rhythmAsGrid(id: RhythmId, bars = id === 'bossa' ? 2 : 1): Step[][] {
  return Array.from({ length: bars }, (_, b) => b).map((b) => {
    const steps = Array<Step>(STEPS).fill(0);
    const hits = barHits(id, b, 4);
    if (!hits.length) steps[0] = STEP_HELD;
    for (const h of hits) {
      const k = Math.round(h.at * 2);
      if (k >= 0 && k < STEPS) steps[k] = h.dur >= 1 ? STEP_HELD : 1;
    }
    return steps;
  });
}
