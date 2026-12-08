import { describe, expect, it } from 'vitest';
import { normalizeVel, velSpan } from './dynamics';

describe('velSpan', () => {
  it('reads the 5th to 95th percentile, so outliers do not set it', () => {
    const vels = [...Array(98).fill(0).map((_, i) => 0.5 + (i / 97) * 0.3), 0.05, 1];
    const [a, b] = velSpan(vels);
    expect(a).toBeGreaterThan(0.45);
    expect(b).toBeLessThan(0.85);
  });
  it('has a default for an empty line', () => expect(velSpan([])).toEqual([0.25, 1]));
});

describe('normalizeVel', () => {
  it('maps the span onto the range, keeping the shape', () => {
    expect(normalizeVel(0.5, [0.5, 0.9], [0.4, 0.8])).toBeCloseTo(0.4);
    expect(normalizeVel(0.7, [0.5, 0.9], [0.4, 0.8])).toBeCloseTo(0.6);
    expect(normalizeVel(0.9, [0.5, 0.9], [0.4, 0.8])).toBeCloseTo(0.8);
  });
  it('clamps what lies outside the span', () => {
    expect(normalizeVel(0.1, [0.5, 0.9], [0.4, 0.8])).toBeCloseTo(0.4);
    expect(normalizeVel(1, [0.5, 0.9], [0.4, 0.8])).toBeCloseTo(0.8);
  });
  it('a range of one level flattens everything to it', () => {
    expect(normalizeVel(0.3, [0.2, 0.9], [0.6, 0.6])).toBeCloseTo(0.6);
    expect(normalizeVel(0.9, [0.2, 0.9], [0.6, 0.6])).toBeCloseTo(0.6);
  });
  it('a flat span lands mid-range', () => expect(normalizeVel(0.7, [0.7, 0.7], [0.4, 0.8])).toBeCloseTo(0.6));
});
