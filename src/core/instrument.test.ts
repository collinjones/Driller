import { describe, expect, it } from 'vitest';
import { getInstrument, hasTool, INSTRUMENTS, isInstrument, toolFor, TOOLS } from './instrument';

describe('instruments', () => {
  it('piano keeps every tool it had, as the app was; Walking is the bass\'s', () => {
    expect(getInstrument('piano').tools).toEqual(TOOLS.filter((t) => t !== 'walking'));
    expect(getInstrument('bass4').tools).toEqual(['play', 'walking', 'monitor']);
    expect(getInstrument('guitar6').tools).toEqual(['play', 'monitor']);
    expect(getInstrument('piano').strings).toEqual([]);
  });
  it('basses and guitar are tuned in 4ths (the guitar\'s B string a 3rd), lowest string first', () => {
    const steps = (id: Parameters<typeof getInstrument>[0]) => getInstrument(id).strings.slice(1).map((m, i) => m - getInstrument(id).strings[i]);
    expect(steps('bass4')).toEqual([5, 5, 5]);
    expect(steps('bass5')).toEqual([5, 5, 5, 5]);
    expect(steps('guitar6')).toEqual([5, 5, 5, 4, 5]);
    expect(getInstrument('bass4').lo).toBe(28); // E1
    expect(getInstrument('bass5').lo).toBe(23); // B0
    expect(getInstrument('guitar6').hi).toBe(64 + 22);
  });
  it('fretted instruments are written an octave up', () => {
    for (const i of INSTRUMENTS) expect(i.writtenUp).toBe(i.family === 'piano' ? 0 : 12);
  });
  it('opens a tool the instrument has, else its home', () => {
    expect(toolFor('piano', 'comping')).toBe('comping');
    expect(toolFor('bass4', 'comping')).toBe('play'); // Play is every instrument's home
    expect(toolFor('bass4', undefined)).toBe('play');
    expect(toolFor('bass4', 'monitor')).toBe('monitor');
    expect(toolFor('guitar6', 'walking')).toBe('play');
    expect(hasTool('bass5', 'together')).toBe(false);
    for (const i of INSTRUMENTS) expect(i.tools.length).toBeGreaterThan(0);
  });
  it('knows its ids', () => {
    expect(isInstrument('bass5')).toBe(true);
    expect(isInstrument('banjo')).toBe(false);
  });
});
