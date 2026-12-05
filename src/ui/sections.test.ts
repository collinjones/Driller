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

  it('names a feel other than swing, where walking bass doesn\'t apply', () => {
    const s = sectionSummaries(with_({ feel: 'brazilian', walking: true }));
    expect(s.time).toBe('100 bpm · Brazilian · 1 chorus · ±100 ms');
    expect(s.playing).toBe('all notes · targets on');
  });

  it('names stop & go in Comping only', () => {
    expect(sectionSummaries(with_({ mode: 'comping', exercise: 'lh-guide-pairs', stopGo: true })).playing).toBe('B♭2–C5 · reach 9th · targets on · stop & go');
    expect(sectionSummaries(with_({ stopGo: true })).playing).toBe('all notes · targets on');
  });

  it('drops the left-hand range under Two hands', () => {
    const s = sectionSummaries(with_({ mode: 'comping', compHands: 'wide', exercise: 'wide-drop2', suggest: 'smoothest' }));
    expect(s.drill).toMatch(/^Two hands · /);
    expect(s.playing).toBe('smoothest shown');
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
