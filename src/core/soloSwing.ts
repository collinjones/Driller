// A real solo's swing, turned up or down: its swung eighths (the "and" of a beat of eighths) pulled toward straight, or
// pushed toward as much swing as players use at the tempo. Measured from the player's own beat (the note on it, or
// the ones near it), so their lay-back stays; triplets, sixteenths and anything that isn't a plain swung eighth stay
// as played. And its timing tightened onto the band's. Only a note's `feel` (where it's played) changes: the written
// solo, the score, are the same. Pure.
import type { SoloNote } from './solo';

/**
 * The most swing (where the "and" falls in the beat) that's still a player's swing at this tempo: about a triplet and
 * a bit (0.70, 2.3:1) at a medium tempo, straighter as it gets fast (0.58 by about 270 bpm), as swing ratios fall with
 * tempo (Friberg & Sundström 2002).
 */
export const maxSwing = (bpm: number): number => Math.max(0.58, Math.min(0.7, 0.7 - Math.max(0, bpm - 120) * 0.0008));

const EPS = 1e-6;
const frac = (b: number) => b - Math.floor(b + EPS);
/** Written as an eighth's "and": on the half, or two-thirds through (a swung eighth the database wrote as a triplet). */
const isAnd = (f: number) => Math.abs(f - 0.5) < 0.01 || Math.abs(f - 2 / 3) < 0.01;
/** Where a real "and" can be, from the player's beat: outside it, it isn't one (a misread place), and stays. */
const AND_SPAN = [0.36, 0.84] as const;
/** A gap (beats) to the next note this small or less is legato: the note is held into the next. */
const LEGATO = 0.15;

/**
 * The solo with its swing moved by `amount`: 0 as played, -1 straight eighths, 1 the most a player would swing at
 * `bpm` (`maxSwing`; an "and" already later stays). `tight` (0 as played, 1 tight) pulls the player's timing onto
 * the band's: their beat onto the band's (their lay-back taken out), each note toward its written place, an "and"
 * keeping its swing. Notes without a `feel` (not from a real solo) are left alone.
 */
export function swingSolo(choruses: readonly (readonly SoloNote[])[], amount: number, bpm: number, tight = 0): SoloNote[][] {
  const a = Math.max(-1, Math.min(1, amount)), t = Math.max(0, Math.min(1, tight));
  if (Math.abs(a) < EPS && t < EPS) return choruses.map((c) => [...c]);
  const top = maxSwing(bpm);
  return choruses.map((notes) => {
    const out = notes.map((n) => ({ ...n }));
    const byBeat = new Map<number, number[]>();
    out.forEach((n, i) => { const b = Math.floor(n.beat + EPS); byBeat.set(b, [...(byBeat.get(b) ?? []), i]); });
    /** Where the player put the beat `b`: the note on it, else the nearest beats' notes on theirs (median), else on it. */
    const lagAt = (b: number): number => {
      const on = (x: number) => (byBeat.get(x) ?? []).map((i) => out[i]).find((n) => frac(n.beat) < EPS && n.feel !== undefined);
      const here = on(b);
      if (here) return here.feel!;
      const near = [b - 1, b + 1, b - 2, b + 2].map(on).filter((n): n is SoloNote => !!n).map((n) => n.feel!).sort((x, y) => x - y);
      return near.length ? near[near.length >> 1] : 0;
    };
    const ands = new Map<SoloNote, number>(); // each swung "and" and where it goes, from the beat
    for (const [b, idx] of byBeat) {
      const offs = idx.filter((i) => frac(out[i].beat) > EPS);
      if (offs.length !== 1) continue; // a beat of triplets or sixteenths, or none off it
      const n = out[offs[0]];
      if (n.feel === undefined || !isAnd(frac(n.beat))) continue;
      const lag = Math.max(-0.15, Math.min(0.35, lagAt(b)));
      const p = n.beat + n.feel - b - lag; // where its "and" falls, in the player's beat
      if (p < AND_SPAN[0] || p > AND_SPAN[1]) continue;
      const to = Math.abs(a) < EPS ? p : a < 0 ? p + -a * (0.5 - p) : p < top ? p + a * (top - p) : p;
      ands.set(n, b + lag * (1 - t) + to);
    }
    const was = out.map((n) => n.beat + (n.feel ?? 0)); // where each was played, before it moves
    for (const n of out) {
      if (n.feel === undefined) continue;
      const at = ands.get(n);
      n.feel = Math.round((at !== undefined ? at - n.beat : n.feel * (1 - t)) * 1000) / 1000;
    }
    // the articulation stays: a note played legato into the next (`held` reaching it) reaches it where it is now.
    // Kept as played, its length would let go where the next note used to start: staccato, once they move apart.
    for (let i = 0; i + 1 < out.length; i++) {
      const n = out[i], next = out[i + 1];
      if (n.held === undefined || n.feel === undefined) continue;
      const gap = was[i + 1] - (was[i] + n.held);
      if (gap > LEGATO) continue;
      n.held = Math.round(Math.max(0.06, next.beat + (next.feel ?? 0) - gap - (n.beat + n.feel)) * 1000) / 1000;
    }
    return out;
  });
}
