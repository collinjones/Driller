import { describe, expect, it } from 'vitest';
import { barHits, rhythmAsGrid } from './compRhythms';
import {
  addRhythm, customId, customValue, parseRhythms, removeRhythm, renameRhythm, setBarCount, toggleStep, type CustomRhythm, type Step,
} from './customRhythms';

const bar = (on: Record<number, Step>): Step[] => Array.from({ length: 8 }, (_, i) => on[i] ?? 0);

describe('custom rhythms', () => {
  it('round-trips ids through picker values', () => {
    expect(customId(customValue('abc'))).toBe('abc');
    expect(customId('charleston')).toBeNull();
  });

  it('cleans what was stored', () => {
    const list = parseRhythms([
      { id: 'a', name: 'Mine', bars: [[2, 0, 0, 1, 9]] },
      { id: 'a', name: 'dup id' },
      { id: 'b', name: 'mine', bars: [] },
      'junk',
    ]);
    expect(list.map((r) => r.name)).toEqual(['Mine', 'mine (2)']);
    expect(list[0].bars).toEqual([bar({ 0: 2, 3: 1 })]);
    expect(list[1].bars).toEqual([bar({})]);
    expect(parseRhythms(null)).toEqual([]);
  });

  it('adds, renames, toggles, doubles and removes', () => {
    let l: CustomRhythm[] = addRhythm([], 'x', 'Comp', [bar({})]);
    l = addRhythm(l, 'y', 'Comp', [bar({})]);
    expect(l.map((r) => r.name)).toEqual(['Comp', 'Comp (2)']);
    l = renameRhythm(l, 'y', '  Anticipations ');
    expect(l.map((r) => r.name)).toEqual(['Anticipations', 'Comp']);
    l = toggleStep(l, 'x', 0, 3);
    expect(l.find((r) => r.id === 'x')!.bars[0][3]).toBe(1);
    l = toggleStep(toggleStep(l, 'x', 0, 3), 'x', 0, 3);
    expect(l.find((r) => r.id === 'x')!.bars[0][3]).toBe(0); // off → stab → held → off
    l = toggleStep(l, 'x', 0, 0);
    l = setBarCount(l, 'x', true);
    expect(l.find((r) => r.id === 'x')!.bars).toEqual([bar({ 0: 1 }), bar({ 0: 1 })]);
    l = setBarCount(l, 'x', false);
    expect(l.find((r) => r.id === 'x')!.bars).toHaveLength(1);
    expect(removeRhythm(l, 'x').map((r) => r.id)).toEqual(['y']);
  });

  it('strikes on its steps: "and"s swung, or straight in a Brazilian feel; held lasts to the next strike', () => {
    const r: CustomRhythm = { id: 'r', name: 'R', bars: [bar({ 0: 1, 3: 2 }), bar({ 7: 2 })] };
    expect(barHits(r, 0, 4)).toEqual([{ at: 0, dur: 0.5, vel: 0.8 }, { at: 1 + 2 / 3, dur: Infinity, vel: 0.9 }]);
    expect(barHits(r, 1, 4, 'brazilian')).toEqual([{ at: 3.5, dur: Infinity, vel: 0.9 }]);
    expect(barHits(r, 2, 4)).toHaveLength(2); // two bars alternate
    expect(barHits(r, 1, 3)).toEqual([]); // a 3/4 bar: what fits
  });

  it('starts from a built-in rhythm as a grid', () => {
    expect(rhythmAsGrid('charleston')).toEqual([bar({ 0: 1, 3: 2 })]);
    expect(rhythmAsGrid('push')).toEqual([bar({ 4: 1, 7: 2 })]);
    expect(rhythmAsGrid('held')).toEqual([bar({ 0: 2 })]);
    expect(rhythmAsGrid('bossa')).toHaveLength(2);
  });
});
