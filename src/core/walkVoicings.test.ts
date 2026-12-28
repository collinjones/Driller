import { describe, expect, it } from 'vitest';
import { createAutoComper, suggestedVoicings } from './autoComp';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { CYCLE_KEYS, presetChartText } from './presets';
import { ConstantTempoMap } from './tempoMap';
import { chartChanges, createVoicingGrader, type VoicingEvent } from './voicingGrader';
import { bendableRules, getVoicingDrill, isWalkStep, walkPositions, WIDE_RANGE, WIDE_RANGE_PRESETS } from './voicings';

const SCALE = getVoicingDrill('wide-so-what-scale'), INV = getVoicingDrill('wide-so-what-inv');
const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const spell = (v: number[]) => v.map((m) => NAMES[m % 12]).join(' ');
const shown = (text: string, d = SCALE, range = WIDE_RANGE) => suggestedVoicings(parseChartText(text), d, range, 'plan');

describe('So What up the scale', () => {
  it('goes up the octave through all seven, back down and one below, over Dm7', () => {
    expect(shown(presetChartText('one-minor', 'D')).map((v) => spell(v).split(' ')[0]).join('')).toBe('DEFGABCDCBAGFEDC');
    expect(shown(presetChartText('one-minor', 'D')).slice(0, 7).map(spell)).toEqual(['D G C F A', 'E A D G B', 'F B E A C', 'G C F B D', 'A D G C E', 'B E A D F', 'C F B E G']);
  });
  it('is the same seven over the major and lydian chords of the scale, starting at the 3rd and the 7th', () => {
    const set = (sym: string) => new Set(walkPositions(parseChord(sym), SCALE, WIDE_RANGE).map((v) => v.join()));
    expect(set('Cmaj7')).toEqual(set('Dm7'));
    expect(set('Fmaj7#11')).toEqual(set('Dm7'));
    expect(spell(shown('Cmaj7')[0]!)).toBe('E A D G B');
    expect(spell(shown('Fmaj7#11')[0]!)).toBe('E A D G B');
  });
  it('turns the chord over through its own five notes', () => {
    expect(shown(presetChartText('one-minor', 'D'), INV).slice(0, 6).map(spell)).toEqual(['D G C F A', 'F A D G C', 'G C F A D', 'A D G C F', 'C F A D G', 'D G C F A']);
  });
  it('steps once a bar in every key and range, passing every shape', () => {
    for (const d of [SCALE, INV]) for (const { range } of WIDE_RANGE_PRESETS) for (const p of ['one-minor', 'one-major', 'one-lydian']) for (const k of CYCLE_KEYS) {
      const c = parseChartText(presetChartText(p, k)), v = suggestedVoicings(c, d, range, 'plan'), chord = c.segments[0]!.chord;
      for (let i = 1; i < v.length; i++) expect(isWalkStep(v[i - 1]!, v[i]!, chord, d, range), `${d.id} ${p} ${k} bar ${i + 1}`).toBe(true);
      expect(new Set(v.map((x) => x[0]! % 12)).size, `${d.id} ${p} ${k}`).toBe(d.walk!(chord));
    }
  });
  it('Auto-play plays what the chart shows, each chorus from home, and the walk has no rules to bend', () => {
    const chart = parseChartText(presetChartText('one-minor', 'D'));
    const comper = createAutoComper({ chart, drill: SCALE, range: WIDE_RANGE, choruses: 2, suggest: 'plan' });
    const v = shown(presetChartText('one-minor', 'D'));
    for (let i = 0; i < 32; i++) expect(comper.at(i * 4 + 0.5)?.notes).toEqual(v[i % 16]);
    expect(bendableRules('wide-so-what-scale')).toEqual([]);
  });
});

describe('grading a walk', () => {
  const chart = parseChartText('Dm7 | % | % | % | Ebm7 | %');
  const run = (bars: (number[] | null)[]) => {
    const map = new ConstantTempoMap(0, 120);
    const g = createVoicingGrader({ chart, drillId: 'wide-so-what-scale', tempoMap: map, range: WIDE_RANGE });
    const out: VoicingEvent[] = [], hints: string[] = [];
    bars.forEach((v, i) => {
      const t = map.beatToTime(i * 4);
      hints.push(spell(g.upcomingFor(t + 0.01, 'plan').best));
      v?.forEach((n) => out.push(...g.noteOn(n, t)));
      out.push(...g.tick(t + 0.5));
      v?.forEach((n) => g.noteOff(n));
    });
    out.push(...g.tick(map.beatToTime(26)));
    return { out, hints, verdicts: out.map((e) => (e.kind === 'voicing' ? e.verdict : e.kind)) };
  };
  const [d, e, f, g4] = shown('Dm7 | % | % | %') as [number[], number[], number[], number[]];
  const eb = shown('Ebm7 | %') as [number[], number[]];
  it('passes home, then one step a bar, up or down', () => {
    expect(run([d, e, f, g4, eb[0], eb[1]]).verdicts).toEqual(Array(6).fill('good'));
    expect(run([d.map((n) => n + 12), null, null, null, eb[0], null]).verdicts[0]).toBe('good'); // home in any octave
    expect(run([g4, f, e, d, eb[1], eb[0]]).verdicts).toEqual(['vl', 'good', 'good', 'good', 'vl', 'good']);
  });
  it('a skipped step or the same chord again is not a step; a bar let ring is missed', () => {
    const r = run([d, f, f, null, eb[0], eb[1]]);
    expect(r.verdicts.slice(0, 3)).toEqual(['good', 'vl', 'vl']);
    expect(r.verdicts).toContain('voicingMissed');
    expect(r.verdicts).not.toContain('voicingHeld');
  });
  it('shows the next step from the voicing really played', () => {
    expect(run([d, e, f, g4, eb[0], eb[1]]).hints.slice(1, 3)).toEqual(['F B E A C', 'G C F B D']);
    const g = createVoicingGrader({ chart, drillId: 'wide-so-what-scale', tempoMap: new ConstantTempoMap(0, 120), range: WIDE_RANGE });
    g4.forEach((n) => g.noteOn(n, 0)); g.tick(0.5); // started on G instead of D: next is an F or A shape
    expect(isWalkStep(g4, g.upcomingFor(0.6).best, parseChord('Dm7'), SCALE, WIDE_RANGE)).toBe(true);
    expect(chartChanges(chart).length).toBe(6);
  });
});

describe('one shape, three chords', () => {
  it('holds still under Am7, Fmaj7 and B♭ lydian', () => {
    const v = shown(presetChartText('so-what-3', 'C'), SCALE);
    expect(v.map((x) => x.join())).toEqual(Array(4).fill(v[0]!.join()));
    expect(spell(v[0]!)).toBe('A D G C E');
  });
});
