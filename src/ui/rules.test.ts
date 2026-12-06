import { describe as suite, expect, it } from 'vitest';
import { parseChord } from '../core/chords';
import { drillRules, ruleExamples } from '../core/voicingRules';
import { getVoicingDrill, LH_RANGE } from '../core/voicings';
import { ruleChips, rulesBody } from './rules';

const range = { ...LH_RANGE, reach: 14 };
const iiVI = ['Dm7', 'G7', 'Cmaj7'].map(parseChord);
const chips = (id: string, ex = 0) => ruleChips(drillRules(getVoicingDrill(id), range), getVoicingDrill(id), ex).map((c) => c.text);

suite('rule chips', () => {
  it('say each rule in a few words', () => {
    expect(chips('lh-rootless-4')).toEqual(['4 notes', 'no root', '≤ 11', 'smooth']);
    expect(chips('lh-shells-2')).toEqual(['2 notes', 'root low', '≤ 14', 'smooth']);
    expect(chips('lh-rootless-alt')).toContain('alt V→I');
  });
  it('warn of the chart\'s exceptions', () => {
    const c = ruleChips(drillRules(getVoicingDrill('lh-shells-3'), range), getVoicingDrill('lh-shells-3'), 1);
    expect(c.at(-1)).toMatchObject({ sec: 'exceptions', text: '1 exception', warn: true });
  });
});

suite('rules dialog', () => {
  it('shows the rules as pictures, a section each, only where there is something to show', () => {
    const d = getVoicingDrill('lh-rootless-4');
    const html = rulesBody(drillRules(d, range), ruleExamples(d, range, iiVI));
    const secs = [...html.matchAll(/data-sec="(\w+)"/g)].map((m) => m[1]);
    expect(secs).toEqual(['shapes', 'moves', 'width', 'mud']);
    expect(html.match(/<svg/g)!.length).toBeGreaterThanOrEqual(8);
    expect(html).toContain('✗');
  });
  it('shows altered dominants and exceptions when they apply', () => {
    const alt = getVoicingDrill('lh-rootless-alt');
    expect(rulesBody(drillRules(alt, range), ruleExamples(alt, range, iiVI))).toContain('data-sec="dominants"');
    const shells = getVoicingDrill('lh-shells-3');
    const d3a4 = { lo: 50, hi: 69, reach: 14 };
    const html = rulesBody(drillRules(shells, d3a4), ruleExamples(shells, d3a4, iiVI));
    expect(html).toContain('data-sec="exceptions"');
    expect(html).toContain('class="w on out"'); // the note outside the range is drawn grey
  });
  it('bracket and name an upper structure\'s triad', () => {
    const d = getVoicingDrill('wide-upper');
    const html = rulesBody(drillRules(d, range), ruleExamples(d, { lo: 45, hi: 84 }, iiVI));
    expect(html).toContain('<span>E♭ triad (♭VI)</span>');
    expect(html).toMatch(/<g class="grp">.*?>C♯m<\/text>/);
  });
});
