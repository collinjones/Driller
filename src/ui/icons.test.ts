import { describe, expect, it } from 'vitest';
import { icon, iconNames } from './icons';

describe('icons', () => {
  it('draws every icon as a 16×16 svg in currentColor', () => {
    for (const name of iconNames) {
      const s = icon(name);
      expect(s).toMatch(/^<svg class="ico" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">.+<\/svg>$/);
      expect(s).not.toMatch(/fill="#|stroke="#/); // colours come from CSS
    }
  });
});
