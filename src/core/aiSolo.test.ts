import { describe as suite, expect, it } from 'vitest';
import { learnedChoruses, learnedSoloRequest, soloFromChoruses, type LearnedNote } from './aiSolo';
import { parseChartText } from './chart';

const CHART = parseChartText('| Dm7 G7 | Cmaj7 |');

suite('learned solo', () => {
  it('asks for the chart as bars of chords, choruses capped', () => {
    const r = learnedSoloRequest(CHART, { tempo: 160, choruses: Infinity, seed: 3, lo: 58, hi: 84, feel: 'swing' });
    expect(r.bars).toEqual([
      { beats: 4, chords: [{ sym: 'Dm7', start: 0, beats: 2 }, { sym: 'G7', start: 2, beats: 2 }] },
      { beats: 4, chords: [{ sym: 'Cmaj7', start: 4, beats: 4 }] },
    ]);
    expect(r.choruses).toBe(2);
  });

  it('splits the reply into choruses and loops them as a Solo', () => {
    const notes: LearnedNote[] = [
      { beat: 0, len: 0.5, midi: 62, phrase: 0, onChordTone: true },
      { beat: 0.5, len: 0.5, midi: 64, phrase: 0, end: true },
      { beat: 9, len: 1, midi: 67, phrase: 1, end: true },
    ];
    const made = learnedChoruses(notes, 8, 2);
    expect(made[0].map((n) => n.beat)).toEqual([0, 0.5]);
    expect(made[1]).toEqual([{ beat: 1, len: 1, midi: 67, fig: 'scale', group: 1, end: true }]);
    expect(made[0][0].fig).toBe('target');

    const solo = soloFromChoruses(made, 8);
    expect(solo.chorus(1)[0].beat).toBe(9);
    expect(solo.chorus(2)[0].beat).toBe(16); // past the last chorus it starts again
    expect(solo.note(2).midi).toBe(67);
    expect(solo.firstOf(2)).toBe(3);
    expect(solo.indexAt(8.5)).toBe(1); // before chorus 1's first note: chorus 0's last
    expect(solo.indexAt(9)).toBe(2);
  });
});
