import { describe, expect, it } from 'vitest';
import { barGroups, parseChartText } from './chart';

const shape = (text: string) => barGroups(parseChartText(text)).map((g) => ({
  bars: g.bars.map((b) => b.index),
  labels: g.labels.map((l) => `${l.sym}:${l.beats}`).join(' '),
}));

describe('barGroups', () => {
  it('marks bars written as %', () => {
    expect(parseChartText('| C7 | % | F7 |').bars.map((b) => b.repeat)).toEqual([false, true, false]);
  });

  it('joins a repeated bar to the bar before it, as one held chord', () => {
    expect(shape('| Dm7 G7 | Cmaj7 | % |')).toEqual([
      { bars: [0], labels: 'Dm7:2 G7:2' },
      { bars: [1, 2], labels: 'Cmaj7:8' },
    ]);
  });

  it('chains several repeats, and keeps two-chord bars as written', () => {
    expect(shape('| C7 | % | % | % | Dm7 G7 | % |')).toEqual([
      { bars: [0, 1, 2, 3], labels: 'C7:16' },
      { bars: [4, 5], labels: 'Dm7:2 G7:2 Dm7:2 G7:2' },
    ]);
  });

  it('never crosses a row', () => {
    expect(shape('| C7 | F7 | Bb7 | Eb7 | % |').map((g) => g.bars)).toEqual([[0], [1], [2], [3], [4]]);
    expect(shape('| A | B | C | D | E | % |').map((g) => g.bars)).toEqual([[0], [1], [2], [3], [4, 5]]);
  });

  it('leaves a chart without repeats one bar per tile', () => {
    expect(shape('| Dm7 | G7 | Cmaj7 | Cmaj7 |').map((g) => g.bars.length)).toEqual([1, 1, 1, 1]);
  });
});
