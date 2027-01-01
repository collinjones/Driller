// Drop 2 inversions with the diminished between: the chart (chord, its °7 on beat 3), the walk, and its grading.
import { describe, expect, it } from 'vitest';
import { createAutoComper, suggestedVoicings } from './autoComp';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { CYCLE_KEYS, ONE_CHORDS, presetChartText } from './presets';
import { passingDim, passingDims } from './reharm';
import { ConstantTempoMap } from './tempoMap';
import { chartChanges, createVoicingGrader, type VoicingEvent } from './voicingGrader';
import { getVoicingDrill, isPassingDim, isWalkStep, LH_RANGE, walkPositions, WIDE_RANGE, WIDE_RANGE_PRESETS } from './voicings';

const D = getVoicingDrill('wide-drop2-dim');
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const spell = (v: number[]) => v.map((m) => NAMES[m % 12]).join(' ');
const turns = (text: string) => passingDims(parseChartText(text));

describe('the diminished between inversions', () => {
  it('is on beat 3, a half step under the chord, under a name the app reads', () => {
    const c = turns('| Cm7 | Cm7 |');
    expect(c.segments.map((s) => [s.sym, s.startBeat, s.beats])).toEqual([['Cm7', 0, 2], ['Bdim7', 2, 2], ['Cm7', 4, 2], ['Bdim7', 6, 2]]);
    expect(['Db7', 'Gbmaj7', 'F#m7', 'Bb6', 'E7', 'D#m7'].map((s) => passingDim(parseChord(s)))).toEqual(['Cdim7', 'Fdim7', 'E#dim7', 'Adim7', 'D#dim7', 'Ddim7']);
    for (const k of CYCLE_KEYS) expect(parseChord(passingDim(parseChord(k + '7'))).root.pc).toBe((parseChord(k).root.pc + 11) % 12);
  });
  it('C7: each inversion, B°7 leading to the next', () => {
    const v = suggestedVoicings(turns(presetChartText('one-7')), D, WIDE_RANGE, 'plan').map(spell);
    expect(v.slice(0, 9)).toEqual(['Bb E G C', 'B F Ab D', 'C G Bb E', 'D Ab B F', 'E Bb C G', 'F B D Ab', 'G C E Bb', 'Ab D F B', 'Bb E G C']);
  });
  it('every chord, key and range: by turns, a step at a time, all four inversions', () => {
    for (const k of ONE_CHORDS) for (const key of CYCLE_KEYS) for (const { range } of WIDE_RANGE_PRESETS) {
      const c = turns(presetChartText(k.preset, key)), chord = c.segments[0]!.chord, at = `${key}${k.quality} ${range.lo}`;
      walkPositions(chord, D, range).forEach((v, i, all) => { if (i) expect(isPassingDim(v, chord), at).toBe(!isPassingDim(all[i - 1]!, chord)); });
      const v = suggestedVoicings(c, D, range, 'plan');
      v.forEach((x, i) => {
        expect(isPassingDim(x, chord), `${at} ${i}`).toBe(i % 2 === 1);
        if (i) expect(isWalkStep(v[i - 1]!, x, chord, D, range), `${at} ${i}`).toBe(true);
      });
      expect(new Set(v.filter((_, i) => i % 2 === 0).map((x) => x.at(-1)! % 12)).size, at).toBe(4);
    }
  });
  it('a °7 chart keeps its own notes, though its passing chord shares a name with another chord there', () => {
    const c = turns('| Cdim7 | Cdim7 | Bdim7 | Bdim7 |'), v = suggestedVoicings(c, D, WIDE_RANGE, 'plan');
    chartChanges(c).forEach((ch, i) => expect(isPassingDim(v[i]!, ch.seg.chord)).toBe(ch.passing));
  });
  it('Auto-play plays what the chart shows', () => {
    const c = turns(presetChartText('one-minor', 'D')), v = suggestedVoicings(c, D, WIDE_RANGE, 'plan');
    const comper = createAutoComper({ chart: c, drill: D, range: WIDE_RANGE, choruses: 1, suggest: 'plan' });
    for (let i = 0; i < 32; i++) expect(comper.at(i * 2 + 0.25)?.notes).toEqual(v[i]);
  });
});

describe('grading by turns', () => {
  const chart = turns('Cm7 | % | % | %');
  const v = suggestedVoicings(chart, D, WIDE_RANGE, 'plan');
  const run = (halves: (number[] | null)[], startBeat = 0) => {
    const map = new ConstantTempoMap(0, 60);
    const g = createVoicingGrader({ chart, drillId: D.id, tempoMap: map, range: WIDE_RANGE, startBeat });
    const out: VoicingEvent[] = [];
    halves.forEach((notes, i) => {
      if (!notes) return;
      const t = i * 2 + 0.02;
      for (const n of notes) out.push(...(g.noteOn(n, t) as VoicingEvent[]));
      out.push(...(g.tick(t + 1) as VoicingEvent[]));
      for (const n of notes) g.noteOff(n);
    });
    return out.filter((e) => e.kind === 'voicing').map((e) => (e.kind === 'voicing' ? `${e.verdict}${e.move?.otherKind ? '*' : ''}` : ''));
  };
  it('the walk as shown is right', () => { expect(run(v)).toEqual(Array(8).fill('good')); });
  it('the diminished skipped, then the next inversion: still right', () => {
    expect(run([v[0]!, null, v[2]!, v[3]!, null, v[5]!])).toEqual(['good', 'good', 'good', 'good']);
  });
  it('the chord on the diminished\'s beat is out of turn, and the turns carry on from there', () => {
    expect(run([v[0]!, v[2]!, v[4]!, v[5]!])).toEqual(['good', 'vl*', 'good', 'good']);
    expect(run([v[0]!, v[2]!, v[2]!, v[3]!])[1]).toBe('vl*');
    expect(run([v[0]!, v[1]!, v[3]!])[2]).toBe('vl*');
  });
  it('the same inversion again, or one skipped, is not a step', () => {
    expect(run([v[0]!, v[1]!, v[0]!, v[1]!])).toEqual(['good', 'good', 'good', 'good']); // back down is a step too
    expect(run([v[0]!, v[1]!, v[4]!])[2]).toBe('vl');
  });
  it('started on a diminished, it is asked for and graded there', () => {
    expect(run([null, v[1]!, v[2]!, v[3]!], 2)).toEqual(['good', 'good', 'good']);
    expect(run([null, v[2]!], 2)).toEqual(['vl*']);
  });
});

describe('started partway through', () => {
  const songs = ['251-long', 'autumn', 'modal', 'blues'].map((p) => presetChartText(p));
  const cases: [string, ReturnType<typeof parseChartText>][] = [
    [D.id, turns(presetChartText('one-minor', 'C'))], ['wide-drop2-inv', parseChartText(presetChartText('one-7'))], ['wide-so-what-scale', parseChartText(songs[2]!)],
    ...['wide-drop2', 'wide-shells', 'lh-rootless-4', 'lh-shells-3'].flatMap((id) => songs.map((t): [string, ReturnType<typeof parseChartText>] => [id, parseChartText(t)])),
  ];
  it.each(cases)('%s: the first hint is what the chart shows there', (id, chart) => {
    const drill = getVoicingDrill(id), range = drill.reach === 'wide' ? WIDE_RANGE : LH_RANGE;
    for (const suggest of ['plan', 'smoothest'] as const) {
      const shown = suggestedVoicings(chart, drill, range, suggest);
      chartChanges(chart).forEach((ch, i) => {
        const g = createVoicingGrader({ chart, drillId: id, tempoMap: new ConstantTempoMap(0, 60), range, startBeat: ch.start, choruses: Infinity });
        expect(g.hintFor(ch.start, suggest).best, `${suggest} ${i} ${ch.seg.sym}`).toEqual(shown[i]);
        expect(g.upcomingFor(ch.start, suggest).best, `${suggest} count-in ${i}`).toEqual(shown[i]);
      });
    }
  });
  it('a walk goes on from there, hint by hint, as the chart shows', () => {
    const chart = cases[0]![1], shown = suggestedVoicings(chart, D, WIDE_RANGE, 'plan');
    const g = createVoicingGrader({ chart, drillId: D.id, tempoMap: new ConstantTempoMap(0, 60), range: WIDE_RANGE, startBeat: 10 });
    for (let k = 5; k < 31; k++) {
      expect(g.hintFor(k * 2 + 0.1, 'plan').best, `change ${k}`).toEqual(shown[k]);
      for (const n of shown[k]!) g.noteOn(n, k * 2 + 0.2);
      for (const e of g.tick(k * 2 + 1)) if (e.kind === 'voicing') expect(e.verdict, `change ${k}`).toBe('good');
      for (const n of shown[k]!) g.noteOff(n);
    }
  });
});
