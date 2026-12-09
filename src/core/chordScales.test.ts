import { describe, expect, it } from 'vitest';
import { parseChord } from './chords';
import { CHORD_QUALITIES, chordKind, chordScales, holds, ROOT_NAMES, scaleNotes, splitSymbol } from './chordScales';
import { keyScale } from './keyScales';
import { parseNote } from './notes';

const ids = (sym: string) => chordScales(parseChord(sym)).map((o) => o.base);

describe('chord–scale reference', () => {
  it('sorts chords by kind', () => {
    expect(['Cmaj7', 'C6', 'C', 'Cmaj7#5', 'Cm7', 'Cm6', 'CmMaj7', 'Cm7b5', 'Cdim7', 'C7', 'C7sus4', 'C7#5', 'C+'].map((s) => chordKind(parseChord(s))))
      .toEqual(['maj', 'maj', 'maj', 'maj#5', 'm7', 'm6', 'mMaj7', 'm7b5', 'dim7', 'dom', 'sus', 'dom#5', 'dom#5']);
  });

  it('puts the first choice first', () => {
    expect(ids('Cmaj7')[0]).toBe('major');
    expect(ids('Dm7')[0]).toBe('dorian');
    expect(ids('G7')[0]).toBe('mixolydian');
    expect(ids('Bm7b5')[0]).toBe('locrian-n2');
    expect(ids('Bdim7')[0]).toBe('whole-half');
    expect(ids('CmMaj7')[0]).toBe('melodic');
  });

  it('a plain dominant takes the whole palette, altered ones only what holds their tensions', () => {
    expect(ids('G7')).toEqual(['mixolydian', 'bebop-dom', 'pent-dom', 'lydian-dom', 'altered', 'half-whole', 'phrygian-dom', 'mixolydian-b6', 'whole-tone', 'blues']);
    expect(ids('G7b9')).toEqual(['altered', 'half-whole', 'phrygian-dom']);
    expect(ids('G7#9')).toContain('altered'); // the 5th isn't written: altering it is free
    expect(ids('G7#9')).not.toContain('mixolydian');
    expect(ids('G7#11')).toEqual(['lydian-dom', 'altered', 'half-whole', 'whole-tone']);
    expect(ids('G7alt')).toEqual(['altered']);
    expect(ids('G13b9')).toEqual(['half-whole']);
    expect(ids('G9')).not.toContain('altered'); // a natural 9 written
    expect(ids('G7#5')).toEqual(['whole-tone', 'altered']);
  });

  it('a minor 9 drops the ♭2 modes; major with a ♯11 is Lydian', () => {
    expect(ids('Dm9')).not.toContain('phrygian');
    expect(ids('Dm7')).toContain('phrygian');
    expect(ids('Cmaj7#11')[0]).toBe('lydian');
    expect(ids('Cmaj7#11')).not.toContain('major');
  });

  it('a short set leaves chord tones out but never sits a half step off one', () => {
    // major pentatonic over maj7: no 7th, nothing beside it
    expect(holds(keyScale('pent-major').semis, parseChord('Cmaj7'))).toBe(true);
    // dominant pentatonic has a natural 9: not over 7♭9
    expect(holds(keyScale('pent-dom').semis, parseChord('C7b9'))).toBe(false);
    // minor pentatonic over a major chord: the ♭3 beside the 3rd it leaves out
    expect(holds(keyScale('pent-minor').semis, parseChord('Cmaj7'))).toBe(false);
  });

  it('a sus chord takes major pentatonic from its ♭7', () => {
    const o = chordScales(parseChord('G7sus4')).find((x) => x.base === 'pent-major')!;
    expect(o.shift).toBe(10);
    expect(o.scale.labels).toEqual(['1', '2', '4', '5', 'b7']);
    expect(scaleNotes(o.scale, parseNote('G'))).toEqual(['G', 'A', 'C', 'D', 'F']);
  });

  it('spells from the root', () => {
    expect(scaleNotes(keyScale('altered'), parseNote('G'))).toEqual(['G', 'Ab', 'Bb', 'Cb', 'Db', 'Eb', 'F']);
    expect(scaleNotes(keyScale('dorian'), parseNote('Db'))).toEqual(['Db', 'Eb', 'Fb', 'Gb', 'Ab', 'Bb', 'Cb']);
  });

  it('every chip and root parses and has scales', () => {
    for (const r of ROOT_NAMES) for (const g of CHORD_QUALITIES) for (const q of g.qs) {
      const c = parseChord(r + q);
      expect(chordScales(c).length, r + q).toBeGreaterThan(0);
    }
    expect(splitSymbol('Bbm7b5')).toEqual(['Bb', 'm7b5']);
    expect(splitSymbol('F#7alt')).toEqual(['F#', '7alt']);
  });
});
