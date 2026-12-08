import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { chordStops, stepFrom, stepLine } from './stepper';

describe('chord stepper', () => {
  it('one stop per change: a chord repeated in the next bar (or a % bar) is a stop of its own, each bar', () => {
    const c = parseChartText('| Dm7 G7 | Cmaj7 | % | Em7 | Em7 | A7 |');
    const stops = chordStops(c);
    expect(stops.map((s) => [s.seg.sym, s.start])).toEqual([['Dm7', 0], ['G7', 2], ['Cmaj7', 4], ['Cmaj7', 8], ['Em7', 12], ['Em7', 16], ['A7', 20]]);
    // each the index into chartChanges (and so into the suggested voicings)
    expect(stops.map((s) => s.change)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('steps wrap round the chart, and start from either end', () => {
    expect(stepFrom(4, null, 1)).toBe(0);
    expect(stepFrom(4, null, -1)).toBe(3);
    expect(stepFrom(4, 3, 1)).toBe(0);
    expect(stepFrom(4, 0, -1)).toBe(3);
    expect(stepFrom(4, 1, 1)).toBe(2);
    expect(stepFrom(0, null, 1)).toBeNull();
  });

  it('a guide-tone line moves to the nearest guide tone at each chord', () => {
    const c = parseChartText('| Dm7 | G7 | Cmaj7 |');
    const stops = chordStops(c);
    // from E4: F4 (Dm7's 3rd), F4 held (G7's 7th), E4 (Cmaj7's 3rd)
    expect(stepLine(stops, (s) => s.seg.chord.guidePcs, 64)).toEqual([65, 65, 64]);
  });
});
