import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { StopGoTempoMap } from './tempoMap';
import { createVoicingGrader, type VoicingEvent } from './voicingGrader';
import { LH_RANGE } from './voicings';

/** A map at 60 bpm (1 beat = 1 s) starting at t=0, with a clock we move by hand and no lead. */
function setup(lead = 0) {
  const clock = { t: 0 };
  const map = new StopGoTempoMap(0, 60, () => clock.t, lead);
  return { clock, map };
}

describe('StopGoTempoMap', () => {
  it('runs at tempo until it reaches a hold, then stays on that beat', () => {
    const { map } = setup();
    map.hold(4);
    expect(map.timeToBeat(-2)).toBe(-2); // count-in
    expect(map.timeToBeat(3)).toBe(3);
    expect(map.timeToBeat(4)).toBe(4);
    expect(map.timeToBeat(9)).toBe(4);
    expect(map.stoppedAt(3.9)).toBe(false);
    expect(map.stoppedAt(4)).toBe(true);
    expect(map.beatToTime(2)).toBe(2);
  });

  it('goes on from the release, at the same tempo, keeping the pause in the past', () => {
    const { clock, map } = setup(0.1);
    map.hold(4);
    clock.t = 10;
    expect(map.beatToTime(5)).toBeCloseTo(11.1); // provisional: as if released now
    map.release();
    expect(map.beatToTime(4)).toBeCloseTo(10.1);
    expect(map.beatToTime(6)).toBeCloseTo(12.1);
    expect(map.timeToBeat(7)).toBe(4); // during the pause
    expect(map.timeToBeat(11.1)).toBeCloseTo(5);
    expect(map.beatToTime(3)).toBe(3); // before the pause: unchanged
    expect(map.stoppedAt(20)).toBe(false);
  });

  it('never stops when released before the clock gets there', () => {
    const { clock, map } = setup(0.1);
    map.hold(4);
    clock.t = 3;
    map.release();
    expect(map.beatToTime(4)).toBe(4);
    expect(map.timeToBeat(6)).toBe(6);
  });

  it('chains stops', () => {
    const { clock, map } = setup();
    map.hold(0);
    clock.t = 2; map.release(); // beat 0 at t=2
    map.hold(4);
    clock.t = 9; map.release(); // beat 4 at t=9 (stopped from t=6)
    expect(map.timeToBeat(1)).toBe(0);
    expect(map.timeToBeat(5)).toBe(3);
    expect(map.timeToBeat(7)).toBe(4);
    expect(map.beatToTime(5)).toBe(10);
    expect(() => map.hold(2)).toThrow();
  });
});

describe('voicing grader, stop & go', () => {
  const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
  const make = () => {
    const { clock, map } = setup();
    return { clock, map, g: createVoicingGrader({ chart, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE, stopGo: true }) };
  };
  /** Strike a voicing at `time` (moving the map's clock along with it); returns the graded events. */
  function strike({ g, clock }: ReturnType<typeof make>, notes: number[], time: number, releaseFirst: number[] = []): VoicingEvent[] {
    clock.t = time;
    releaseFirst.forEach((n) => g.noteOff(n));
    const out: VoicingEvent[] = [];
    notes.forEach((n, i) => out.push(...g.noteOn(n, time + i * 0.01)));
    out.push(...g.tick(time + 0.2));
    return out;
  }

  it('stops where the chord changes, not on the second bar of a held chord', () => {
    const { g } = make();
    expect(g.nextStop(null)?.startBeat).toBe(0);
    expect(g.nextStop(0)?.chord.sym).toBe('G7');
    expect(g.nextStop(1)?.chord.sym).toBe('Cmaj7');
    expect(g.nextStop(2)).toBeNull();
  });

  it('a chart of one chord looping forever has nowhere to stop', () => {
    const one = parseChartText('| C7 | C7 |');
    const { map } = setup();
    const g = createVoicingGrader({ chart: one, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE, choruses: Infinity });
    expect(g.nextStop(0)).toBeNull();
  });

  it('a voicing struck while stopped belongs to the chord waited at; only a valid one releases', () => {
    const m = make();
    const { clock, map, g } = m;
    map.hold(0); clock.t = 1; map.release(); // Dm7 at t=1
    map.hold(4); // wait at G7 (from t=5)
    expect(only(strike(m, [53, 57, 60, 64], 1))).toMatchObject({ verdict: 'good', change: { c: 0 } });
    clock.t = 20;
    expect(g.tick(20)).toEqual([]); // G7 is not over while the clock waits
    const wrong = only(strike(m, [55, 59, 62, 65], 20, [53, 57, 60, 64])); // G B D F: has the root
    expect(wrong).toMatchObject({ change: { c: 1 }, first: true });
    expect(g.releases(wrong)).toBe(false);
    expect(g.hintFor(21).chord.sym).toBe('G7'); // still on G7: it hasn't been voiced
    const right = only(strike(m, [53, 57, 59, 64], 22, [55, 59, 62, 65]));
    expect(right).toMatchObject({ change: { c: 1 }, first: false, check: { ok: true } });
    expect(g.releases(right)).toBe(true);
    expect(g.hintFor(22.3).chord.sym).toBe('Cmaj7');
  });
});

function only(evs: VoicingEvent[]): VoicingEvent { expect(evs).toHaveLength(1); return evs[0]; }
