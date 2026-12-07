import { describe, expect, it } from 'vitest';
import { parseRuleModes, ruleModesFor, setRuleMode, setStrictness, strictnessFor } from './settings';

describe('rule modes', () => {
  it('keeps what was set, drops the default and nonsense', () => {
    expect(parseRuleModes({ 'lh-rootless-4': { root: 'free', shape: 'dial', form: 'bogus' }, x: 3 }, false, [])).toEqual({ 'lh-rootless-4': { root: 'free' } });
    expect(parseRuleModes(null, false, [])).toEqual({});
  });
  it('Root OK, from before rule modes, frees the root of the drills in use (where they have one to free)', () => {
    expect(parseRuleModes({}, true, ['lh-rootless-4', 'wide-drop2', 'lh-guide-pairs'])).toEqual({ 'lh-rootless-4': { root: 'free' }, 'wide-drop2': { root: 'free' } });
    // a choice already made stands
    expect(parseRuleModes({ 'lh-rootless-4': { root: 'keep' } }, true, ['lh-rootless-4'])).toEqual({ 'lh-rootless-4': { root: 'keep' } });
  });
  it('set per drill, by its own id', () => {
    const s = { ruleModes: {}, strictness: {} };
    setRuleMode(s, 'lh-rootless-4@loose~shape:free', 'root', 'keep');
    setRuleMode(s, 'lh-rootless-4', 'form', 'free');
    expect(ruleModesFor(s, 'lh-rootless-4')).toEqual({ root: 'keep', form: 'free' });
    setRuleMode(s, 'lh-rootless-4', 'root', 'dial');
    setRuleMode(s, 'lh-rootless-4', 'form', 'dial');
    expect(s.ruleModes).toEqual({}); // all back to the dial: nothing stored
    setStrictness(s, 'lh-shells-3', 'loose');
    expect(strictnessFor(s, 'lh-shells-3@loose')).toBe('loose');
    expect(strictnessFor(s, 'lh-rootless-4')).toBe('strict');
  });
});
