import { describe, expect, it } from 'vitest';
import { WALKIN_69 } from './fixtures/walkin69';
import { inTriplet, readRhythm, layBack, layBackPlace } from './rhythm';

const near = (xs: number[], ys: number[]) => xs.every((x, i) => Math.abs(x - ys[i]) < 1e-9) && xs.length === ys.length;

describe('reading rhythm as heard', () => {
  it('an even stream is one rhythm: Walkin\' bar 69 is four beats of triplets, the lateness taken out', () => {
    const r = readRhythm(WALKIN_69);
    expect(near(r.at, Array.from({ length: 12 }, (_, i) => i / 3))).toBe(true);
    expect(r.spacing).toEqual([1 / 3]);
    expect(WALKIN_69.every((_, k) => inTriplet(r, k))).toBe(true);
  });

  it('swing written as eighths: two-thirds through a beat, with nothing a third through, is the "and"', () => {
    const sw = [0, 2 / 3, 1, 5 / 3, 2].map((g) => ({ grid: g, at: g }));
    const r = readRhythm(sw);
    expect(near(r.at, [0, 0.5, 1, 1.5, 2])).toBe(true);
    expect([...r.swung].sort()).toEqual([0, 1]);
    expect(sw.some((_, k) => inTriplet(r, k))).toBe(false);
    // three notes in a beat stay a triplet
    const tr = readRhythm([0, 1 / 3, 2 / 3, 1].map((g) => ({ grid: g, at: g })));
    expect(near(tr.at, [0, 1 / 3, 2 / 3, 1])).toBe(true);
    expect(inTriplet(tr, 1) && inTriplet(tr, 2)).toBe(true);
  });

  it('swung eighths the database puts on the triplet are straight eighths; an anticipated eighth stays anticipated', () => {
    const ons = [0, 0.56, 1.02, 1.57, 2.01, 2.58].map((t, i) => ({ grid: i / 2 + (i % 2 ? 1 / 6 : 0), at: t }));
    expect(near(readRhythm(ons).at, [0, 0.5, 1, 1.5, 2, 2.5])).toBe(true);
    // Art Pepper, Anthropology, bar 23: the eighth on the "and" of 2, a little late, isn't pulled onto beat 3
    expect(near(readRhythm([[1.75, 1.88], [2.5, 2.47], [3, 2.98], [3.5, 3.47]].map(([grid, at]) => ({ grid, at }))).at, [1.75, 2.5, 3, 3.5])).toBe(true);
  });

  it('exact notes stay where they are; a lone note pushed or laid back keeps its place', () => {
    const ex = [0, 0.5, 1, 1.5, 2.25, 2.5, 3].map((g) => ({ grid: g, at: g }));
    expect(near(readRhythm(ex).at, ex.map((x) => x.grid))).toBe(true);
    const lone = readRhythm([{ grid: 0, at: 0.14 }, { grid: 1.5, at: 1.43 }, { grid: 3, at: 3.1 }]);
    expect(near(lone.at, [0, 1.5, 3])).toBe(true);
    expect(lone.run).toEqual([-1, -1, -1]);
  });

  it('sixteenths the database already reads as such stay as they are', () => {
    const ons = Array.from({ length: 8 }, (_, i) => ({ grid: i / 4, at: i / 4 + 0.06 + (i % 2 ? 0.01 : -0.01) }));
    expect(near(readRhythm(ons).at, ons.map((x) => x.grid))).toBe(true);
  });

  it('eighths on the "e"s stay there (a run may start a sixteenth in), read evenly through a misread beat', () => {
    // Phil Woods, On a Slow Boat to China, bar 113 (242 bpm)
    const ons = [[0.25, 0.19], [0.75, 0.78], [1.25, 1.24], [1.75, 1.70], [2, 2.17], [2.5, 2.66], [3.25, 3.17], [3.75, 3.79]].map(([grid, at]) => ({ grid, at }));
    const r = readRhythm(ons);
    expect(near(r.at.slice(0, 4), [0.25, 0.75, 1.25, 1.75])).toBe(true);
    expect(new Set(r.at).size).toBe(r.at.length); // never two notes on one spot
  });

  it('a note stays in its beat: Don Byas\'s last note of the bar isn\'t moved into the next', () => {
    // Body and Soul, bar 2: the database's 3.83, heard 3.93, ends the bar
    const db = [0.33, 0.67, 2.67, 2.83, 3.17, 3.5, 3.67, 3.83], heard = [0.29, 0.67, 2.66, 2.91, 3.18, 3.43, 3.69, 3.93];
    const r = readRhythm(db.map((grid, k) => ({ grid, at: heard[k] })));
    expect(r.at.every((x, k) => Math.floor(x + 1e-6) === Math.floor(db[k] + 1e-6))).toBe(true);
  });

  it('a run never lands on or before the note ahead of it', () => {
    // Art Pepper, Blues for Blanche, bar 55: the database's 1.00 then 1.17 must not both become 1.00
    const db = [1, 1.17, 1.33, 1.5, 1.83, 2.17, 2.33, 2.67, 2.83, 3.25, 3.5, 3.75];
    const heard = [0.93, 1.04, 1.3, 1.56, 1.85, 2.18, 2.33, 2.62, 2.86, 3.19, 3.44, 3.74];
    const r = readRhythm(db.map((grid, k) => ({ grid, at: heard[k] })));
    expect(r.at.every((x, k) => k === 0 || x > r.at[k - 1])).toBe(true);
  });
});

describe('a laid-back player, read as heard', () => {
  // swung eighths a fifth of a beat behind the band's beats, the "and"s near 0.82: WJD writes them as sixteenths
  const laid = Array.from({ length: 32 }, (_, i) => ({ at: Math.floor(i / 2) + (i % 2 ? 0.82 : 0.2) + ((i * 7) % 5) * 0.004 }));

  it('reads the lay-back where the notes avoid the beat', () => {
    const lag = layBack(laid);
    expect(Math.min(...lag)).toBeGreaterThan(0.12);
    expect(Math.max(...lag)).toBeLessThan(0.3);
  });

  it('leaves a player on the beat as they are', () => {
    const on = Array.from({ length: 32 }, (_, i) => ({ at: Math.floor(i / 2) + (i % 2 ? 0.64 : 0.02) + ((i * 7) % 5) * 0.004 }));
    expect(layBack(on).every((x) => x === 0)).toBe(true);
    expect(layBack(laid.slice(0, 6)).every((x) => x === 0)).toBe(true); // too few to tell
  });

  it('writes the notes on the beat and its "and", not on the sixteenths', () => {
    // Miles, So What, bar 8 (as played, against the band's beats): 3 & 4 &
    expect([2.12, 2.84, 3.34, 3.81].map((x) => layBackPlace(x, 0.19))).toEqual([2, 2.5, 3, 3.5]);
    expect(layBackPlace(2.43, 0.26)).toBe(2.5); // an off-beat with the band's "and"
    expect(layBackPlace(2.25, 0)).toBe(2.25); // no lay-back: a real sixteenth stays one
  });
});
