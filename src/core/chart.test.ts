import { describe, expect, it } from 'vitest';
import { barGroups, parseChartText, passBeat } from './chart';
import { backingEvents } from './backing';
import { gridFromChart } from './chartGrid';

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

  it('marks a bar starting on the chord the bar before ended on, but not where a row or section starts', () => {
    const again = (text: string, perRow = 4) => barGroups(parseChartText(text), perRow).map((g) => !!g.again);
    expect(again('| G7 / / C | C | F | C F |')).toEqual([false, true, false, false]);
    expect(again('| G7 / / C | C / F / | F |')).toEqual([false, true, true]);
    expect(again('| G7 / / C | C | C |', 2)).toEqual([false, true, false]);
    expect(again('| G7 / / C |: C | F :|')).toEqual([false, false, false]);
  });
});

describe('half-beat chords ("," holds half a beat)', () => {
  const waltz = parseChartText('3/4 | Cmaj7 , G7 |');
  it('puts the second chord on the 2&', () => {
    expect(waltz.segments.map((s) => [s.sym, s.startBeat, s.beats])).toEqual([['Cmaj7', 0, 1.5], ['G7', 1.5, 1.5]]);
  });
  it('finds the chord sounding at any moment, even between beats', () => {
    expect(waltz.segAt(1.4).sym).toBe('Cmaj7');
    expect(waltz.segAt(1.5).sym).toBe('G7');
    expect(waltz.segAt(2.9).sym).toBe('G7');
    expect(waltz.segAt(3.2).sym).toBe('Cmaj7'); // next chorus
  });
  it('a chord on a half beat fills out its beat, and the last chord takes the rest', () => {
    const c = parseChartText('| C , D E |');
    expect(c.segments.map((s) => [s.sym, s.startBeat, s.beats])).toEqual([['C', 0, 1.5], ['D', 1.5, 0.5], ['E', 2, 2]]);
  });
  it('carries the chord before into a bar that starts on a hold', () => {
    const c = parseChartText('| C | , , F |');
    expect(c.segments.map((s) => [s.sym, s.startBeat, s.beats])).toEqual([['C', 0, 4], ['C', 4, 1], ['F', 5, 3]]);
  });
  it('refuses a bar that runs past its end', () => {
    expect(() => parseChartText('3/4 | C / / , |')).toThrow(/3.5 beats/);
  });
  it('plays the bass and comping of the half-beat chord on its own beat', () => {
    const ev = backingEvents(waltz, 0, 3, { walking: true, countInBeats: 0, endBeat: 3 });
    const at = (inst: string) => ev.filter((e) => e.instrument === inst).map((e) => e.beat);
    expect(at('comp')).toContain(1.5);
    expect(at('bass')).toContain(1.5);
  });
  it('reads into the chart builder as a split beat', () => {
    expect(gridFromChart(waltz)).toEqual([{ beats: 3, cells: ['Cmaj7', '', ''], ands: [null, 'G7', null] }]);
  });
});

describe('repeats and endings', () => {
  const played = (t: string) => parseChartText(t).bars.map((b) => b.segments.map((s) => s.sym).join(' ')).join(' | ');
  const form = (t: string) => parseChartText(t).form!;
  it('plays a repeated section twice, or x times, then moves on', () => {
    expect(played('|: A | B :| C |')).toBe('A | B | A | B | C');
    expect(played('|: A | B :| x3 | C |')).toBe('A | B | A | B | A | B | C');
    expect(played('|: A :|x3 C |')).toBe('A | A | A | C');
    expect(played('| A |: B | C :|| D |')).toBe('A | B | C | B | C | D');
  });
  it('repeats from the start, or from the last repeat, when there is no "|:"', () => {
    expect(played('| A | B :| C | D :|')).toBe('A | B | A | B | C | D | C | D');
  });
  it('plays the first ending, then the second', () => {
    expect(played('|: A | B | [1 C | D :| [2 E | F || G |')).toBe('A | B | C | D | A | B | E | F | G');
    // the last ending runs as long as the first when nothing closes it
    const f = form('|: A | [1 B :| [2 C | D |');
    expect(f.written.map((w) => w.ending ?? '-').join()).toBe('-,1,2,-');
    expect(played('|: A | [1 B :| [2 C | D |')).toBe('A | B | A | C | D');
  });
  it('takes the highest ending up to each time through', () => {
    expect(played('|: A | [1 B :| x3 [3 C |')).toBe('A | B | A | B | A | C');
    expect(played('|: A | [1 B | [2 C :| x3 [3 D ]')).toBe('A | B | A | C | A | D');
  });
  it('maps each played bar to its written bar and time through', () => {
    const f = form('| G |: A | B :| C |');
    expect(f.played.map((p) => `${p.written}:${p.pass}/${p.of}`).join(' ')).toBe('0:1/1 1:1/2 2:1/2 1:2/2 2:2/2 3:1/1');
    expect(f.written.map((w) => [w.first, w.start ?? false, w.end ?? 0])).toEqual([[0, false, 0], [1, true, 0], [2, false, 2], [5, false, 0]]);
    expect(f.played[3].end).toBe(2);
  });
  it('keeps % as the bar written before it, and meters', () => {
    expect(played('|: 3/4 A | % :| 4/4 B |')).toBe('A | A | A | A | B');
    expect(parseChartText('|: 3/4 A | % :| 4/4 B |').bars.map((b) => b.beats).join()).toBe('3,3,3,3,4');
  });
  it('has no form without repeat marks', () => {
    expect(parseChartText('| A | B || C |').form).toBeUndefined();
  });
  it('refuses repeats it can\'t play', () => {
    expect(() => parseChartText('|: A |: B :| :|')).toThrow(/nested/);
    expect(() => parseChartText('|: A | B |')).toThrow(/no ":\|"/);
    expect(() => parseChartText('| A | [2 B |')).toThrow(/isn't next to a repeat/);
    expect(() => parseChartText('|: A :| x1')).toThrow(/2 to 16/);
    expect(() => parseChartText('|: A | [1 B | [3 C :| D |')).toThrow(/never played/);
  });
});

describe('passBeat', () => {
  // played: C7 G7 | C7 G7 | F (bars 0-1 the repeat's 1st time, 2-3 its 2nd, 4 after it)
  const c = parseChartText('|: C7 | G7 :| F |');
  it('reads a drawn bar as the time through in view', () => {
    expect(passBeat(c, 4, -1)).toBe(4); // not started: the 1st time
    expect(passBeat(c, 4, 1)).toBe(4); // in the 1st time
    expect(passBeat(c, 0, 1)).toBe(8); // behind, in the 1st time: its next, the 2nd
    expect(passBeat(c, 4, 2)).toBe(12); // on the 2nd time, ahead
    expect(passBeat(c, 0, 3)).toBe(8); // on the 2nd time, behind
    expect(passBeat(c, 0, 4)).toBe(8); // past the repeat: the last time
    expect(passBeat(c, 16, 0)).toBe(16);
  });
  it('is the identity without repeats', () => {
    expect(passBeat(parseChartText('| C | F |'), 4, 1)).toBe(4);
  });
});
