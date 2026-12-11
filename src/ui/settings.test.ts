import { describe, expect, it } from 'vitest';
import { DEFAULT_STITCH_STYLE } from '../core/stitch';
import { sourceRows, whoLabel } from './soloReal';
import { activeDrill, DEFAULTS, runsOn, soloOn, loadSettings, migrateStorage, parseSoloGen, soloGenDue, soloGenOf, soloGenView, soloKept, soloLocked, parseStitchStyle, parseRuleModes, ruleModesFor, setRuleMode, setStrictness, strictnessFor, switchInstrument, type Mode, type Settings } from './settings';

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

describe('instrument', () => {
  it('remembers the tab open on each instrument', () => {
    const s = { instrument: 'piano' as const, instTabs: {}, mode: 'comping' as Mode } as Pick<Settings, 'instrument' | 'instTabs' | 'mode'>;
    switchInstrument(s, 'bass4');
    expect(s).toEqual({ instrument: 'bass4', instTabs: { piano: 'comping' }, mode: 'play' }); // its home: Play
    switchInstrument(s, 'piano');
    expect(s.mode).toBe('comping');
    expect(s.instTabs.bass4).toBe('play');
  });
  it('a stored tab the instrument lacks opens its home', () => {
    const store = new Map<string, string>(); // Node has no localStorage
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    localStorage.setItem('driller-settings', JSON.stringify({ instrument: 'bass5', mode: 'together', instTabs: { bass4: 'comping', piano: 'together', nope: 'lines' } }));
    const s = loadSettings();
    expect(s.instrument).toBe('piano'); // every visit lands on Piano · Play
    expect(s.mode).toBe('play');
    expect(s.instTabs).toEqual({ bass4: 'play', bass5: 'play', piano: 'together' }); // bass5's tab: its home, kept for it
    localStorage.setItem('driller-settings', JSON.stringify({ instrument: 'tuba' }));
    expect(loadSettings().instrument).toBe('piano');
    localStorage.setItem('driller-settings', '{}');
    expect(loadSettings().mode).toBe('play'); // a first visit opens on Play
  });
});

describe('Lines · Invented solo', () => {
  const load = (raw: object) => {
    const store = new Map<string, string>([['driller-settings', JSON.stringify(raw)]]);
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    try { return loadSettings(); } finally { delete (globalThis as { localStorage?: unknown }).localStorage; }
  };

  it('a solo left open under Targets (before it had its own tab) opens on the solo tab', () => {
    const s = load({ mode: 'lines', lineKind: 'targets', lineDrill: 'solo-bebop' });
    expect(s.lineKind).toBe('solo');
    expect(s.lineDrill).toBe('guide-half');
    expect(activeDrill(s)).toBe('solo-bebop');
    expect(load({ lineKind: 'runs', lineDrill: 'solo-bebop' }).lineKind).toBe('runs'); // another tab open: it stays
    expect(load({ lineKind: 'nonsense' }).lineKind).toBe('targets');
  });

  it('Hands together has the same sub-tabs, its own: runs by default, each with its right hand\'s drill', () => {
    const tg = (raw: object) => ({ ...load({ mode: 'together', ...raw }), mode: 'together' as const }); // a load lands on Play: open Together
    const s = tg({});
    expect(s.togetherKind).toBe('runs');
    expect(activeDrill(s)).toBe(s.runDrill);
    expect(activeDrill(tg({ togetherKind: 'targets', togetherLine: 'chord-quarter' }))).toBe('chord-quarter');
    expect(activeDrill(tg({ togetherKind: 'solo' }))).toBe('solo-bebop');
    expect(load({ togetherKind: 'nonsense' as never }).togetherKind).toBe('runs');
    expect(load({ togetherLine: 'run-scale' }).togetherLine).toBe('guide-half'); // a run isn't a targets drill
    // Lines' sub-tab is its own
    const t = tg({ togetherKind: 'solo', lineKind: 'targets' });
    expect(t.lineKind).toBe('targets');
    expect(runsOn(t)).toBe(false);
    expect(soloOn(t)).toBe(true);
    expect(runsOn(tg({}))).toBe(true);
  });

  it('the source and the real bars\' controls, checked', () => {
    expect(load({}).soloSource).toBe('real'); expect(load({ soloSource: 'invented' }).soloSource).toBe('real'); // always real bars now
    const s = load({ soloSource: 'real', soloReal: { favour: ['enclosure', 'bogus'], avoid: ['enclosure', 'grace'], eras: ['BEBOP', 3], players: ['Charlie Parker'], language: 2, run: 3, busy: 0.2, phrase: 40 } });
    expect(s.soloSource).toBe('real');
    expect(s.soloReal).toEqual({ ...DEFAULT_STITCH_STYLE, favour: ['enclosure'], avoid: ['grace'], eras: ['BEBOP'], players: ['Charlie Parker'], run: 3, busy: 0.2 });
    expect(parseStitchStyle(undefined)).toEqual(DEFAULT_STITCH_STYLE);
  });

  it('whose bars and the sources list, in words', () => {
    expect(whoLabel({ eras: [], players: [] })).toBe('Everyone');
    expect(whoLabel({ eras: ['HARDBOP'], players: ['Lee Morgan'] })).toBe('Hard bop, Lee Morgan');
    expect(whoLabel({ eras: ['BEBOP'], players: ['A', 'B'] })).toBe('Bebop + 2');
    const bar = { performer: 'Charlie Parker', title: 'Donna Lee', bar: 18, style: 'BEBOP', rest: false, words: ['enclosure' as const] };
    const piece = { first: 0, last: 0, performer: 'Charlie Parker', title: 'Donna Lee', style: 'BEBOP', src: [18, 18] as [number, number], tr: 0, rest: false, colour: 0 };
    const rows = sourceRows({
      bars: [bar, { ...bar, bar: 19, rest: true, words: [] }, { ...bar, performer: 'Sonny Rollins', title: 'Airegin', bar: 3 }],
      cells: [{ bar: 0 }, { bar: 1 }, { bar: 2 }] as never,
      pieces: [{ ...piece, last: 1, src: [18, 19] }, { ...piece, first: 2, last: 2, performer: 'Sonny Rollins', title: 'Airegin', style: 'HARDBOP', src: [3, 3], colour: 1 }],
    }, 2);
    // a heading per piece, in its colour, with a button to hear it; its bars under it
    expect(rows.match(/class="pc /g)).toHaveLength(2);
    expect(rows).toContain('<div class="pc sc0"><i class="sw"></i><span><b>Charlie Parker</b> – Donna Lee <small>Bebop</small>');
    expect(rows).toContain('data-hear="1"');
    expect(rows).toContain('<span class="n">1·1</span><span>bar 18 <span class="w">Enclosures</span>');
    expect(rows).toContain('<span class="n">1·2</span><span><span class="rest">rest</span>');
    expect(rows.indexOf('Sonny Rollins')).toBeGreaterThan(rows.indexOf('<span class="n">1·2</span>'));
    expect(rows).toContain('<span class="n">2·1</span>');
    const split = sourceRows({ bars: [bar, bar, bar], cells: [{ bar: 0 }, { bar: 0 }, { bar: 1 }] as never, pieces: [{ ...piece, last: 2, src: [18, 20] }] }, 2);
    expect(split).toContain('<span class="n">1a</span>');
  });
});

describe('locked pieces and what a roll kept', () => {
  it('load back as stored, only for the chart they were for', () => {
    const store = new Map<string, string>(); // Node has no localStorage
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) };
    localStorage.setItem('driller-settings', JSON.stringify({
      soloLocks: { sig: 'A', cells: [3, 1, 1, -2, 'x'] },
      soloGen: { ...soloGenOf(structuredClone(DEFAULTS)), fixed: { sig: 'A', cells: [[0, 12, 5], [1, 'x', 0], [2, 13, -7]], stale: [40, -1] } },
    }));
    const s = loadSettings();
    expect(s.soloLocks).toEqual({ sig: 'A', cells: [1, 3] });
    expect(soloLocked(s, 'A')).toEqual([1, 3]);
    expect(soloLocked(s, 'B')).toEqual([]);
    expect(soloKept(s, 'A')).toEqual({ fixed: [[0, 12, 5], [2, 13, -7]], stale: [40] });
    expect(soloKept(s, 'B')).toEqual({ fixed: [], stale: [] });
    // the dice's copy never leaks its kept cells into the settings
    expect('fixed' in soloGenView(s)).toBe(false);
  });
});

describe('the solo is made from the dice\'s copy of its settings', () => {
  const base = (): Settings => { const s = structuredClone(DEFAULTS); s.soloSource = 'invented'; s.soloGen = soloGenOf(s); return s; };
  it('a change lights the dice; the solo is still made from the copy', () => {
    const s = base();
    expect(soloGenDue(s)).toBe(false);
    s.soloMix = { ...s.soloMix, pivot: 1 };
    expect(soloGenDue(s)).toBe(true);
    expect(soloGenView(s).soloMix.pivot).toBe(DEFAULTS.soloMix.pivot);
    s.soloGen = soloGenOf(s); // the dice
    expect(soloGenDue(s)).toBe(false);
    expect(soloGenView(s).soloMix.pivot).toBe(1);
  });
  it('only what the source in use is made from', () => {
    const s = base();
    s.tempo = 200; s.choruses = '4';
    expect(soloGenDue(s)).toBe(false); // an invented solo doesn't depend on the tempo
    s.soloSource = 'real';
    expect(soloGenDue(s)).toBe(true); // real bars do
    const r = base(); r.soloSource = 'real';
    r.soloMix = { ...r.soloMix, enclosure: 0 }; r.soloStyle = 'kelly';
    expect(soloGenDue(r)).toBe(false); // the invented solo's vocabulary
    r.soloReal = { ...r.soloReal, busy: 0.9 };
    expect(soloGenDue(r)).toBe(true);
    expect(soloGenView(r).soloReal.busy).toBe(DEFAULTS.soloReal.busy);
  });
  it('Breaths switch without the dice, on the same seed, and are stored', () => {
    const s = base(); s.soloSource = 'real'; s.soloGen = soloGenOf(s);
    s.soloReal = { ...s.soloReal, breath: 'natural' };
    expect(soloGenDue(s)).toBe(false);
    expect(soloGenView(s).soloReal.breath).toBe('natural');
    expect(soloGenView(s).soloSeed).toBe(s.soloSeed);
    expect(parseStitchStyle({ breath: 'natural' }).breath).toBe('natural');
    expect(parseStitchStyle({ breath: 'loud' }).breath).toBe('classic');
    expect(parseStitchStyle({}).breath).toBe('classic');
  });
  it('Regular and Fit switch without the dice (the same bars); old modes read as the new', () => {
    const s = base(); s.soloSource = 'real';
    expect(s.soloReal.fit).toBe('regular');
    s.soloReal = { ...s.soloReal, fit: 'fit' };
    expect(soloGenDue(s)).toBe(false);
    expect(soloGenView(s).soloReal.fit).toBe('fit');
    s.soloReal = { ...s.soloReal, fit: 'regular' };
    expect(soloGenDue(s)).toBe(false);
    expect(soloGenView(s).soloReal.fit).toBe('regular');
    expect(['off', 'prefer', 'adapt', 'x'].map((fit) => parseStitchStyle({ fit }).fit)).toEqual(['regular', 'regular', 'fit', 'regular']);
  });
  it('Fit: a scale picked after the roll needs no dice (its notes move); Regular lights it', () => {
    const s = base(); s.soloSource = 'real';
    s.scalePicks = { [s.preset]: { 0: 'dorian' } as never };
    expect(soloGenDue(s)).toBe(true);
    s.soloReal = { ...s.soloReal, fit: 'fit' };
    expect(soloGenDue(s)).toBe(false);
    expect(soloGenView(s).scalePicks[s.preset]).toBeUndefined(); // the bars still picked over the scales as rolled
  });
  it('scale picks count on the same chart; another chart reads its own', () => {
    const s = base();
    s.scalePicks = { [s.preset]: { 0: 'dorian' } as never };
    expect(soloGenDue(s)).toBe(true);
    expect(soloGenView(s).scalePicks[s.preset]).toBeUndefined();
    s.preset = 'blues';
    s.scalePicks.blues = { 1: 'mixolydian' } as never;
    expect(soloGenView(s).scalePicks.blues).toEqual({ 1: 'mixolydian' });
  });
  it('a stored copy is checked field by field', () => {
    const s = base();
    expect(parseSoloGen(null, s)).toBeNull();
    const g = parseSoloGen({ soloSeed: -3, soloStyle: 'nobody', soloMix: { enclosure: 2 }, tempo: 140 }, s)!;
    expect(g.soloSeed).toBe(s.soloSeed);
    expect(g.soloStyle).toBe(s.soloStyle);
    expect(g.soloMix.enclosure).toBe(1);
    expect(g.soloMix.pivot).toBe(s.soloMix.pivot);
    expect(g.tempo).toBe(140);
  });
});

describe('the Toolshed keys move to Driller', () => {
  it('copies each stored key once, keeps a newer one, drops the old', () => {
    const m = new Map<string, string>([['toolshed-settings', 'S'], ['toolshed-voicings', 'V'], ['driller-voicings', 'new'], ['other', 'x']]);
    const store = { get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
    migrateStorage(store);
    expect(Object.fromEntries(m)).toEqual({ 'driller-settings': 'S', 'driller-voicings': 'new', other: 'x' });
  });
});
