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

  it('drops the left-hand range under Two hands', () => {
    const s = sectionSummaries(with_({ mode: 'comping', compHands: 'wide', exercise: 'wide-drop2', suggest: 'smoothest' }));
    expect(s.drill).toMatch(/^Two hands · /);
    expect(s.playing).toBe('smoothest shown');
  });

  it('calls a typed-in chart custom', () => {
    expect(sectionSummaries(with_({ preset: 'custom' })).changes).toBe('Custom chords');
  });

  it('names a saved progression, with no key', () => {
    const saved = [{ id: 'k1', name: 'Bird blues', text: '| F7 |' }];
    expect(sectionSummaries(with_({ preset: 'saved:k1', key: 'Bb' }), saved).changes).toBe('Bird blues');
    expect(sectionSummaries(with_({ preset: 'saved:gone' }), saved).changes).toBe('Custom chords');
  });
});
