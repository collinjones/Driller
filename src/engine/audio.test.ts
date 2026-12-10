import { describe, expect, it } from 'vitest';
import { hornDyn, hornGain, trustedStamp } from './audio';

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
