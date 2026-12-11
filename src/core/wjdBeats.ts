// The Weimar Jazz Database's beat tracks (public/data/wjd-beats.json, made by scripts/wjd-beats.py): every beat of the
// rhythm section, timed by hand. The stitch bank keeps each note's place against those beats as they were tapped, so
// the taps' jitter (about 15 ms either way, up to 50) rides on every note; played over a steady band, an even line comes
// out lumpy. Here the beats are smoothed (a straight line fitted through each beat's neighbours: the record's tempo, its
// drift kept, the jitter gone) and the notes re-timed against that tempo, so a line is as even as its player played
// it. The smoothed tempo is also the record's tempo curve, for a band to follow. Pure.
import { layBack } from './rhythm';
import type { StitchBank } from './stitch';
import { soloKey } from './wjdSolos';

export interface WjdBeatsData {
  version: number;
  credit: string;
  /** By soloKey: the first bar (WJD's numbering), each bar's beats from there, every beat's time (ms, steps after the first). */
  solos: Record<string, { bar0: number; n: number[]; d: number[] }>;
}

/** A solo's beats: where each bar's first beat is in them, the times as tapped and as smoothed (s), its local beat length. */
export interface BeatTrack {
  bar0: number;
  /** Index of each bar's first beat (bar0 first). */
  start: number[];
  t: number[];
  smooth: number[];
  /** The smoothed beat length (s) at each beat. */
  spb: number[];
  /** Each tapped beat's distance from the smoothed one, in beats (later: positive). */
  off: number[];
}

/** Beats either side a smoothed beat is fitted through: two bars of 4/4, so a tempo's drift stays, a tap's slip doesn't. */
export const SMOOTH_HALF = 8;

/**
 * A curve through each beat and its `half` neighbours either side (least squares, a parabola: a tempo speeding up or
 * slowing down bends the beats, and a straight line would cut the corner): where the beat falls on it, and its slope.
 */
export function smoothBeats(t: readonly number[], half = SMOOTH_HALF): { at: number[]; spb: number[] } {
  const at: number[] = [], spb: number[] = [];
  for (let i = 0; i < t.length; i++) {
    const lo = Math.max(0, i - half), hi = Math.min(t.length - 1, i + half);
    // y = a + b x + c x², x = k - i: the normal equations
    const s = [0, 0, 0, 0, 0], r = [0, 0, 0];
    for (let k = lo; k <= hi; k++) {
      const x = k - i, y = t[k] - t[i];
      let p = 1;
      for (let e = 0; e < 5; e++) { s[e] += p; if (e < 3) r[e] += p * y; p *= x; }
    }
    const fit = solve3([[s[0], s[1], s[2]], [s[1], s[2], s[3]], [s[2], s[3], s[4]]], r)
      ?? solve2(s, r); // too few beats for a parabola
    at.push(t[i] + fit[0]);
    spb.push(fit[1] > 0 ? fit[1] : (t[Math.min(i + 1, t.length - 1)] - t[Math.max(i - 1, 0)]) / Math.max(1, Math.min(i + 1, t.length - 1) - Math.max(i - 1, 0)) || 0.5);
  }
  return { at, spb };
}

/** A 3×3 linear system by Cramer's rule (null: singular). */
function solve3(m: number[][], r: number[]): number[] | null {
  const det = (a: number[][]) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0])
    + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  if (Math.abs(d) < 1e-9) return null;
  return [0, 1, 2].map((c) => det(m.map((row, j) => row.map((x, k) => (k === c ? r[j] : x)))) / d);
}

/** A straight line instead (sums as `smoothBeats` gathers them). */
function solve2(s: number[], r: number[]): number[] {
  const d = s[0] * s[2] - s[1] * s[1];
  return d > 1e-9 ? [(r[0] * s[2] - s[1] * r[1]) / d, (s[0] * r[1] - s[1] * r[0]) / d] : [0, 0];
}

/** A solo's beat track from the data. */
export function beatTrack(e: WjdBeatsData['solos'][string], half = SMOOTH_HALF): BeatTrack {
  const t: number[] = [];
  let ms = 0;
  e.d.forEach((x, i) => { ms = i ? ms + x : x; t.push(ms / 1000); });
  const start: number[] = [];
  let k = 0;
  for (const n of e.n) { start.push(k); k += n; }
  const { at, spb } = smoothBeats(t, half);
  return { bar0: e.bar0, start, t, smooth: at, spb, off: t.map((x, i) => (x - at[i]) / spb[i]) };
}

/** How far (beats) a place in the solo (beats from its beat track's first beat) moves from the tapped beats to the smoothed ones. */
export function shiftAt(tr: BeatTrack, p: number): number {
  const g = Math.max(0, Math.min(tr.off.length - 2, Math.floor(p)));
  if (tr.off.length < 2) return tr.off[0] ?? 0;
  const f = p - g;
  return tr.off[g] * (1 - f) + tr.off[g + 1] * f;
}

const retimed = new WeakSet<StitchBank>();

/**
 * Every note of the bank re-timed against its solo's smoothed beats (its `mt`, thousandths of a beat off its grid
 * place): a solo without a beat track, or a bar outside it, is left as it is. Then each note's lay-back read
 * (`StitchBank.lag`), so a laid-back player's lines are written as heard. Once per bank; the notes' grid places,
 * lengths and everything the search reads stay. Returns how many notes it moved.
 */
export function retimeBank(bank: StitchBank, data: WjdBeatsData, half = SMOOTH_HALF): number {
  if (retimed.has(bank)) return 0;
  retimed.add(bank);
  const S = bank.data.solos, N = bank.data.notes;
  const tracks = S.title.map((title, i) => {
    const e = data.solos[soloKey(S.performer[i], title, S.tempo[i])];
    return e ? beatTrack(e, half) : null;
  });
  let moved = 0;
  for (const u of bank.units) {
    const tr = tracks[u.solo];
    const b = tr ? u.bar - tr.bar0 : -1;
    if (!tr || b < 0 || b >= tr.start.length) continue;
    const base = tr.start[b];
    for (let k = u.n0; k < u.n0 + u.nc; k++) {
      const shift = Math.round(shiftAt(tr, base + N.p12[k] / 12 + N.mt[k] / 1000) * 1000);
      if (shift) { N.mt[k] += shift; moved++; }
    }
  }
  // each solo's lay-back, read against its smoothed beats
  const lag = new Float32Array(N.mt.length);
  const bySolo = new Map<number, { at: number; k: number }[]>();
  const offs = new Map<number, number>();
  for (const u of bank.units) {
    const off = offs.get(u.solo) ?? 0;
    const list = bySolo.get(u.solo) ?? [];
    for (let k = u.n0; k < u.n0 + u.nc; k++) list.push({ at: off + N.p12[k] / 12 + N.mt[k] / 1000, k });
    bySolo.set(u.solo, list);
    offs.set(u.solo, off + u.beats);
  }
  for (const list of bySolo.values()) layBack(list).forEach((x, i) => { lag[list[i].k] = x; });
  bank.lag = lag;
  return moved;
}

/**
 * The record's tempo curve over `beats` beats of a solo from its bar `bar` (WJD's numbering): each beat's length over
 * their mean, so a band played at the mean tempo speeds up and slows down as the record does. Null: no track there.
 */
export function tempoCurve(data: WjdBeatsData, key: string, bar: number, beats: number, half = SMOOTH_HALF): number[] | null {
  const e = data.solos[key];
  if (!e || beats < 1) return null;
  const tr = beatTrack(e, half), b = bar - tr.bar0;
  if (b < 0 || b >= tr.start.length || tr.start[b] + beats > tr.spb.length) return null;
  const spb = tr.spb.slice(tr.start[b], tr.start[b] + beats);
  const mean = spb.reduce((a, x) => a + x, 0) / spb.length;
  return spb.every((x) => x > 0) ? spb.map((x) => x / mean) : null;
}
