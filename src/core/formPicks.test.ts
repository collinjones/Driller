import { describe as suite, expect, it } from 'vitest';
import { suggestedVoicings } from './autoComp';
import { parseChartText } from './chart';
import { applyFormPicks, parseFormPicks, pickForm, writtenIndexes } from './formPicks';
import { reharm } from './reharm';
import { checkVoicing, getVoicingDrill, LH_RANGE, rootlessForm, voicingForm } from './voicings';

const LH = { ...LH_RANGE, reach: 14 };
const OFF = { tension: false, alt: 'auto', override: false, at: 'half', which: 'resolving', approach: 'off', loop: false } as const;
const text = '| Dm7 | G7 | Cmaj7 | Cmaj7 |';

suite('form picks', () => {
  it('set, clear and keep only sound entries', () => {
    const p = pickForm({}, 1, 'G7', 'B');
    expect(p).toEqual({ 1: { sym: 'G7', form: 'B' } });
    expect(pickForm(p, 1, 'G7', null)).toEqual({});
    expect(parseFormPicks({ a: { 1: { sym: 'G7', form: 'B' }, x: { sym: 'D', form: 'A' }, 2: { sym: 'C', form: 'C' } }, b: 5 })).toEqual({ a: { 1: { sym: 'G7', form: 'B' } } });
  });
  it('mark the chords, ignoring a pick whose chord has changed', () => {
    const c = parseChartText(text);
    applyFormPicks(c, { 0: { sym: 'Dm7', form: 'B' }, 1: { sym: 'G9', form: 'A' } }, c, c);
    expect(c.segments.map((s) => s.chord.form ?? '-')).toEqual(['B', '-', '-', '-']);
  });
  it('follow the written chord through 13 → alt and a loop', () => {
    const whole = parseChartText(text);
    const c = reharm(parseChartText(text), { ...OFF, tension: true });
    expect(writtenIndexes(c, whole)).toEqual([0, 1, 1, 2, 3]); // G13 and G7alt are both the written G7
    applyFormPicks(c, { 1: { sym: 'G7', form: 'B' } }, whole, whole);
    expect(c.segments.map((s) => s.chord.form ?? '-')).toEqual(['-', 'B', 'B', '-', '-']);
    const loop = parseChartText('| G7 | Cmaj7 |'); // bars 2–3 of the whole chart: segments from 1
    applyFormPicks(loop, { 1: { sym: 'G7', form: 'B' } }, loop, whole, 1);
    expect(loop.segments[0].chord.form).toBe('B');
  });
  it('the plan keeps to a picked form, and grading asks for it', () => {
    const drill = getVoicingDrill('lh-rootless-4');
    const plain = parseChartText(text);
    const free = suggestedVoicings(plain, drill, LH, 'plan');
    const forms = free.map((v, i) => rootlessForm(v, plain.segments[i].chord));
    // flip the G7's form
    const want = forms[1] === 'A' ? 'B' : 'A';
    const c = applyFormPicks(parseChartText(text), { 1: { sym: 'G7', form: want } }, plain, plain);
    const picked = suggestedVoicings(c, drill, LH, 'plan');
    expect(voicingForm(picked[1], c.segments[1].chord, drill)).toBe(want);
    const g = c.segments[1].chord;
    const other = checkVoicing(free[1], g, drill, LH);
    expect(other.ok).toBe(false);
    expect(other.wrongForm).toBe(true);
    expect(checkVoicing(picked[1], g, drill, LH).ok).toBe(true);
  });
  it('a drill without A/B ignores the pick', () => {
    const drill = getVoicingDrill('lh-guide-pairs');
    const plain = parseChartText(text);
    const c = applyFormPicks(parseChartText(text), { 1: { sym: 'G7', form: 'B' } }, plain, plain);
    expect(suggestedVoicings(c, drill, LH, 'plan')).toEqual(suggestedVoicings(plain, drill, LH, 'plan'));
  });
});
