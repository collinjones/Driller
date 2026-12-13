import { describe, expect, it } from 'vitest';
import { midiInputLabel, sectionFlags, songInfo } from './sections';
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
    expect(sectionFlags(with_({ mode: 'comping' })).auto).toBe(true); // on by default, every tab
    expect(sectionFlags(DEFAULTS).auto).toBe(false); // but Play: no Auto-play (its card holds the band's rhythm)
    expect(sectionFlags(with_({ mode: 'lines', autoLines: true })).auto).toBe(true);
    expect(sectionFlags(with_({ mode: 'lines', autoLines: false, autoPlay: true })).auto).toBe(false); // Comping's switch, not Lines'
  });
  it('lights the reharm switches on Comping only', () => {
    expect(sectionFlags(with_({ mode: 'comping', tension: true, approach: 'off' }))).toMatchObject({ tension: true, approach: false });
    expect(sectionFlags(with_({ mode: 'comping', approach: 'dominant' })).approach).toBe(true);
    expect(sectionFlags(with_({ mode: 'lines', tension: true, approach: 'dominant' }))).toMatchObject({ tension: false, approach: false });
    expect(sectionFlags(with_({ mode: 'comping', domSub: 'tritone' }))).toMatchObject({ sub: true, tension: false });
    expect(sectionFlags(with_({ mode: 'comping', sus: true }))).toMatchObject({ sub: false, tension: true }); // sus is a colour
    expect(sectionFlags(with_({ mode: 'lines', minorIv: true })).sub).toBe(false);
  });
});

describe('midiInputLabel', () => {
  const devs = [{ id: 'a', name: 'Keystation' }, { id: 'b', name: 'IAC Bus' }, { id: 'c', name: 'Roland' }];
  it('names the input picked in Settings', () => expect(midiInputLabel(devs, 'c', 'a')).toBe('Roland'));
  it('else the one last played on', () => expect(midiInputLabel(devs, 'all', 'b')).toBe('IAC Bus'));
  it('else the only one', () => expect(midiInputLabel(devs.slice(0, 1), 'all', null)).toBe('Keystation'));
  it('several, none in use: they are there', () => expect(midiInputLabel(devs, 'all', null)).toBe('Inputs available'));
  it('a pick or a played input that is gone does not count', () => expect(midiInputLabel(devs, 'zz', 'yy')).toBe('Inputs available'));
});
