import { describe, expect, it } from 'vitest';
import { addTap, TAP_KEEP, tapBpm } from './tapTempo';

const tapAll = (times: number[]) => times.reduce<number[]>((acc, t) => addTap(acc, t), []);

describe('tap tempo', () => {
  it('needs two taps', () => {
    expect(tapBpm([])).toBeNull();
    expect(tapBpm([1000])).toBeNull();
  });

  it('reads steady taps', () => {
    expect(tapBpm(tapAll([0, 500, 1000, 1500]))).toBe(120);
    expect(tapBpm(tapAll([0, 600, 1200]))).toBe(100);
  });

  it('averages out one sloppy tap and rounds to the slider step', () => {
    expect(tapBpm(tapAll([0, 480, 1010, 1500]))).toBe(120);
    expect(tapBpm(tapAll([0, 455]))).toBe(132); // 131.9
  });

  it('clamps to the slider range', () => {
    expect(tapBpm(tapAll([0, 100]))).toBe(260);
    expect(tapBpm(tapAll([0, 1900]), 40, 260)).toBe(40); // 31.6
  });

  it('starts over after a pause, and keeps only recent taps', () => {
    expect(tapAll([0, 500, 1000, 4000])).toEqual([4000]);
    expect(tapAll([0, 500, 400])).toEqual([400]);
    const many = tapAll(Array.from({ length: 20 }, (_, i) => i * 500));
    expect(many).toHaveLength(TAP_KEEP);
    expect(many[0]).toBe(12 * 500);
  });
});
