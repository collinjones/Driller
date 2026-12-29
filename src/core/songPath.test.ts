import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { MODULES, NO_REHARM, whyNotCounted, type RunSetup } from './lessons';
import { PRESETS, presetChartText } from './presets';
import { reharm } from './reharm';
import { EXERCISES } from './exercises';
import { isRunDrill } from './runs';
import { addOwn, emptyProgress, nextStep, parsePaths, recordStep, removeOwn, songKey, songSteps, stepLesson, tickOwn, tickStep } from './songPath';
import { candidateVoicings, drillRange, getVoicingDrill, isVoicingDrill, LH_RANGE, WIDE_RANGE } from './voicings';

const autumn = parseChartText(presetChartText('autumn'));
const step = (id: string, c = autumn) => songSteps(c).find((s) => s.id === id)!;

describe('a song\'s steps', () => {
  it('go from shells to the whole thing', () => {
    expect(songSteps(autumn).map((s) => s.id)).toEqual(['shells', 'guide', 'rootless', 'link', 'altered', 'subs', 'twohand', 'together']);
  });
  it('say where in the tune each falls', () => {
    expect(step('guide').spots[0]).toEqual({ label: 'Cm7 → F7: Bb to A', bars: [1, 9, 21] });
    expect(step('rootless').spots.map((s) => s.label)).toContain('Am7b5 → D7');
    expect(step('altered').spots.find((s) => s.label === 'D7 → Gm7')!.bars).toEqual([6, 14, 18, 26, 30]);
    expect(step('subs').spots.find((s) => s.label === 'D7 becomes Ab7')!.bars).toEqual([6, 14, 18, 26, 30]);
    expect(step('link').spots[0]!.label).toBe('Cm7: C Dorian');
  });
  it('alter a V going home or after its ii, and give any other a #11', () => {
    expect(step('altered').spots.map((s) => s.label)).toContain('Bb7 → Am7b5'); // after Fm7
    expect(step('altered').also).toBeUndefined();
    const s = step('altered', parseChartText('| Dm7 | G7 | Cmaj7 | Db7 | Cmaj7 |'));
    expect([s.spots, s.also!.spots]).toEqual([[{ label: 'G7 → Cmaj7', bars: [2] }], [{ label: 'Db7 → Cmaj7: Db7#11', bars: [4] }]]);
  });
  it('leave out what the tune has no place for', () => {
    const ids = songSteps(parseChartText('| Dm7 | Dm7 | Ebm7 | Dm7 |')).map((s) => s.id);
    expect(ids).toEqual(['shells', 'guide', 'rootless', 'link', 'twohand', 'together']);
  });
  it('count a repeat\'s bars as they are on the page', () => {
    expect(step('altered', parseChartText('|: Dm7 | G7 | Cmaj7 | Cmaj7 :|')).spots).toEqual([{ label: 'G7 → Cmaj7', bars: [2] }]);
  });
  it('are real drills, over every built-in progression, every chord voiced', () => {
    for (const p of PRESETS) {
      const c = parseChartText(presetChartText(p.id));
      for (const s of songSteps(c, { loop: true })) {
        expect(MODULES.some((m) => m.id === s.module), s.id).toBe(true);
        for (const ch of s.choices) {
          const u = ch.setup, id = u.mode === 'comping' ? u.drill : u.lh;
          if (u.mode !== 'comping') expect(!!EXERCISES[u.drill] || isRunDrill(u.drill), u.drill).toBe(true);
          if (!id) continue;
          expect(isVoicingDrill(id), id).toBe(true);
          const d = getVoicingDrill(id), segs = reharm(c, { ...NO_REHARM, ...u.reharm, which: u.tensionWhich, loop: true }).segments;
          segs.forEach((g, i) => expect(candidateVoicings(g.chord, d, drillRange(d, { ...LH_RANGE, reach: 14 }, WIDE_RANGE), segs[(i + 1) % segs.length]!.chord).length, `${id} ${p.id} ${g.sym}`).toBeGreaterThan(0));
        }
      }
    }
  }, 60000);
});

describe('practicing a step', () => {
  const l = stepLesson(step('altered'), undefined, 'saved:x', 32);
  const run = (over: Partial<RunSetup> = {}): RunSetup => ({ ...l.setup, choruses: 1, reharm: { ...NO_REHARM, ...l.setup.reharm }, run: { notes: 'eighths', turn: 'change' }, feel: 'swing', loop: false, fromTop: true, stopGo: false, ...over });
  it('counts over this song in any key, not over another or a loop of it', () => {
    expect(whyNotCounted(l, run({ key: 'Bb' }))).toBeNull();
    expect(whyNotCounted(l, run({ preset: 'blues' }))).toMatch(/other changes/);
    expect(whyNotCounted(l, run({ loop: true }))).toMatch(/part of the changes/);
  });
  it('uses the style picked, and plays a short tune twice', () => {
    expect(stepLesson(step('twohand'), 'sowhat', 'x', 32)).toMatchObject({ title: 'Two-hand voicings: So What', setup: { drill: 'wide-so-what', choruses: '1' } });
    expect(stepLesson(step('twohand'), 'ghost', 'x', 4).setup).toMatchObject({ drill: 'wide-spread', choruses: '2' });
  });
});

describe('progress', () => {
  it('passes at the mark, stays passed, keeps the fastest tempo passed at', () => {
    const s = { id: 'shells', pass: 80 };
    let p = recordStep(emptyProgress(), s, 60, 120);
    expect(p.steps.shells).toEqual({ best: 60, tries: 1, passed: false, tempo: 0 });
    p = recordStep(recordStep(p, s, 90, 80), s, 50, 200);
    expect(p.steps.shells).toEqual({ best: 90, tries: 3, passed: true, tempo: 80 });
    expect(nextStep(songSteps(autumn), p)).toBe('guide');
    expect(tickStep(p, 'shells').steps.shells!.passed).toBe(false);
  });
  it('keeps the player\'s own steps, after the rest', () => {
    let p = addOwn(addOwn(emptyProgress(), 'a', '  bridge in   block chords '), 'b', '  ');
    expect(p.own).toEqual([{ id: 'a', text: 'bridge in block chords', done: false }]);
    for (const s of songSteps(autumn)) p = tickStep(p, s.id);
    expect(nextStep(songSteps(autumn), p)).toBe('a');
    expect(nextStep(songSteps(autumn), tickOwn(p, 'a'))).toBeNull();
    expect(removeOwn(p, 'a').own).toEqual([]);
  });
  it('is kept by song: a scratch chart by its chords', () => {
    expect(songKey('saved:1', 'x')).toBe('saved:1');
    expect(songKey('custom', '| C |  F |')).toBe(songKey('custom', '| C | F |'));
    expect(songKey('custom', '| C | F |')).not.toBe(songKey('custom', '| C | G |'));
  });
  it('survives storage, dropping junk', () => {
    const p = { x: { ...recordStep(addOwn(emptyProgress(), 'a', 'mine'), { id: 'guide', pass: 80 }, 85, 90), picks: { twohand: 'upper' }, at: 'guide' } };
    expect(parsePaths(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parsePaths({ y: { steps: { ghost: {}, shells: 3 }, picks: { twohand: 'no' }, own: [1, { id: 'a' }] } })).toEqual({ y: emptyProgress() });
    expect(parsePaths([1])).toEqual({});
  });
});
