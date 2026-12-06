import { describe as suite, expect, it } from 'vitest';
import { createAutoLines, createAutoRun, type AutoLine } from './autoLine';
import { parseChartText } from './chart';
import { createGrader, type GradeEvent } from './grader';
import { createRunGrader, type RunEvent } from './runGrader';
import { chartScales } from './scales';
import { ConstantTempoMap } from './tempoMap';

const map = new ConstantTempoMap(0, 120);
const C251 = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
const RHYTHM = parseChartText('| Cmaj7 A7 | Dm7 G7 | Em7 A7 | Dm7 G7 |');

/** Feed an auto line to a grader at its own times; return the verdicts. */
function feed<E>(line: AutoLine, end: number, noteOn: (m: number, t: number) => E | null, tick: (t: number) => E[]): E[] {
  const out: E[] = [];
  for (const n of line.between(0, end)) {
    const r = noteOn(n.midi, map.beatToTime(n.beat));
    if (r) out.push(r);
    out.push(...tick(map.beatToTime(n.beat) + 0.01));
  }
  return [...out, ...tick(1e9)];
}
const lineVerdicts = (evs: GradeEvent[]) => evs.map((e) => (e.kind === 'note' ? e.verdict : e.kind));

suite('auto-play lines', () => {
  it('guide tones: the 3rd first, the nearest at each change, alternating within a chord; all graded good', () => {
    for (const [ex, chart] of [['guide-half', C251], ['guide-quarter', RHYTHM], ['guide-half', RHYTHM]] as const) {
      const line = createAutoLines({ chart, exerciseId: ex, choruses: 2 });
      const g = createGrader({ chart, exerciseId: ex, tempoMap: map, tolerance: 0.1, choruses: 2 });
      const evs = feed(line, chart.totalBeats * 2, g.noteOn, g.tick);
      expect(lineVerdicts(evs).every((v) => v === 'good'), `${ex}: ${lineVerdicts(evs)}`).toBe(true);
      expect(g.stats.vlOk).toBe(g.stats.vlChecked);
    }
    const notes = createAutoLines({ chart: C251, exerciseId: 'guide-half', choruses: 1 }).between(0, 16).map((n) => n.midi);
    expect(notes).toEqual([65, 72, 71, 65, 64, 71, 64, 71]); // F C | B F | E B | E B: around G4
  });

  it('keeps above the split', () => {
    const notes = createAutoLines({ chart: RHYTHM, exerciseId: 'guide-quarter', choruses: 1, floor: 72 }).between(0, 32).map((n) => n.midi);
    expect(Math.min(...notes)).toBeGreaterThanOrEqual(72);
    expect(Math.max(...notes)).toBeLessThan(72 + 19);
  });

  it('chord tones: arpeggios, every note a chord tone', () => {
    const line = createAutoLines({ chart: RHYTHM, exerciseId: 'chord-quarter', choruses: 1 });
    const g = createGrader({ chart: RHYTHM, exerciseId: 'chord-quarter', tempoMap: map, tolerance: 0.1 });
    expect(lineVerdicts(feed(line, 32, g.noteOn, g.tick)).every((v) => v === 'good')).toBe(true);
    expect(line.between(0, 4).map((n) => n.midi)).toEqual([60, 64, 67, 69]); // C E, then A7 a step on: G A
  });

  it('notes sound until just before the next; at() finds the one under way', () => {
    const line = createAutoLines({ chart: C251, exerciseId: 'guide-half', choruses: 1 });
    const [a] = line.between(0, 1);
    expect(a.beat).toBe(0);
    expect(a.dur).toBeCloseTo(1.7);
    expect(line.at(1)?.i).toBe(0);
    expect(line.at(1.9)).toBeNull();
    expect(line.between(16, 20)).toEqual([]); // one chorus only
  });
});

suite('auto-play runs (hands together)', () => {
  it('plays the run the grader expects, swung eighths and all', () => {
    for (const drillId of ['run-scale', 'run-triads', 'run-triads-top', 'run-sevenths']) {
      for (const turn of ['change', 'edges'] as const) {
        const opts = { chart: RHYTHM, drillId, scales: chartScales(RHYTHM), lo: 62, hi: 86, turn, start: 1 as const, step: 0.5 as const, swing: 2 / 3, choruses: 2 };
        const line = createAutoRun(opts);
        const g = createRunGrader({ ...opts, tempoMap: map, tolerance: 0.1 });
        const evs = feed<RunEvent>(line, 64, g.noteOn, g.tick);
        expect(evs.length).toBe(64);
        expect(evs.every((e) => e.kind === 'run' && e.verdict === 'good'), `${drillId} ${turn}`).toBe(true);
      }
    }
    const line = createAutoRun({ chart: C251, drillId: 'run-scale', scales: chartScales(C251), lo: 62, hi: 86, turn: 'change', start: 1, step: 0.5, swing: 2 / 3, choruses: 1 });
    expect(line.between(0, 1).map((n) => [n.midi, +n.beat.toFixed(3)])).toEqual([[62, 0], [64, 0.667]]);
  });
});
