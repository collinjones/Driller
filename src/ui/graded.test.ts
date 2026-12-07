import { describe as suite, expect, it } from 'vitest';
import { bendableRules, drillRange, getVoicingDrill, LH_RANGE, VOICING_DRILLS, WIDE_RANGE, type Range } from '../core/voicings';
import { drillRules } from '../core/voicingRules';
import { gradedBody, gradedRules, gradedStrip, gradedStripHtml, type GradedInput } from './graded';

const LH: Range = { ...LH_RANGE, reach: 14 };
const input = (id: string, over: Partial<GradedInput> = {}): GradedInput => {
  const drill = getVoicingDrill(id);
  const range = drillRange(drill, LH, WIDE_RANGE);
  return { drill, rules: drillRules(drill, range), mine: false, bendable: bendableRules(id), modes: {}, forms: 0, tension: null, approach: null, exceptions: 0, locked: false, strictness: 'strict', ...over };
};
const byId = (i: GradedInput) => Object.fromEntries(gradedRules(i).map((r) => [r.id, r]));

suite('what\'s graded', () => {
  it('lists the drill, the player\'s settings and the app\'s own, each with a tier', () => {
    const r = byId(input('lh-rootless-4'));
    expect(r.notes).toMatchObject({ source: 'drill', tier: 'style', label: 'Notes', text: '4 per voicing', icon: 'notes4' });
    expect(r.hold.text).toBe('3rd + 7th, more on some chords');
    expect(r.range.text).toMatch(/^B♭2–/); // spelled as the sidebar spells it
    expect(r.root).toMatchObject({ source: 'drill', tier: 'pref', label: 'Root', text: 'left out', icon: 'noRoot', mode: 'dial', controls: [{ kind: 'mode', rule: 'root', value: 'dial' }] });
    expect(r.range).toMatchObject({ source: 'yours', tier: 'fixed' });
    expect(r.span).toMatchObject({ source: 'yours', tier: 'fixed', label: 'Hand span', text: 'a 9th' });
    expect(r.mud).toMatchObject({ source: 'auto', tier: 'fixed' });
    expect(r.forms).toBeUndefined(); // no picks: nothing to say
    expect(r.exceptions).toBeUndefined();
  });
  it('a free root (the old Root OK) shows on the root rule, read off the drill as the player has it', () => {
    const r = byId(input('lh-rootless-4~root:free', { modes: { root: 'free' } }));
    expect(r.root.text).not.toBe('no root');
    expect(r.root).toMatchObject({ mode: 'free', controls: [{ kind: 'mode', rule: 'root', value: 'free' }] });
    expect(r.root.detail).toContain('Free: always allowed');
    expect(gradedStripHtml('Rootless', gradedRules(input('lh-rootless-4~shape:free', { modes: { shape: 'free' } })))).toMatch(/class="gs-item t-pref free" data-rule="shapes"[^>]*>.*any inversion/);
  });
  it('each bendable rule has its Dial · Keep · Free switch, the one chosen pressed', () => {
    const html = gradedBody('Rootless', gradedRules(input('lh-rootless-4@loose~shape:keep', { strictness: 'loose', modes: { shape: 'keep' } })), false, 'loose');
    expect([...html.matchAll(/data-mode="(\w+):(\w+)" aria-pressed="true"/g)].map((m) => `${m[1]}:${m[2]}`)).toEqual(['shape:keep', 'root:dial']);
    expect(html).toMatch(/data-rule="shapes"(?![^>]*bends)/); // kept: no dashed edge
  });
  it('the chart\'s own: A/B picks, 13 → alt, approach chords, exceptions', () => {
    const i = input('lh-rootless-4', { forms: 3, tension: { on: true, matters: true, split: 2 }, approach: { id: 'chromatic', added: 4 }, exceptions: 1 });
    const r = byId(i);
    expect(r.forms).toMatchObject({ source: 'chart', label: 'A/B picks', text: '3 chords', controls: [{ action: 'clearForms' }, { kind: 'mode', rule: 'form' }] });
    expect(r.tension.text).toBe('2 dominants split');
    expect(r.approach.text).toBe('chromatic (4 added)');
    expect(r.exceptions).toMatchObject({ source: 'auto', label: 'Exceptions', text: '1 chord stretch the range' });
    expect(gradedStrip('Rootless A/B', gradedRules(i))).toEqual(['Rootless A/B', '4', 'no root', '±2', r.range.text, '9th', '3', 'alt', 'chromatic', '1']);
  });
  it('the strip: each rule an icon in its tier\'s colour, a word or two, its words in the hover', () => {
    const html = gradedStripHtml('Rootless A/B', gradedRules(input('lh-rootless-4', { forms: 2 })));
    expect([...html.matchAll(/class="gs-item t-(\w+)" data-rule="(\w+)"/g)].map((m) => `${m[2]}:${m[1]}`)).toEqual(['notes:style', 'root:pref', 'moves:pref', 'range:fixed', 'span:fixed', 'forms:pref']);
    expect(html.match(/class="ico[ "]/g)!.length).toBe(11); // the drill, six rules, the strictness switch's three, the "more" mark (A/B is a text icon, not an svg)
    expect(html).toMatch(/data-strict="strict" aria-pressed="true"/);
    expect(html).toContain('data-tip="Root: left out. The bass has the root');
  });
  it('each rule\'s picture: no root struck out, the root on the floor when it\'s played', () => {
    expect(byId(input('lh-rootless-4')).root.icon).toBe('noRoot');
    expect(byId(input('lh-shells-3')).root.icon).toBe('root');
  });
  it('strictness: the rules that bend at Flexible are marked, with what bending must save', () => {
    const strict = byId(input('lh-rootless-alt', { forms: 1 }));
    expect(Object.values(strict).some((r) => r.bends)).toBe(false);
    const flex = byId(input('lh-rootless-alt@flexible', { forms: 1, strictness: 'flexible' }));
    expect(Object.values(flex).filter((r) => r.bends).map((r) => r.id)).toEqual(['shapes', 'root', 'dominants', 'forms']);
    expect(flex.root.detail).toContain('broken where that saves 4+ semitones');
    // Root OK on: the root is allowed already, nothing to bend; stacking styles keep their shapes
    expect(byId(input('lh-rootless-4@loose~root:free', { modes: { root: 'free' }, strictness: 'loose' })).root.bends).toBeFalsy();
    expect(byId(input('lh-quartal@loose', { strictness: 'loose' })).shapes.bends).toBeFalsy();
    const html = gradedStripHtml('Rootless', gradedRules(input('lh-rootless-4@loose', { strictness: 'loose' })), 'loose');
    expect(html).toMatch(/class="gs-item t-pref bends" data-rule="root"/);
    expect(html).toMatch(/data-strict="loose" aria-pressed="true"/);
    expect(gradedBody('Rootless', gradedRules(input('lh-rootless-4@loose', { strictness: 'loose' })), false, 'loose')).toContain('breaks at ≥2');
  });
  it('13 → alt on a drill without colours can\'t be switched on', () => {
    const r = byId(input('lh-shells-3', { tension: { on: false, matters: false, split: 0 } }));
    expect(r.tension.controls![0]).toMatchObject({ kind: 'switch', off: expect.any(String) });
    expect(gradedBody('Shells', gradedRules(input('lh-shells-3', { tension: { on: false, matters: false, split: 0 } })), false)).toMatch(/data-set="tension"[^>]*disabled/);
  });
  it('the player\'s own voicing edits its root, not Root OK', () => {
    expect(byId(input('lh-rootless-4', { mine: true, bendable: [] })).root.controls).toEqual([{ kind: 'action', action: 'editVoicing', label: 'Edit your voicing' }]);
  });
  it('two-hand drills have no hand span', () => {
    expect(byId(input('wide-drop2')).span).toBeUndefined();
  });
  it('every built-in drill lists without gaps', () => {
    for (const id of Object.keys(VOICING_DRILLS)) {
      const rules = gradedRules(input(id));
      for (const r of rules) expect(r.text && r.detail, `${id} ${r.id}`).toBeTruthy();
      expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
    }
  });
  it('the dialog groups by source and locks while playing', () => {
    const i = input('lh-rootless-4', { forms: 2, approach: { id: 'off', added: 0 } });
    const html = gradedBody('Rootless A/B', gradedRules(i), true);
    expect([...html.matchAll(/data-src="(\w+)"/g)].map((m) => m[1])).toEqual(['drill', 'yours', 'chart', 'auto']);
    expect(html).toMatch(/data-mode="root:dial"[^>]*disabled/);
    expect(html).toMatch(/data-act="clearForms"[^>]*disabled/);
    expect(html).toContain('Stop to change these');
  });
});
