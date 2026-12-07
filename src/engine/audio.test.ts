import { describe, expect, it } from 'vitest';
import { trustedStamp } from './audio';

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
