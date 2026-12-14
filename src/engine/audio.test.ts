import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { hornDyn, hornGain, rideKeep, ridePick, trumpetPick, trustedStamp, type TrumpetMap } from './audio';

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
    for (const e of [...map.sus, ...map.stac]) expect(existsSync(`public/audio/trumpet/${e[3]}`)).toBe(true);
  });
  it('a held note: the nearest root, soft or loud by dynamics', () => {
    const soft = trumpetPick(map, 61, 0.5, 0.2, 0)!;
    expect(soft.art).toBe('sus');
    expect(soft.entry[0]).toBe(60);
    expect(soft.entry[1]).toBe(1);
    expect(soft.rate).toBeCloseTo(Math.pow(2, 1 / 12));
    expect(trumpetPick(map, 61, 0.5, 0.9, 0)!.entry[1]).toBe(3);
  });
  it('a tie between roots is pitched down', () => {
    // 65 lies between sustain roots 63 and 67
    expect(trumpetPick(map, 65, 0.5, 0.9, 0)!.entry[0]).toBe(67);
  });
  it('a short note is staccato, its takes in turn', () => {
    const a = trumpetPick(map, 70, 0.1, 0.5, 0)!, b = trumpetPick(map, 70, 0.1, 0.5, 1)!;
    expect(a.art).toBe('stac');
    expect(a.entry[1]).toBe(2);
    expect(a.rate).toBe(1);
    expect(a.entry[3]).not.toBe(b.entry[3]);
    expect(trumpetPick(map, 70, 0.1, 0.5, 2)!.entry[3]).toBe(a.entry[3]);
  });
});
