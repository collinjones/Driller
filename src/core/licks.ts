// Jazz vocabulary for invented solos: the devices a line is built from, as moves relative to the chord.
// Approach cells lead into a target note (enclosures, chromatic approaches); flow figures fill the time between
// targets (scale, bebop scale, arpeggio, 1-2-3-5 groups, the dominant's ♭9 arpeggio, blues and pentatonic scales, 4ths).
// Rhythm devices (triplets, grace notes, space) and octave displacement reshape the line once it's made (core/solo). Nothing here is in a key:
// every figure is worked out from the chord, its scale and the target, so it fits any chart.
import type { Chord } from './chords';
import { mod } from './notes';
import { scaleOffset, scaleStep, type Dir } from './runs';

/** A device the player can turn on or off. The scale is the glue between them and is always on. */
export type Device =
  | 'enclosure' | 'chromatic' | 'bebop' | 'arpeggio' | 'pivot' | 'digital' | 'dominant' | 'blues' | 'pentatonic' | 'fourths' | 'displace'
  | 'triplets' | 'grace' | 'space' | 'syncopation';

/** Notes: which pitches a line takes. Rhythm: how it's placed in time. */
export interface DeviceInfo { id: Device; name: string; kind: 'notes' | 'rhythm'; tip: string }

export const DEVICES: DeviceInfo[] = [
  { id: 'enclosure', name: 'Enclosures', kind: 'notes', tip: 'Surround a target note from above and below, then land on it: the scale tone above and the half step below (F D♯ → E), a half step either side (F E♭ → E), or three notes (F D D♯ → E).' },
  { id: 'chromatic', name: 'Chromatic', kind: 'notes', tip: 'Slide into a target by half step, from below or above, or by two half steps in a row (D D♯ → E).' },
  { id: 'bebop', name: 'Bebop scales', kind: 'notes', tip: 'The chord\'s scale with one passing tone added, so chord tones fall on the beats: the major 7th on a dominant, the ♯5 on a major chord, the major 3rd on a minor 7th.' },
  { id: 'arpeggio', name: 'Arpeggios', kind: 'notes', tip: 'Up or down the chord\'s tones and its 9th: 1 3 5 7 9, 3 5 7 9.' },
  { id: 'pivot', name: 'Pivots', kind: 'notes', tip: 'A pivot arpeggio, as Barry Harris taught it: up the chord, but the second note drops an octave and the line carries on up from there (C, the E below, G B over Cmaj7). The same notes as the arpeggio, a zigzag like a horn line. Coming down, the second note jumps up an octave.' },
  { id: 'digital', name: '1-2-3-5', kind: 'notes', tip: 'Four-note cells built on chord tones: 1 2 3 5 going up, 5 3 2 1 coming down.' },
  { id: 'dominant', name: 'Dominant ♭9', kind: 'notes', tip: 'On a dominant: 3 5 ♭7 ♭9, a diminished 7th chord from the 3rd. The ♭9 falls a half step onto the next chord.' },
  { id: 'blues', name: 'Blues', kind: 'notes', tip: 'The blues scale over the chord: the ♭3 rubbing against the 3 on major and dominant chords (1 2 ♭3 3 5 6), the ♭5 on minor ones (1 ♭3 4 ♭5 5 ♭7).' },
  { id: 'pentatonic', name: 'Pentatonic', kind: 'notes', tip: 'Five-note scales, open and modern: major pentatonic on major and dominant chords (1 2 3 5 6), minor pentatonic on minor ones (1 ♭3 4 5 ♭7).' },
  { id: 'fourths', name: '4ths', kind: 'notes', tip: 'Stacked 4ths from the chord\'s scale, three at a time, then back the other way a step on: D G C, B F C over Dm7. Open and modern, as McCoy Tyner and Woody Shaw played them; perfect 4ths where the scale has them.' },
  { id: 'displace', name: 'Octave leaps', kind: 'notes', tip: 'Octave displacement: a note or two of a stepwise line moved up or down an octave, so the line leaps a 7th or 9th and carries on by step. Only chord tones and the 9th leap, never a target or an approach, so the line still lands where it was going.' },
  { id: 'triplets', name: 'Triplets', kind: 'rhythm', tip: 'A beat of eighth-note triplets in the line: a turn around a note, or a passing note filling the gap, as Bird and Bud did.' },
  { id: 'grace', name: 'Grace notes', kind: 'rhythm', tip: 'A quick half step crushed into a note just before it: the blues ♭3 into the 3. Play it or leave it: it isn\'t graded as a note of its own.' },
  { id: 'space', name: 'Space', kind: 'rhythm', tip: 'Not every note an eighth: quarter notes, a phrase ending early on the "and" (anticipating the next chord), a breath in the middle of a line.' },
  { id: 'syncopation', name: 'Syncopation', kind: 'rhythm', tip: 'A bar of rhythm instead of running eighths: long notes on the "and", a dotted quarter, the beat skipped. Often the same rhythm again in the next bar, as a motif.' },
];

export const ALL_DEVICES: Device[] = DEVICES.map((d) => d.id);
export const isDevice = (x: unknown): x is Device => typeof x === 'string' && (ALL_DEVICES as string[]).includes(x);

/** How strongly each device is used, 0 (off) to 1 (as much as it fits). */
export type Mix = Record<Device, number>;

/** A full mix: the strengths given, the rest off. */
export const mixOf = (m: Partial<Mix>): Mix => Object.fromEntries(ALL_DEVICES.map((d) => [d, Math.max(0, Math.min(1, m[d] ?? 0))])) as Mix;
/** Every device at the same strength. */
export const evenMix = (devices: readonly Device[], strength = 0.5): Mix => mixOf(Object.fromEntries(devices.map((d) => [d, strength])));
/** The devices that are on (strength above 0). */
export const devicesOn = (m: Mix): Device[] => ALL_DEVICES.filter((d) => m[d] > 0);

/**
 * A figure's cost (semitone-equivalents, added when the line is chosen) for the strength of its device: strong ones
 * are picked over the plain scale, weak ones only where they fit best. 0.5 is neutral.
 */
export const strengthCost = (s: number): number => 1.2 - 2.4 * s;

/** What a note of a solo is doing: a target, part of an approach cell, or part of a flow figure. */
export type Figure =
  | 'target'
  | 'enc-above-below' | 'enc-chromatic' | 'enc-below-above' | 'enc-three'
  | 'chr-below' | 'chr-above' | 'dbl-chr-below' | 'dbl-chr-above'
  | 'pickup' | 'scale' | 'bebop' | 'arpeggio' | 'pivot' | 'digital' | 'dominant' | 'blues' | 'pentatonic' | 'fourths' | 'triplet';

export const FIGURE_NAMES: Record<Figure, string> = {
  target: 'target',
  'enc-above-below': 'enclosure (above, half step below)',
  'enc-chromatic': 'chromatic enclosure',
  'enc-below-above': 'enclosure (half step below, above)',
  'enc-three': 'three-note enclosure',
  'chr-below': 'chromatic approach from below',
  'chr-above': 'chromatic approach from above',
  'dbl-chr-below': 'double chromatic from below',
  'dbl-chr-above': 'double chromatic from above',
  pickup: 'pickup',
  scale: 'scale',
  bebop: 'bebop scale',
  arpeggio: 'arpeggio',
  pivot: 'pivot arpeggio',
  digital: '1-2-3-5',
  dominant: 'dominant ♭9 arpeggio',
  blues: 'blues scale',
  pentatonic: 'pentatonic',
  fourths: '4ths',
  triplet: 'triplet turn',
};

/** The device a figure belongs to (null: the scale and targets, always on). */
export const FIGURE_DEVICE: Record<Figure, Device | null> = {
  target: null, pickup: null, scale: null,
  'enc-above-below': 'enclosure', 'enc-chromatic': 'enclosure', 'enc-below-above': 'enclosure', 'enc-three': 'enclosure',
  'chr-below': 'chromatic', 'chr-above': 'chromatic', 'dbl-chr-below': 'chromatic', 'dbl-chr-above': 'chromatic',
  bebop: 'bebop', arpeggio: 'arpeggio', pivot: 'pivot', digital: 'digital', dominant: 'dominant', blues: 'blues', pentatonic: 'pentatonic', fourths: 'fourths',
  triplet: 'triplets',
};

// ------------------------------------------------------------------ approach cells

export interface ApproachCell {
  fig: Figure;
  /** The notes before `target`, in order. `pcs`: the scale over the target's chord. */
  notes(target: number, pcs: readonly number[]): number[];
}

const above = (t: number, pcs: readonly number[]) => scaleStep(t, 1, pcs);
const below = (t: number, pcs: readonly number[]) => scaleStep(t, -1, pcs);

export const APPROACH_CELLS: ApproachCell[] = [
  { fig: 'enc-above-below', notes: (t, pcs) => [above(t, pcs), t - 1] },
  { fig: 'enc-chromatic', notes: (t) => [t + 1, t - 1] },
  { fig: 'enc-below-above', notes: (t, pcs) => [t - 1, above(t, pcs)] },
  { fig: 'enc-three', notes: (t, pcs) => [above(t, pcs), below(t, pcs), t - 1] },
  { fig: 'chr-below', notes: (t) => [t - 1] },
  { fig: 'chr-above', notes: (t) => [t + 1] },
  { fig: 'dbl-chr-below', notes: (t) => [t - 2, t - 1] },
  { fig: 'dbl-chr-above', notes: (t) => [t + 2, t + 1] },
];

/** The approach cells into `target` the devices allow, each as its notes (no note repeated back to back). */
export function approachesInto(target: number, pcs: readonly number[], devices: readonly Device[]): { fig: Figure; notes: number[] }[] {
  return APPROACH_CELLS
    .filter((c) => devices.includes(FIGURE_DEVICE[c.fig]!))
    .map((c) => ({ fig: c.fig, notes: c.notes(target, pcs) }))
    .filter((c) => [...c.notes, target].every((n, i, a) => i === 0 || n !== a[i - 1]));
}

// ------------------------------------------------------------------ flow figures

export type Flow = 'scale' | 'bebop' | 'arpeggio' | 'pivot' | 'digital' | 'dominant' | 'blues' | 'pentatonic' | 'fourths';

export interface FlowContext {
  chord: Chord;
  /** The chord's scale (pitch classes, from its root). */
  pcs: readonly number[];
}

const pcsOf = (c: Chord, rels: number[]) => rels.map((r) => mod(c.root.pc + r, 12));

/**
 * The bebop scale: the chord scale with a passing tone, so that from a chord tone on the beat the chord tones stay on
 * the beats going down. Dominant: the major 7th; major and 6: the ♯5; minor 7th: the major 3rd (its relative
 * dominant's bebop scale, as Barry Harris taught it). Other chords keep their scale.
 */
export function bebopPcs(c: Chord, pcs: readonly number[]): number[] {
  const add = c.dominant ? 11 : c.type === 'maj7' || c.type === '6' ? 8 : c.type === 'm7' ? 4 : null;
  if (add === null) return [...pcs];
  const pc = mod(c.root.pc + add, 12);
  return pcs.includes(pc) ? [...pcs] : [...pcs, pc];
}

/** Chord tones and the scale's 2nd (the 9th). */
export const arpeggioPcs = (c: Chord, pcs: readonly number[]): number[] => [...new Set([...c.tonePcs, ...(pcs.length > 1 ? [pcs[1]] : [])])];

/** A dominant's 3 5 ♭7 ♭9: a diminished 7th chord from its 3rd. */
export const dominantPcs = (c: Chord): number[] => pcsOf(c, [4, 7, 10, 1]);

const minorish = (c: Chord) => c.third === 3;

/** The blues scale over a chord: major blues on major and dominant chords, minor blues on minor ones. */
export const bluesPcs = (c: Chord): number[] => pcsOf(c, minorish(c) ? [0, 3, 5, 6, 7, 10] : [0, 2, 3, 4, 7, 9]);

/** Pentatonic over a chord: major on major and dominant chords, minor on minor ones (from the ♭3 on half-diminished). */
export function pentatonicPcs(c: Chord): number[] {
  if (c.type === 'm7b5') return pcsOf(c, [3, 5, 6, 8, 10]); // E♭ minor pentatonic over Cø: ♭3 4 ♭5 ♭13 ♭7
  return pcsOf(c, minorish(c) ? [0, 3, 5, 7, 10] : [0, 2, 4, 7, 9]);
}

/** Flows the devices allow over a chord. The scale is always there. */
export function flowsFor(c: Chord, devices: readonly Device[]): Flow[] {
  const out: Flow[] = ['scale'];
  if (devices.includes('bebop')) out.push('bebop');
  if (devices.includes('arpeggio')) out.push('arpeggio');
  if (devices.includes('pivot')) out.push('pivot');
  if (devices.includes('digital')) out.push('digital');
  if (devices.includes('dominant') && c.dominant) out.push('dominant');
  // the blues over what it suits: dominants, minor 7ths, 6 chords (not a major 7th's natural 7th, or a diminished chord)
  if (devices.includes('blues') && (c.dominant || c.type === 'm7' || c.type === 'm6' || c.type === '6')) out.push('blues');
  if (devices.includes('pentatonic') && c.type !== 'dim7' && c.type !== 'aug' && c.type !== '7#5') out.push('pentatonic');
  if (devices.includes('fourths') && c.type !== 'dim7' && c.type !== 'aug') out.push('fourths');
  return out;
}

/** A 4th from `n` in the scale, `dir` up or down: a perfect 4th where the scale has one, else the scale's (a tritone). */
export function fourthFrom(n: number, dir: Dir, pcs: readonly number[]): number {
  const p = n + 5 * dir;
  return pcs.includes(mod(p, 12)) ? p : scaleOffset(n, 3 * dir, pcs);
}

/**
 * `k` notes of a flow figure after `from`, setting off `dir` and turning back after `turn` notes (turn >= k: no turn).
 * Steps through the figure's pitch set; 1-2-3-5 goes in groups of four on successive chord tones; 4ths go in stacks
 * of three, each the other way from the last, starting a scale step back from where it ended.
 */
export function flowNotes(flow: Flow, from: number, k: number, dir: Dir, turn: number, x: FlowContext): number[] {
  const out: number[] = [];
  const dirAt = (i: number): Dir => (i < turn ? dir : (-dir as Dir));
  if (flow === 'digital') {
    let anchor = from;
    while (out.length < k) {
      const d = dirAt(out.length);
      const base = scaleStep(anchor, d, x.chord.tonePcs);
      const group = d === 1 ? [0, 1, 2, 4] : [0, -2, -3, -4];
      for (const g of group) if (out.length < k) out.push(scaleOffset(base, g, x.pcs));
      anchor = base;
    }
    return out;
  }
  if (flow === 'fourths') {
    let d = dir;
    let n = scaleStep(from, d, x.pcs);
    while (out.length < k) {
      for (let i = 0; i < 3 && out.length < k; i++) {
        out.push(n);
        if (i < 2) n = fourthFrom(n, d, x.pcs);
      }
      n = scaleStep(n, (-d) as Dir, x.pcs); // a step back, and the next stack the other way
      d = (-d) as Dir;
    }
    return out;
  }
  if (flow === 'pivot') {
    // up (or down) the chord tones, the second note of each four an octave the other way: C, the E below, G B
    const set = x.chord.tonePcs;
    let n = from;
    for (let i = 0; i < k; i++) {
      n = scaleStep(n, dir, set);
      if (i % 4 === 1 && i + 1 < k) n -= 12 * dir; // never a leap left hanging at the end
      out.push(n);
    }
    return out;
  }
  const set = flow === 'bebop' ? bebopPcs(x.chord, x.pcs) : flow === 'arpeggio' ? arpeggioPcs(x.chord, x.pcs)
    : flow === 'dominant' ? dominantPcs(x.chord) : flow === 'blues' ? bluesPcs(x.chord) : flow === 'pentatonic' ? pentatonicPcs(x.chord) : [...x.pcs];
  let n = from;
  for (let i = 0; i < k; i++) out.push((n = scaleStep(n, dirAt(i), set)));
  return out;
}
