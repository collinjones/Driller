// Starting mid-chart (a chord clicked on the chart): nothing before the start beat is graded.
import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { createGrader } from './grader';
import { createRunGrader } from './runGrader';
import { chartScales } from './scales';
import { ConstantTempoMap, PausableTempoMap } from './tempoMap';
import { createVoicingGrader } from './voicingGrader';
import { LH_RANGE } from './voicings';

const C251 = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
const map = new ConstantTempoMap(0, 60); // a beat is a second

describe('starting from a chord', () => {
  it('line grader: slots before the start are never missed', () => {
    const g = createGrader({ chart: C251, exerciseId: 'guide-half', tempoMap: map, tolerance: 0.1, startBeat: 8 });
    const misses = g.tick(1e9);
    expect(misses.map((m) => m.kind === 'missed' && m.slot.beat)).toEqual([8, 10, 12, 14]);
    expect(g.stats.slots).toBe(4);
    expect(g.done()).toBe(true);
    expect(g.noteOn(65, 0)).toBeNull(); // before the start: not graded
  });

  it('voicing grader: changes before the start are never missed; Stop & go waits first at the start', () => {
    const g = createVoicingGrader({ chart: C251, drillId: 'lh-rootless-4', tempoMap: map, range: LH_RANGE, startBeat: 4 });
    expect(g.nextStop(null)?.startBeat).toBe(4);
    const evs = g.tick(1e9);
    expect(evs.map((e) => e.kind === 'voicingHeld' || e.kind === 'voicingMissed' ? e.change.startBeat : -1)).toEqual([4, 8, 12]);
    expect(g.stats.changes).toBe(3);
  });

  it('run grader: starts resolving at the start beat', () => {
    const g = createRunGrader({
      chart: C251, drillId: 'run-scale', tempoMap: map, scales: chartScales(C251), lo: 60, hi: 84, turn: 'change', start: 1,
      step: 1, swing: 0.5, tolerance: 0.1, startBeat: 12,
    });
    expect(g.tick(1e9).length).toBe(4);
    expect(g.stats.missed).toBe(4);
    expect(g.hintFor(0).chord.sym).toBe('Cmaj7');
  });

  it('a pause during the count-in holds on the start beat', () => {
    const p = new PausableTempoMap(new ConstantTempoMap(0, 60), () => 0, 0, 8);
    expect(p.pause(6.2)).toBe(8);
  });
});
