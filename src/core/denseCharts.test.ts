import { describe, expect, it } from 'vitest';
import { createAutoComper } from './autoComp';
import { createAutoLines, createAutoSolo } from './autoLine';
import { backingEvents } from './backing';
import { parseChartText } from './chart';
import { reharm } from './reharm';
import { chartScales } from './scales';
import { ALL_DEVICES } from './licks';
import { createSolo } from './solo';
import { ConstantTempoMap } from './tempoMap';
import { createVoicingGrader, type VoicingEvent } from './voicingGrader';
import { getVoicingDrill, LH_RANGE } from './voicings';
import { chordStops } from './stepper';

const TEXTS = [
  '| Dm7 G7 C7 F7 | Bbmaj7 / Eb7 / | 3/4 Am7b5 D7alt / | Gm7 | 5/4 Cm7 / / F7 / | 4/4 Bbmaj7 Ebmaj7 Am7b5 D7 | / / Gm7 / |',
  '3/4 | Cmaj7 | Dm7 G7 / | 2/4 Em7 A7 | 7/4 Dm7 / / G7 / C6 / |',
];

describe('dense and odd-meter charts', () => {
  for (const text of TEXTS) {
    const chart = parseChartText(text);
    it(`backing, reharm, stepper: ${text.slice(0, 30)}`, () => {
      for (const feel of ['swing', 'brazilian'] as const) for (const walking of [true, false]) {
        const ev = backingEvents(chart, -4, chart.totalBeats * 2, { walking, countInBeats: 4, endBeat: chart.totalBeats * 2, feel });
        expect(ev.every((e) => Number.isFinite(e.beat) && e.dur > 0)).toBe(true);
      }
      for (const approach of ['off', 'above', 'below', 'dominant'] as const) {
        const r = reharm(chart, { tension: true, approach, loop: true });
        expect(r.totalBeats).toBe(chart.totalBeats);
      }
      expect(chordStops(chart).length).toBeGreaterThan(3);
    });
    it(`auto-comp grades good: ${text.slice(0, 30)}`, () => {
      const map = new ConstantTempoMap(0, 60);
      for (const drillId of ['lh-rootless-4', 'lh-guide-pairs', 'lh-shells-3']) {
        const auto = createAutoComper({ chart, drill: getVoicingDrill(drillId), range: LH_RANGE, choruses: 2, suggest: 'plan' });
        const g = createVoicingGrader({ chart, drillId, tempoMap: map, range: LH_RANGE, choruses: 2 });
        const events: VoicingEvent[] = [];
        for (const v of auto.between(0, chart.totalBeats * 2)) {
          const t = map.beatToTime(v.beat);
          v.notes.forEach((n) => events.push(...g.noteOn(n, t)));
          events.push(...g.tick(t + 0.2));
          v.notes.forEach((n) => g.noteOff(n));
        }
        events.push(...g.tick(1e6));
        const bad = events.filter((e) => (e.kind === 'voicing' && e.verdict !== 'good') || e.kind === 'voicingMissed');
        expect(bad, drillId).toEqual([]);
      }
    });
    it(`lines and solo: ${text.slice(0, 30)}`, () => {
      for (const exerciseId of ['guide-half', 'guide-quarter', 'chord-quarter']) {
        const l = createAutoLines({ chart, exerciseId, choruses: 2 });
        expect(l.between(0, chart.totalBeats * 2).length).toBeGreaterThan(0);
      }
      const solo = createSolo({ chart, scales: chartScales(chart), devices: ALL_DEVICES, seed: 3, lo: 58, hi: 84 });
      const a = createAutoSolo(solo, chart, 2, 2 / 3);
      expect(a.between(0, chart.totalBeats * 2).length).toBeGreaterThan(10);
    });
  }
});
