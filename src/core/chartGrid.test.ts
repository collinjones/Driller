import { describe, expect, it } from 'vitest';
import { parseChartText, sliceChart } from './chart';
import { parseChord } from './chords';
import { cellError, gridFromChart, gridToText, QUALITIES, resizeBar, withQuality, withRoot, type GridBar } from './chartGrid';

const durs = (text: string) => parseChartText(text).bars.map((b) => b.segments.map((s) => `${s.sym}:${s.beats}`).join(' '));
const roundTrip = (text: string) => gridToText(gridFromChart(parseChartText(text)));

describe('chord per beat in chart text', () => {
  it('splits a bar evenly without holds, as before', () => {
    expect(durs('| Dm7 G7 | C F G | A B C D |')).toEqual(['Dm7:2 G7:2', 'C:2 F:1 G:1', 'A:1 B:1 C:1 D:1']);
  });
  it('holds a chord a beat for each "/" or "."', () => {
    expect(durs('| C F G / | Dm7 / / G7 | C . F . |')).toEqual(['C:1 F:1 G:2', 'Dm7:3 G7:1', 'C:2 F:2']);
  });
  it('gives the last chord the beats left over', () => {
    expect(durs('| C / F |')).toEqual(['C:2 F:2']);
  });
  it('carries the chord before on from a bar that starts with a hold', () => {
    expect(durs('| Cmaj7 | / / A7 / |')).toEqual(['Cmaj7:4', 'Cmaj7:2 A7:2']);
    expect(() => parseChartText('| / C |')).toThrow(/no chord before/);
  });
  it('rejects more beats than the bar has', () => {
    expect(() => parseChartText('| C / / / / |')).toThrow(/only 4 beats/);
    expect(() => parseChartText('3/4 | C D E F |')).toThrow(/only 3 beats/);
  });
  it('keeps a repeated bar\'s rhythm', () => {
    expect(durs('| C F G / | % |')).toEqual(['C:1 F:1 G:2', 'C:1 F:1 G:2']);
  });
});

describe('time signatures', () => {
  it('changes meter mid-chart, for its bar and the bars after it', () => {
    const c = parseChartText('| C | 3/4 D | E | 5/4 F G | 4/4 A |');
    expect(c.bars.map((b) => b.beats)).toEqual([4, 3, 3, 5, 4]);
    expect(c.totalBeats).toBe(19);
    expect(durs('| 5/4 F G |')).toEqual(['F:3 G:2']);
  });
  it('allows up to 12 beats, x/4 only, and suggests a /4 meter for /8', () => {
    expect(parseChartText('12/4 | C |').bars[0].beats).toBe(12);
    expect(() => parseChartText('13/4 | C |')).toThrow(/1 to 12/);
    expect(() => parseChartText('6/8 | C |')).toThrow(/3\/4/);
  });
});

describe('sliceChart', () => {
  it('takes a run of bars as a chart of their own, durations and meters kept', () => {
    const c = sliceChart(parseChartText('| C | Dm7 / G7 C7 | 3/4 F | % | Bb |'), 1, 3);
    expect(c.bars.map((b) => b.segments.map((s) => `${s.sym}:${s.beats}`).join(' '))).toEqual(['Dm7:2 G7:1 C7:1', 'F:3', 'F:3']);
    expect(c.bars.map((b) => b.repeat)).toEqual([false, false, true]);
    expect(c.totalBeats).toBe(10);
  });
  it('clamps and orders its ends', () => {
    expect(sliceChart(parseChartText('| A | B | C |'), 5, 1).bars.map((b) => b.segments[0].sym)).toEqual(['B', 'C']);
  });
});

describe('chart grid', () => {
  it('reads each chord onto the beat it starts', () => {
    expect(gridFromChart(parseChartText('| Dm7 G7 | 3/4 C |'))).toEqual([
      { beats: 4, cells: ['Dm7', '', 'G7', ''] }, { beats: 3, cells: ['C', '', ''] },
    ]);
  });
  it('writes plain chords where they split evenly, holds where they don\'t', () => {
    const g: GridBar[] = [
      { beats: 4, cells: ['C', '', 'F', 'G'] }, { beats: 4, cells: ['C', 'F', 'G', ''] },
      { beats: 4, cells: ['C', '', '', 'F'] }, { beats: 4, cells: ['', '', 'F', ''] },
    ];
    expect(gridToText(g)).toBe('| C F G | C F G / | C / / F | / / F |');
    expect(gridFromChart(parseChartText(gridToText(g))).map((b) => b.cells.join(','))).toEqual(['C,,F,G', 'C,F,G,', 'C,,,F', 'F,,F,']);
  });
  it('writes meters where they change, % for a repeated bar, and 4 bars a line', () => {
    expect(gridToText([
      { beats: 4, cells: ['C', '', '', ''] }, { beats: 3, cells: ['D', '', ''] }, { beats: 3, cells: ['D', '', ''] },
      { beats: 4, cells: ['E', '', '', ''] }, { beats: 4, cells: ['', '', '', ''] },
    ])).toBe('| C | 3/4 D | % | 4/4 E |\n| / |');
  });
  it('round-trips charts', () => {
    for (const t of ['| Dm7 G7 | Cmaj7 | % | A7 |', '| C / / F | 3/4 G | % | 4/4 C F G / |', '| Bb7 | / / Eb7 E7 |']) {
      expect(durs(roundTrip(t))).toEqual(durs(t));
    }
  });
  it('resizes a bar, padding with holds', () => {
    expect(resizeBar({ beats: 4, cells: ['C', '', 'F', ''] }, 3).cells).toEqual(['C', '', 'F']);
    expect(resizeBar({ beats: 2, cells: ['C', 'F'] }, 4).cells).toEqual(['C', 'F', '', '']);
  });
  it('flags cells it can\'t read', () => {
    const g: GridBar[] = [{ beats: 4, cells: ['', 'Xm7', 'C|', 'G7'] }];
    expect(cellError(g, 0, 0)).toMatch(/first beat/);
    expect(cellError(g, 0, 1)).toMatch(/Can't read/);
    expect(cellError(g, 0, 2)).toMatch(/isn't a chord/);
    expect(cellError(g, 0, 3)).toBeNull();
  });
  it('swaps a root or a quality, keeping the other', () => {
    expect(withRoot('Dm7', 'G')).toBe('Gm7');
    expect(withRoot('', 'Bb')).toBe('Bb');
    expect(withQuality('Ebmaj7', '7alt')).toBe('Eb7alt');
    expect(withQuality('', 'm7')).toBe('Cm7');
  });
  it('offers only qualities the chord parser reads', () => {
    for (const [q] of QUALITIES) expect(() => parseChord('C' + q)).not.toThrow();
  });
});
