import { describe, expect, it } from 'vitest';
import { ChangeableTempoMap, PausableTempoMap } from './tempoMap';

describe('ChangeableTempoMap', () => {
  it('runs at its tempo, the count-in too', () => {
    const m = new ChangeableTempoMap(10, 120);
    expect(m.beatToTime(0)).toBe(10);
    expect(m.beatToTime(4)).toBe(12);
    expect(m.beatToTime(-4)).toBe(8);
    expect(m.timeToBeat(11)).toBe(2);
    expect(m.secondsPerBeatAt(3)).toBe(0.5);
  });

  it('changes tempo from a beat on, the beats before keeping their times', () => {
    const m = new ChangeableTempoMap(0, 120);
    m.setTempo(8, 60); // beat 8 at 4 s, then a second a beat
    expect(m.beatToTime(7)).toBe(3.5);
    expect(m.beatToTime(8)).toBe(4);
    expect(m.beatToTime(10)).toBe(6);
    expect(m.timeToBeat(6)).toBe(10);
    expect(m.timeToBeat(3)).toBe(6);
    expect(m.secondsPerBeatAt(9)).toBe(1);
    m.setTempo(12, 240); // and again
    expect(m.beatToTime(12)).toBe(8);
    expect(m.beatToTime(16)).toBe(9);
    expect(m.timeToBeat(9)).toBe(16);
  });

  it('a change at an earlier beat replaces the later ones', () => {
    const m = new ChangeableTempoMap(0, 120);
    m.setTempo(8, 60);
    m.setTempo(4, 240); // beat 4 at 2 s
    expect(m.beatToTime(8)).toBe(3);
    expect(m.secondsPerBeatAt(9)).toBe(0.25);
  });

  it('keeps a pause\'s shift: a change after the pause plays on from where the band came back in', () => {
    let now = 0;
    const inner = new ChangeableTempoMap(0, 120);
    const m = new PausableTempoMap(inner, () => now, 0);
    now = 1.1; expect(m.pause(now)).toBe(3); // holds on beat 3 (1.5 s)
    now = 5; const at = m.resume(0); // beat 3 at 5 s
    expect(at).toBe(5);
    inner.setTempo(4, 60); // from beat 4: a second a beat
    expect(m.beatToTime(4)).toBeCloseTo(5.5);
    expect(m.beatToTime(6)).toBeCloseTo(7.5);
    expect(m.timeToBeat(7.5)).toBeCloseTo(6);
  });
});

describe('ChangeableTempoMap with a tempo shape', () => {
  it('stretches each beat as the shape has it, round again after its last', () => {
    const m = new ChangeableTempoMap(0, 60, [1.2, 0.8]); // 1 s mean
    expect(m.beatToTime(1)).toBeCloseTo(1.2);
    expect(m.beatToTime(2)).toBeCloseTo(2);
    expect(m.beatToTime(2.5)).toBeCloseTo(2.6);
    expect(m.beatToTime(3.5)).toBeCloseTo(3.6);
    expect(m.secondsPerBeatAt(3.5)).toBeCloseTo(0.8);
    expect(m.beatToTime(-1)).toBeCloseTo(-1.2); // the count-in at the first beat's length
    for (const b of [-2, 0, 0.3, 1, 1.7, 5.25, 11]) expect(m.timeToBeat(m.beatToTime(b))).toBeCloseTo(b, 9);
  });

  it('scales the shape from a change on', () => {
    const m = new ChangeableTempoMap(0, 60, [1.2, 0.8]);
    m.setTempo(2, 120);
    expect(m.beatToTime(2)).toBeCloseTo(2);
    expect(m.beatToTime(3)).toBeCloseTo(2.6);
    expect(m.secondsPerBeatAt(3.5)).toBeCloseTo(0.4);
    expect(m.timeToBeat(2.6)).toBeCloseTo(3, 9);
  });
});
