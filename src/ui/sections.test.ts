import { describe, expect, it } from 'vitest';
import { sectionFlags, songInfo } from './sections';
import { DEFAULTS, type Settings } from './settings';

const with_ = (o: Partial<Settings>): Settings => ({ ...DEFAULTS, ...o });

describe('songInfo', () => {
  it('names the preset and the key it is played in', () => {
    expect(songInfo(DEFAULTS)).toEqual({ song: 'ii–V–I major (4 bars)', key: 'all keys' });
    expect(songInfo(with_({ key: 'Bb' })).key).toBe('in B♭');
  });
  it('names custom chords by their play key', () => {
    expect(songInfo(with_({ preset: 'custom', customChart: '| Dm7 G7 | Cmaj7 |', customKey: 'default', customPlay: 'default' }))).toEqual({ song: 'Custom chords', key: 'in C' });
  });
});

describe('sectionFlags', () => {
  it('lights Auto-play per tab', () => {
    expect(sectionFlags(DEFAULTS).auto).toBe(false);
    expect(sectionFlags(with_({ mode: 'lines', autoLines: true })).auto).toBe(true);
    expect(sectionFlags(with_({ mode: 'lines', autoPlay: true })).auto).toBe(false); // Comping's switch, not Lines'
  });
  it('lights the reharm switches on Comping only', () => {
    expect(sectionFlags(with_({ mode: 'comping', tension: true, approach: 'off' }))).toMatchObject({ tension: true, approach: false });
    expect(sectionFlags(with_({ mode: 'comping', approach: 'dominant' })).approach).toBe(true);
    expect(sectionFlags(with_({ mode: 'lines', tension: true, approach: 'dominant' }))).toMatchObject({ tension: false, approach: false });
  });
});
