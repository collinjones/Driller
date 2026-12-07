import { describe, expect, it } from 'vitest';
import { icon, iconNames } from './icons';

describe('icons', () => {
  it('draws every icon as a 16×16 svg in currentColor', () => {
    for (const name of iconNames) {
      const s = icon(name);
      if (s.startsWith('<span')) continue; // a word, set in the font (below)
      expect(s).toMatch(/^<svg class="ico" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">.+<\/svg>$/);
      expect(s).not.toMatch(/fill="#|stroke="#/); // colours come from CSS
    }
  });

  it('sets the A/B forms icon as text in the font', () => {
    expect(icon('ab')).toBe('<span class="ico ico-text" aria-hidden="true">A/B</span>');
  });
});
