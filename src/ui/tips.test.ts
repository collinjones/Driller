import { describe, expect, it } from 'vitest';
import { tipParts } from './tips';

describe('tipParts', () => {
  it('heads the live text with the tip, or shows whichever there is', () => {
    expect(tipParts('Range', 'Voicings sit here.')).toEqual({ head: 'Range', body: 'Voicings sit here.' });
    expect(tipParts('Timing window', undefined)).toEqual({ head: '', body: 'Timing window' });
    expect(tipParts(undefined, ' Swing feel ')).toEqual({ head: '', body: 'Swing feel' });
    expect(tipParts('', '')).toBeNull(); // e.g. walking bass under swing: nothing more to say
  });
});
