import { describe, expect, it } from 'vitest';
import { sectionSummaries } from './sections';
import { DEFAULTS, type Settings } from './settings';

const with_ = (o: Partial<Settings>): Settings => ({ ...DEFAULTS, ...o });

describe('sectionSummaries', () => {
  it('summarises the Lines defaults', () => {
    const s = sectionSummaries(DEFAULTS);
    expect(s.drill).toBe('Guide tones, half notes');
    expect(s.changes).toBe('ii–V–I major (4 bars) · all keys');
    expect(s.time).toBe('100 bpm · 1 chorus · ±100 ms');
    expect(s.playing).toBe('all notes · targets on');
  });

  it('shows a loop set on this progression only', () => {
    expect(sectionSummaries(with_({ loop: { prog: '251-long', from: 4, to: 7 }, choruses: 'inf' })).time).toBe('100 bpm · loop 5–8 · ∞ choruses · ±100 ms');
    expect(sectionSummaries(with_({ loop: { prog: '251-long', from: 2, to: 2 } })).time).toBe('100 bpm · loop 3 · 1 chorus · ±100 ms');
    expect(sectionSummaries(with_({ loop: { prog: 'blues', from: 4, to: 7 } })).time).toBe('100 bpm · 1 chorus · ±100 ms');
  });

  it('names the key, the split and the walking bass', () => {
    const s = sectionSummaries(with_({ key: 'Bb', split: 60, walking: true, hints: false, choruses: 'inf' }));
    expect(s.changes).toBe('ii–V–I major (4 bars) · in B♭');
    expect(s.time).toBe('100 bpm · ∞ choruses · ±100 ms');
    expect(s.playing).toBe('from C4 · targets off · walking bass');
  });

  it('shows the comping hand, range and reach, and no timing window', () => {
    const s = sectionSummaries(with_({ mode: 'comping', exercise: 'lh-guide-pairs' }));
    expect(s.drill).toMatch(/^Left hand · /);
    expect(s.time).toBe('100 bpm · 1 chorus');
    expect(s.playing).toBe('B♭2–C5 · reach 9th · targets on');
  });

  it('shows both hands for Hands together, with the timing window', () => {
    const s = sectionSummaries(with_({ mode: 'together', exercise: 'run-triads', runDrill: 'run-triads' }));
    expect(s.drill).toBe('Broken triads · LH Guide-tone pairs');
    expect(s.time).toBe('100 bpm · 1 chorus · ±100 ms');
    expect(s.playing).toBe('LH below D4 · RH D4–D6 · 8ths · turn at each chord · start up · targets on');
    expect(s.auto).toBe('off');
    expect(sectionSummaries(with_({ mode: 'together', runDrill: 'run-scale', autoTogether: true })).auto).toBe('on · Charleston');
    expect(sectionSummaries(with_({ mode: 'lines', autoLines: true, autoPlay: false })).auto).toBe('on');
    expect(sectionSummaries(with_({ mode: 'lines', autoLines: true, autoOctave: true })).auto).toBe('on · 8va');
    expect(sectionSummaries(with_({ mode: 'together', runDrill: 'run-scale', autoTogether: true, autoOctave: true })).auto).toBe('on · Charleston · 8va');
    expect(sectionSummaries(with_({ mode: 'lines', autoOctave: true })).auto).toBe('off');
    expect(sectionSummaries(with_({ mode: 'lines', autoPlay: true })).auto).toBe('off'); // each tab has its own
  });

  it('shows the Monitor key, mode and switches', () => {
    expect(sectionSummaries(with_({ monKey: -1, monHold: true, monRootless: false })).monitor).toBe('no key · hold');
    expect(sectionSummaries(with_({ monKey: 2, monMode: 'major', monHold: false, monRootless: true })).monitor).toBe('D major · rootless');
  });

  it('shows the right hand alone for Lines · Runs', () => {
    const s = sectionSummaries(with_({ mode: 'lines', lineKind: 'runs', lineRun: 'run-sevenths', exercise: 'run-sevenths', runNotes: 'quarters', runTurn: 'edges' }));
    expect(s.drill).toBe('Runs · Broken 7th chords');
    expect(s.time).toBe('100 bpm · 1 chorus · ±100 ms');
    expect(s.playing).toBe('RH D4–D6 · quarters · turn at the edges · start up · targets on');
    expect(sectionSummaries(with_({ mode: 'lines', lineKind: 'targets', lineRun: 'run-sevenths' })).drill).toBe('Guide tones, half notes');
  });

  it('names a feel other than swing, where walking bass doesn\'t apply', () => {
    const s = sectionSummaries(with_({ feel: 'brazilian', walking: true }));
    expect(s.time).toBe('100 bpm · Brazilian · 1 chorus · ±100 ms');
    expect(s.playing).toBe('all notes · targets on');
  });

  it('sums up the 13 → alt card', () => {
    expect(sectionSummaries(DEFAULTS).tension).toBe('off');
    expect(sectionSummaries(with_({ mode: 'comping', tension: true })).tension).toBe('on · Alt');
    expect(sectionSummaries(with_({ mode: 'comping', tension: true, tensionAlt: 's9b13', tensionAt: 'last2', tensionWhich: 'all' })).tension).toBe('on · ♯9♭13 · last 2 beats · every V');
    expect(sectionSummaries(with_({ mode: 'comping', tension: true })).playing).not.toContain('13 → alt');
  });

  it('names stop & go in Comping only', () => {
    expect(sectionSummaries(with_({ mode: 'comping', exercise: 'lh-guide-pairs', stopGo: true })).playing).toBe('B♭2–C5 · reach 9th · targets on · stop & go');
    expect(sectionSummaries(with_({ stopGo: true })).playing).toBe('all notes · targets on');
  });

  it('sums up auto-play in Comping, where it turns stop & go off', () => {
    const on = sectionSummaries(with_({ mode: 'comping', exercise: 'lh-guide-pairs', stopGo: true, autoPlay: true, autoRhythm: 'reverse' }));
    expect(on.auto).toBe('on · Reverse Charleston');
    expect(on.playing).toBe('B♭2–C5 · reach 9th · targets on');
    expect(sectionSummaries(with_({ mode: 'comping', exercise: 'lh-guide-pairs' })).auto).toBe('off');
    expect(sectionSummaries(with_({ autoPlay: true })).auto).toBe('off'); // Comping's switch, not Lines'
  });

  it('names the player\'s own rhythm (the default if it was deleted)', () => {
    const mine = [{ id: 'r1', name: 'Red Garland', bars: [[1, 0, 0, 2, 0, 0, 0, 0] as (0 | 1 | 2)[]] }];
    const s = with_({ mode: 'comping', exercise: 'lh-guide-pairs', autoPlay: true, autoRhythm: 'custom:r1' });
    expect(sectionSummaries(s, [], mine).auto).toBe('on · Red Garland');
    expect(sectionSummaries(s, [], []).auto).toBe('on · Charleston');
  });

  it('shows the two-hand range, not the left-hand one, under Two hands', () => {
    const s = sectionSummaries(with_({ mode: 'comping', compHands: 'wide', exercise: 'wide-drop2', suggest: 'smoothest' }));
    expect(s.drill).toMatch(/^Two hands · /);
    expect(s.playing).toBe('A2–C6 · smoothest shown');
  });

  it('calls a typed-in chart custom, with its key', () => {
    expect(sectionSummaries(with_({ preset: 'custom', customChart: '| Gm7 C7 | Fmaj7 |' })).changes).toBe('Custom chords · in F');
    expect(sectionSummaries(with_({ preset: 'custom', customChart: '| Fmaj7 |', customKey: 'Dm', customPlay: 'Bb' })).changes).toBe('Custom chords · in B♭m');
    expect(sectionSummaries(with_({ preset: 'custom', customPlay: 'all' })).changes).toBe('Custom chords · all keys');
  });

  it('names a saved progression in its own key, not the built-ins\' key', () => {
    const saved = [{ id: 'k1', name: 'Bird blues', text: '| F7 |', key: 'F' }, { id: 'k2', name: 'Moved', text: '| F7 |', key: 'F', play: 'Ab' }];
    expect(sectionSummaries(with_({ preset: 'saved:k1', key: 'Bb' }), saved).changes).toBe('Bird blues · in F');
    expect(sectionSummaries(with_({ preset: 'saved:k2' }), saved).changes).toBe('Moved · in A♭');
    expect(sectionSummaries(with_({ preset: 'saved:gone' }), saved).changes).toBe('Custom chords · in C');
  });
});
