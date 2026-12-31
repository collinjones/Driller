import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { parseChord } from './chords';
import { allKeysText, chartKeys, chordDegree, chordRole, chartTextInKey, guessKey, keyName, keyWithTonic, normalizePlay, parseKey, transposeText } from './keys';

describe('keys', () => {
  it('reads key names', () => {
    expect(parseKey('Bb')).toMatchObject({ tonic: { pc: 10 }, minor: false });
    expect(parseKey('F#m')).toMatchObject({ tonic: { pc: 6 }, minor: true });
    expect(parseKey('H')).toBeNull();
    expect(keyName('Gm')).toBe('G minor');
    expect(keyWithTonic(8, true)).toBe('G#m');
    expect(keyWithTonic(-2, false)).toBe('Bb');
  });

  it('names a chord by its degree in the key', () => {
    const deg = (key: string, syms: string) => syms.split(' ').map((s) => chordDegree(parseChord(s), parseKey(key)!.tonic)).join(' ');
    expect(deg('Eb', 'Cm7 Fm7 Bb7 Ebmaj7 Gm7 Dm7b5')).toBe('vi ii V I iii viiø');
    expect(deg('C', 'C#dim7 Db7 F#m7b5 Gb7 G7sus4 A7 C/E')).toBe('#i° bII #ivø bV V VI I');
    expect(deg('Gm', 'Am7b5 D7 Gm6 Bbmaj7 F7')).toBe('iiø V i bIII bVII');
    expect(deg('Gb', 'F#maj7 Abm7 C#7')).toBe('I ii V'); // spelled against the key
    expect(deg('C', 'N.C.')).toBe('');
  });

  it('names secondary dominants and the ii before them', () => {
    const roles = (key: string, text: string, k: 'full' | 'short' | 'own' = 'full') => {
      const c = parseChartText(text);
      return c.segments.map((_, i) => chordRole(c, i, parseKey(key)!)[k]).join(' | ');
    };
    expect(roles('Eb', '| Cm7 | Cm7 | F7 | Fm7 | Bb7 | Ebmaj7 |')).toBe('vi = ii/V | vi = ii/V | V/V | ii | V | I');
    expect(roles('Eb', '| Cm7 | F7 | Fm7 | Bb7 |', 'short')).toBe('ii/V | V/V | ii | V');
    expect(roles('Eb', '| Cm7 | F7 | Fm7 | Bb7 |', 'own')).toBe('vi |  | ii | V'); // its degree in the key, none for one only borrowed
    expect(roles('Eb', '| Cm7 | Fm7 | Bb7 | Ebmaj7 |')).toBe('vi | ii | V | I');
    expect(roles('C', '| Gm7 C7 | Fmaj7 | Bm7b5 E7 | Am7 | Em7 A7 | Dm7 Db7 | Cmaj7 |'))
      .toBe('ii/IV | V/IV | IV | viiø = iiø/vi | V/vi | vi | iii = ii/ii | V/ii | ii | bII | I');
    expect(roles('F', '| F7 | Bb7 | F7 | Cm7 F7 | Bb7 | F7 | Gm7 C7 |')).toBe('I | IV | I | ii/IV | V/IV | IV | I | ii | V'); // a blues: the I7 is home
    expect(roles('Gm', '| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 |')).toBe('iv = ii/bIII | V/bIII | bIII | bVI | iiø | V | i');
    expect(roles('C', '| Cmaj7 | N.C. |')).toBe('I | ');
  });

  it('guesses the key from the last chord', () => {
    expect(guessKey('| Gm7 C7 | Fmaj7 |')).toBe('F');
    expect(guessKey('| Am7b5 | D7 | Gm6 |')).toBe('Gm');
    expect(guessKey('| Abm7 |')).toBe('G#m');
    expect(guessKey('| Xyz |')).toBe('C');
  });

  it('transposes by scale degree, spelling for the new key', () => {
    expect(transposeText('| Gm7 C7 | Fmaj7 Db7 |', 'F', 'Bb')).toBe('| Cm7 F7 | Bbmaj7 Gb7 |');
    expect(transposeText('| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 |', 'Gm', 'Em'))
      .toBe('| Am7 | D7 | Gmaj7 | Cmaj7 | F#m7b5 | B7 | Em7 |');
    expect(transposeText('| C6 C#dim7 | Dm7 G7 |', 'C', 'Eb')).toBe('| Eb6 Edim7 | Fm7 Bb7 |');
    expect(transposeText('| C7/E | 3/4 F7 | % |', 'C', 'A')).toBe('| A7/C# | 3/4 D7 | % |');
    expect(transposeText('| F7 |', 'F', 'F')).toBe('| F7 |');
  });

  it('copes with a chart spelled against its key', () => {
    // F# in a chart said to be in Gb: a sharp 7th makes no sense, so it moves as the tonic
    expect(transposeText('| F#maj7 | B7 |', 'Gb', 'Bb')).toBe('| Bbmaj7 | Eb7 |');
    // no double flats in chord roots: bVI in Gb is Ebb, written D
    expect(transposeText('| Abmaj7 | Cmaj7 |', 'C', 'Gb')).toBe('| Dmaj7 | Gbmaj7 |');
  });

  it('runs a chart round the cycle of 4ths from its own key', () => {
    const lines = allKeysText('| Dm7 | G7 | Cmaj7 |', 'C').split('\n');
    expect(lines).toHaveLength(12);
    expect(lines[0]).toBe('| Dm7 | G7 | Cmaj7 |');
    expect(lines[1]).toBe('| Gm7 | C7 | Fmaj7 |');
    expect(lines[11]).toBe('| Am7 | D7 | Gmaj7 |');
    expect(allKeysText('| Gm7 |', 'Gm').split('\n')[1]).toBe('| Cm7 |');
  });

  it('plays a chart as written, in a key, or in all keys', () => {
    const t = '| Gm7 C7 | Fmaj7 |';
    expect(chartTextInKey(t, 'F', 'default')).toBe(t);
    expect(chartTextInKey(t, 'F', 'G')).toBe('| Am7 D7 | Gmaj7 |');
    expect(chartTextInKey(t, 'F', 'all').split('\n')).toHaveLength(12);
  });

  it('tidies the play key to the written mode', () => {
    expect(normalizePlay('Bb', 'Gm')).toBe('Bbm');
    expect(normalizePlay('Abm', 'C')).toBe('Ab');
    expect(normalizePlay(undefined, 'C')).toBe('default');
    expect(normalizePlay('junk', 'C')).toBe('default');
    expect(chartKeys('| Fmaj7 |', undefined, 'all')).toEqual({ written: 'F', play: 'all' });
    expect(chartKeys('| Fmaj7 |', 'Dm', 'G')).toEqual({ written: 'Dm', play: 'Gm' });
  });
});
