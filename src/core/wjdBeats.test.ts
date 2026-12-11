import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { prepareStitch, type StitchBank, type StitchData } from './stitch';
import { beatTrack, retimeBank, shiftAt, smoothBeats, tempoCurve, type WjdBeatsData } from './wjdBeats';
import { findSolo, soloKey, wjdSolos } from './wjdSolos';

const read = <T>(f: string) => JSON.parse(readFileSync(new URL(`../../public/data/${f}`, import.meta.url), 'utf8')) as T;
let beats: WjdBeatsData;
beforeAll(() => { beats = read<WjdBeatsData>('wjd-beats.json'); });

const MILES = soloKey('Miles Davis', 'So What', 138.5);

describe('smoothing the beats', () => {
  it('leaves a steady tempo as it is', () => {
    const t = Array.from({ length: 40 }, (_, i) => 1 + i * 0.4);
    const { at, spb } = smoothBeats(t);
    at.forEach((x, i) => expect(x).toBeCloseTo(t[i], 9));
    spb.forEach((x) => expect(x).toBeCloseTo(0.4, 9));
  });

  it("takes a tap's slip out, keeps the tempo's drift", () => {
    // speeding up from 0.5 s a beat to 0.4, one beat tapped 40 ms late
    const t: number[] = [0];
    for (let i = 1; i < 64; i++) t.push(t[i - 1] + 0.5 - (0.1 * i) / 63);
    const tapped = t.map((x, i) => (i === 30 ? x + 0.04 : x));
    const { at, spb } = smoothBeats(tapped);
    expect(Math.abs(at[30] - t[30])).toBeLessThan(0.04 / 5); // keeps under a fifth of the slip
    expect(spb[5]).toBeGreaterThan(0.48);
    expect(spb[58]).toBeLessThan(0.42);
  });

  it("reads a solo's track: bars, times, each tap's slip in beats", () => {
    const tr = beatTrack(beats.solos[MILES]);
    expect(tr.start.length).toBe(beats.solos[MILES].n.length);
    expect(tr.t.length).toBe(tr.smooth.length);
    const slip = Math.sqrt(tr.off.reduce((a, x) => a + x * x, 0) / tr.off.length);
    expect(slip).toBeGreaterThan(0.02); // hand-tapped: ~17 ms at 140
    expect(slip).toBeLessThan(0.08);
    expect(shiftAt(tr, 10)).toBeCloseTo(tr.off[10], 9);
    expect(shiftAt(tr, 10.5)).toBeCloseTo((tr.off[10] + tr.off[11]) / 2, 9);
  });
});

describe('re-timing the bank', () => {
  let bank: StitchBank, before: number[];
  beforeAll(() => {
    bank = prepareStitch(read<StitchData>('wjd-stitch.json'));
    before = [...bank.data.notes.mt];
  });

  it('places each note where it sounded against the smoothed beats, once', () => {
    const moved = retimeBank(bank, beats);
    expect(moved).toBeGreaterThan(bank.data.notes.mt.length / 2);
    expect(retimeBank(bank, beats)).toBe(0);
    // Miles, So What: each note's time on the record (from the tapped beats) read against the smoothed ones
    const solo = findSolo(wjdSolos(bank), MILES)!;
    const tr = beatTrack(beats.solos[MILES]);
    const N = bank.data.notes;
    const lerp = (xs: number[], p: number) => { const g = Math.max(0, Math.min(xs.length - 2, Math.floor(p))); return xs[g] + (p - g) * (xs[g + 1] - xs[g]); };
    let worst = 0, n = 0;
    for (let i = solo.first; i < solo.first + solo.bars; i++) {
      const u = bank.units[i], base = tr.start[u.bar - tr.bar0];
      for (let k = u.n0; k < u.n0 + u.nc; k++) {
        const sec = lerp(tr.t, base + N.p12[k] / 12 + before[k] / 1000);
        let lo = 0, hi = tr.smooth.length - 1; // the smoothed beat it falls in
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tr.smooth[m] <= sec) lo = m; else hi = m; }
        const want = lo + (sec - tr.smooth[lo]) / (tr.smooth[lo + 1] - tr.smooth[lo]);
        worst = Math.max(worst, Math.abs(base + N.p12[k] / 12 + N.mt[k] / 1000 - want));
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(worst).toBeLessThan(0.01);
  });

  it('keeps every grid place and length', () => {
    const fresh = prepareStitch(read<StitchData>('wjd-stitch.json'));
    retimeBank(fresh, beats);
    expect(fresh.data.notes.p12).toEqual(bank.data.notes.p12);
    expect(fresh.data.notes.dur).toEqual(bank.data.notes.dur);
  });
});

describe("the record's tempo curve", () => {
  it('is each beat over the mean, for the beats asked', () => {
    const c = tempoCurve(beats, MILES, 1, 64)!;
    expect(c.length).toBe(64);
    expect(c.reduce((a, x) => a + x, 0) / 64).toBeCloseTo(1, 9);
    expect(Math.max(...c)).toBeLessThan(1.1);
    expect(Math.min(...c)).toBeGreaterThan(0.9);
  });

  it('is null off the track', () => {
    expect(tempoCurve(beats, 'nobody|nothing|100', 0, 4)).toBeNull();
    expect(tempoCurve(beats, MILES, 1, 1e6)).toBeNull();
  });
});

describe("a laid-back solo's lines, written as heard", () => {
  it("writes Miles's bar 8 of So What as 3 & 4 &, played as he played it", async () => {
    const { stitchSolo } = await import('./stitch');
    const { soloChartText, soloPicks } = await import('./wjdSolos');
    const { parseChartText } = await import('./chart');
    const bank = prepareStitch(read<StitchData>('wjd-stitch.json'));
    retimeBank(bank, beats);
    const solo = findSolo(wjdSolos(bank), MILES)!;
    const chart = parseChartText(soloChartText(bank, solo));
    const st = stitchSolo(bank, chart, { picks: soloPicks(bank, solo, chart)!, choruses: 1, tempo: 138.5, lo: 40, hi: 100, seed: 1 });
    const b0 = (8 - bank.units[solo.first].bar) * 4; // WJD's bar 8
    const bar = st.choruses[0].filter((n) => n.beat >= b0 && n.beat < b0 + 4);
    expect(bar.map((n) => n.beat - b0)).toEqual([2, 2.5, 3, 3.5]);
    expect(bar.map((n) => +(n.beat + n.feel! - b0).toFixed(2))).toEqual([2.12, 2.84, 3.34, 3.81]);
    // Parker, on the beat: every note where WJD has it
    const bird = findSolo(wjdSolos(bank), soloKey('Charlie Parker', 'Donna Lee', 225.7))!;
    const u0 = bank.units[bird.first];
    expect(Array.from(bank.lag!.slice(u0.n0, u0.n0 + 200)).every((x) => x === 0)).toBe(true);
  });
});
