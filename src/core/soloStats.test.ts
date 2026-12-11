import { describe as suite, expect, it } from 'vitest';
import { cliffsDelta, phrasesByGap, quartiles, selfCoverage, soloFeatures, spearman, type StatNote } from './soloStats';

const C7 = () => [0, '7'] as const;

suite('solo stats', () => {
  it('phrases by the stitcher rule: a gap of 3/4 beat, or 1/4 where a source phrase starts', () => {
    const p = phrasesByGap([
      { beat: 0, dur: 0.5, pitch: 60 }, { beat: 0.5, dur: 0.5, pitch: 62 }, // then a beat's rest
      { beat: 2, dur: 0.25, pitch: 64 }, { beat: 2.5, dur: 0.5, pitch: 65, ps: true }, // a quarter-beat gap, a new phrase
      { beat: 3, dur: 1, pitch: 67 },
    ]);
    expect(p.map((n) => !!n.end)).toEqual([false, true, true, false, true]);
  });

  it('self-coverage: the share of notes inside an n-gram heard twice', () => {
    expect(selfCoverage([1, 2, 1, 2], 2)).toBe(1);
    expect(selfCoverage([1, 2, 3, 4], 2)).toBe(0);
    expect(selfCoverage([1, 2, 9, 1, 2, 8], 2)).toBeCloseTo(4 / 6);
  });

  it('spearman, quartiles, Cliff\'s delta', () => {
    expect(spearman([1, 2, 3, 4])).toBeCloseTo(1);
    expect(spearman([4, 3, 2, 1])).toBeCloseTo(-1);
    expect(quartiles([1, 2, 3, 4, 5])).toEqual([2, 3, 4]);
    expect(cliffsDelta([1, 2], [3, 4])).toBe(1);
    expect(cliffsDelta([1, 2], [1, 2])).toBe(0);
  });

  it('reads phrases, rests, endings and chord tones from a line', () => {
    // over C7, then F: E G A, ending on the "and of 4" (not a C7 tone, but F's 3rd), then C D over F (D: its 6th)
    const notes: StatNote[] = [
      { beat: 2.5, dur: 0.5, pitch: 64 }, { beat: 3, dur: 0.5, pitch: 67 }, { beat: 3.5, dur: 0.5, pitch: 69, end: true },
      { beat: 6, dur: 1, pitch: 60 }, { beat: 7, dur: 1, pitch: 62, end: true },
    ];
    const f = soloFeatures(notes, (b) => (b >= 4 ? [5, 'M'] : C7()));
    expect(f.phraseNotes).toBe(2.5);
    expect(f.restBefore).toBe(2);
    expect(f.andOf4).toBe(0.5);
    expect(f.andOf4Next).toBe(1); // A over F major
    expect(f.ctEnd).toBe(0.5); // A over C7 no, D over F yes
    expect(f.firstPhrase).toBe(3);
    expect(f.lastNoteRoot).toBe(0);
  });
});
