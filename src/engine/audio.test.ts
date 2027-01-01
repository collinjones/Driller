import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { hornDyn, hornGain, rideKeep, pianoFile, pianoSample, ridePick, strikeAt, trumpetPick, trustedStamp, TRUMPET_BITE, TRUMPET_SHORT, monoCuts, type TrumpetMap } from './audio';

describe('trustedStamp', () => {
  it('trusts a timestamp on both clocks', () => {
    expect(trustedStamp({ contextTime: 9.95, performanceTime: 4980 }, 5000, 10)).toEqual({ contextTime: 9.95, performanceTime: 4980 });
  });
  it("refuses a performanceTime on another time base (WebKit in the iPad app)", () => {
    expect(trustedStamp({ contextTime: 9.95, performanceTime: 919_000 }, 5000, 10)).toBeNull();
  });
  it('refuses a contextTime far from the context clock, and empty timestamps', () => {
    expect(trustedStamp({ contextTime: 0, performanceTime: 4990 }, 5000, 10)).toBeNull();
    expect(trustedStamp({ contextTime: 12, performanceTime: 4990 }, 5000, 10)).toBeNull();
    expect(trustedStamp({ contextTime: 0, performanceTime: 0 }, 5000, 0)).toBeNull();
    expect(trustedStamp(undefined, 5000, 10)).toBeNull();
  });
});

describe('horn dynamics', () => {
  const db = (a: number, b: number) => 20 * Math.log10(hornGain(hornDyn(b / 127)) / hornGain(hornDyn(a / 127)));
  it('velocity is heard: the database\'s middle 90% (56 to 98) spans about 10 dB, softest to loudest 16', () => {
    expect(db(56, 98)).toBeGreaterThan(9.5);
    expect(db(56, 98)).toBeLessThan(12);
    expect(db(0, 127)).toBeCloseTo(16, 5);
  });
  it('a median note (82) is as loud as before the curve, and it only ever rises with velocity', () => {
    expect(hornGain(hornDyn(82 / 127))).toBeCloseTo(0.45 + 0.55 * (82 / 127), 1);
    for (let v = 1; v <= 127; v++) expect(hornGain(hornDyn(v / 127))).toBeGreaterThanOrEqual(hornGain(hornDyn((v - 1) / 127)));
  });
});

describe('softClipCurve', () => {
  it('leaves the range under the knee alone, rounds the rest, never past full scale, and is smooth', async () => {
    const { softClipCurve } = await import('./audio');
    const c = softClipCurve(0.8, 4001);
    const at = (x: number) => c[Math.round((x + 1) / 2 * 4000)];
    expect(at(0.5)).toBeCloseTo(0.5, 3);
    expect(at(-0.8)).toBeCloseTo(-0.8, 3);
    expect(at(1)).toBeLessThan(1);
    expect(at(1)).toBeGreaterThan(0.9);
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThanOrEqual(c[i - 1]); // monotonic: no fold-back
    let maxStep = 0;
    for (let i = 1; i < c.length; i++) maxStep = Math.max(maxStep, c[i] - c[i - 1]);
    expect(maxStep).toBeLessThanOrEqual(2 / 4000 + 1e-6); // slope never over 1: no edge
  });
});

describe('ridePick', () => {
  it('a ghost note strikes the soft recording, the downbeat the medium, 2 and 4 the loud', () => {
    expect(ridePick(0.25)).toBe(0);
    expect(ridePick(0.8)).toBe(1);
    expect(ridePick(1)).toBe(2);
  });
});

describe('rideKeep', () => {
  it('a light skip barely damps the ring, a full stroke more, none to nothing', () => {
    expect(rideKeep(0.42)).toBeGreaterThan(0.88);
    expect(rideKeep(0.72)).toBeGreaterThan(0.7);
    expect(rideKeep(0.72)).toBeLessThan(rideKeep(0.42));
    expect(rideKeep(1)).toBeGreaterThan(0.5);
  });
});

describe('trumpetPick', () => {
  const map = JSON.parse(readFileSync('public/audio/trumpet/trumpet.json', 'utf8')) as TrumpetMap;
  it('every recording listed is there', () => {
    const all = [...map.sus, ...map.bite ?? [], ...(map.short ?? []).flatMap((s) => s.notes)];
    expect(all.length).toBeGreaterThan(100);
    for (const e of all) expect(existsSync(`public/audio/trumpet/${e[3]}`)).toBe(true);
  });
  it('a long note: held, its layer by dynamics, struck hard from TRUMPET_BITE', () => {
    const soft = trumpetPick(map, 61, 0.8, 0.2, 0)!;
    expect([soft.art, soft.entry[1], soft.level]).toEqual(['sus', 1, 'sus1']);
    expect(trumpetPick(map, 61, 0.8, TRUMPET_BITE - 0.01, 0)!.art).toBe('sus');
    const hard = trumpetPick(map, 61, 0.8, 0.9, 0)!;
    expect([hard.art, hard.entry[1], hard.level]).toEqual(['bite', 3, 'bite3']);
  });
  it('a short note: played that short, the length nearest its own, levelled as the long note it was played as', () => {
    const eighth = trumpetPick(map, 70, 0.15, 0.5, 0)!, quarter = trumpetPick(map, 70, 0.3, 0.5, 0)!;
    expect([eighth.art, eighth.entry[3], eighth.level]).toEqual(['short', 'short13-70-v2-1.flac', 'bite2']);
    expect(quarter.entry[3]).toBe('short27-70-v2-1.flac');
    expect(trumpetPick(map, 70, 0.15, 0.1, 0)!.level).toBe('sus1');
    expect(trumpetPick(map, 70, TRUMPET_SHORT, 0.5, 0)!.art).toBe('bite');
  });
  it('a note between recordings is pitched down, never more than a half step', () => {
    const p = trumpetPick(map, 61, 0.8, 0.5, 0)!;
    expect(p.entry[0]).toBe(62);
    expect(p.rate).toBeCloseTo(Math.pow(2, -1 / 12));
    for (let m = 52; m <= 84; m++) for (const dur of [0.1, 0.3, 1]) expect(Math.abs(Math.log2(trumpetPick(map, m, dur, 0.5, 0)!.rate) * 12)).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('monoCuts', () => {
  it('a new note stops whatever is still sounding, its release tail too', () => {
    const notes = [{ at: 0, until: 0.6 }, { at: 0.5, until: 1.2 }, { at: 1.3, until: 2 }];
    expect(monoCuts(notes, 1, 1.8)).toEqual({ cuts: [[1, 1]], until: 1.3 });
  });
  it('notes struck together: the last one alone sounds', () => {
    expect(monoCuts([{ at: 1, until: 2 }], 1, 2).cuts).toEqual([[0, 1]]);
  });
  it('a note that has ended is left alone', () => {
    expect(monoCuts([{ at: 0, until: 0.4 }], 0.5, 1)).toEqual({ cuts: [], until: 1 });
  });
});

describe('the recorded grand', () => {
  it('has a recording within a semitone of every key', () => {
    for (let m = 21; m <= 108; m++) {
      expect(Math.abs(pianoSample(m) - m)).toBeLessThanOrEqual(1);
      expect(existsSync('public/audio/piano/' + pianoFile(pianoSample(m)))).toBe(true);
    }
    expect([21, 60, 63, 66, 108].map(pianoFile)).toEqual(['A0.mp3', 'C4.mp3', 'Ds4.mp3', 'Fs4.mp3', 'C8.mp3']);
  });
  it('is cut to its strike', () => {
    const x = new Float32Array(2000);
    x.fill(0.001, 0, 1000); x.fill(0.5, 1000);
    expect(strikeAt(x, 1000)).toBe(998);
  });
});
