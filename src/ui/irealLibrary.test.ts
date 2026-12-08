import { describe, expect, it } from 'vitest';
import { sheetBars, sheetHtml } from './irealLibrary';

describe('sheetBars', () => {
  it('reads chart text as bars on a page: repeats, endings, meters, closes', () => {
    expect(sheetBars('|: 4/4 Cmaj7 | [1 Dm7 G7 :| [2 Em7 / A7 / || F6 | %')).toEqual([
      { chords: ['Cmaj7'], start: true, meter: '4/4' },
      { chords: ['Dm7', 'G7'], ending: 1, end: 2 },
      { chords: ['Em7', '/', 'A7', '/'], ending: 2, close: true },
      { chords: ['F6'] },
      { chords: ['%'] },
    ].map((b) => ({ start: undefined, ending: undefined, meter: undefined, ...b })));
  });

  it('a repeat count', () => {
    expect(sheetBars('|: C | G :| x3 F')[1].end).toBe(3);
  });

  it('as HTML: chords pretty, holds dimmed, signs as classes', () => {
    const h = sheetHtml('|: 4/4 Bbmaj7 / | Eb7#11 :| x3');
    expect(h).toContain('irl-start');
    expect(h).toContain('B♭maj7');
    expect(h).toContain('<span class="irl-hold">/</span>');
    expect(h).toContain('×3');
  });
});
