import { describe, expect, it } from 'vitest';
import { medianTapOffset } from './calibration';

describe('calibration', () => {
  const clicks = Array.from({ length: 12 }, (_, i) => i * 0.5);
  it('takes the median offset and ignores the first clicks and strays', () => {
    const taps = clicks.map((c, i) => c + (i < 2 ? 0.2 : 0.03 + (i % 3) * 0.005));
    taps.push(3.25); // halfway between two clicks: outside the window, ignored
    expect(medianTapOffset(taps, clicks)).toBeCloseTo(0.035, 3);
  });
  it('returns null with too few taps', () => {
    expect(medianTapOffset([1.03, 1.53], clicks)).toBeNull();
  });
});
