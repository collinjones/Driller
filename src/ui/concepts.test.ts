import { describe, expect, it } from 'vitest';
import { CONCEPTS } from '../core/concepts';
import { conceptHtml, heardSteps } from './concepts';

describe('concept page', () => {
  it('draws every example as something to press', () => {
    for (const [id, c] of Object.entries(CONCEPTS)) {
      const n = c.parts.reduce((t, p) => t + (p.ex?.length ?? 0), 0);
      expect(conceptHtml(id, c).split('class="cp-ex"').length - 1, id).toBe(n);
    }
  });
  it('plays chords struck and lines a note at a time, one after another', () => {
    const s = heardSteps([{ sym: 'C', notes: 'R 3 5', cap: '', at: 60 }, { sym: 'C', notes: 'R 3', cap: '', at: 60, line: true }]);
    expect(s.map((x) => x.notes)).toEqual([[60, 64, 67], [60], [64]]);
    expect(s.map((x) => x.ex)).toEqual([0, 1, 1]);
    expect(s[1]!.at).toBeGreaterThan(s[0]!.at + s[0]!.ms);
  });
});
