import { describe, expect, it } from 'vitest';
import { KEY_SCALES, SCALE_FAMILIES, isKeyScale, keyScale, parentOf, parseLabel } from './keyScales';
import { identifyChord, keySpellings, scalePcs, tonicName } from './chordId';

// The four families, mode by mode, as on the player's chart (Modes of the Four Scale Families)
const CHART: Record<string, string[]> = {
  major: ['1 2 3 4 5 6 7', '1 2 b3 4 5 6 b7', '1 b2 b3 4 5 b6 b7', '1 2 3 #4 5 6 7', '1 2 3 4 5 6 b7', '1 2 b3 4 5 b6 b7', '1 b2 b3 4 b5 b6 b7'],
  melodic: ['1 2 b3 4 5 6 7', '1 b2 b3 4 5 6 b7', '1 2 3 #4 #5 6 7', '1 2 3 #4 5 6 b7', '1 2 3 4 5 b6 b7', '1 2 b3 4 b5 b6 b7', '1 b2 b3 b4 b5 b6 b7'],
  harmonic: ['1 2 b3 4 5 b6 7', '1 b2 b3 4 b5 6 b7', '1 2 3 4 #5 6 7', '1 2 b3 #4 5 6 b7', '1 b2 3 4 5 b6 b7', '1 #2 3 #4 5 6 7', '1 b2 b3 b4 b5 b6 bb7'],
  harmonicMajor: ['1 2 3 4 5 b6 7', '1 2 b3 4 b5 6 b7', '1 b2 b3 b4 5 b6 b7', '1 2 b3 #4 5 6 7', '1 b2 3 4 5 6 b7', '1 #2 3 #4 #5 6 7', '1 b2 b3 4 b5 b6 bb7'],
};

describe('keyScales', () => {
  it('generates every mode of the four families as the chart has it', () => {
    for (const [fam, rows] of Object.entries(CHART)) {
      const f = SCALE_FAMILIES.find((x) => x.id === fam)!;
      expect(f.scales.map((s) => s.labels.join(' '))).toEqual(rows);
      expect(f.scales.map((s) => s.mode)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    }
  });

  it('keeps the old Monitor ids, and every id is unique', () => {
    for (const id of ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian', 'harmonic', 'melodic']) expect(isKeyScale(id)).toBe(true);
    expect(keyScale('minor').labels.join(' ')).toBe('1 2 b3 4 5 b6 b7');
    expect(new Set(KEY_SCALES.map((s) => s.id)).size).toBe(KEY_SCALES.length);
    expect(isKeyScale('nope')).toBe(false);
  });

  it('has the other sets: 5, 6, 8 and 9 notes, semitones ascending', () => {
    expect(keyScale('pent-minor').semis).toEqual([0, 3, 5, 7, 10]);
    expect(keyScale('blues').semis).toEqual([0, 3, 5, 6, 7, 10]);
    expect(keyScale('blues-3').semis).toEqual([0, 3, 4, 5, 6, 7, 10]);
    expect(keyScale('blues-3-6').semis).toEqual([0, 3, 4, 5, 6, 7, 9, 10]);
    expect(keyScale('gospel').semis).toEqual([0, 2, 3, 4, 7, 9]);
    expect(keyScale('half-whole').semis).toEqual([0, 1, 3, 4, 6, 7, 9, 10]);
    expect(keyScale('whole-half').semis).toEqual([0, 2, 3, 5, 6, 8, 9, 11]);
    for (const s of KEY_SCALES) expect(s.semis.every((x, i) => i === 0 ? x === 0 : x > s.semis[i - 1])).toBe(true);
  });

  it('parses labels', () => {
    expect(parseLabel('bb7')).toEqual({ degree: 7, semis: 9 });
    expect(parseLabel('#4')).toEqual({ degree: 4, semis: 6 });
  });

  it("names a mode's parent", () => {
    expect(parentOf('dorian-b2', 0)).toMatchObject({ tonic: 10, scale: { id: 'melodic' } }); // C Dorian ♭2: B♭ melodic minor
    expect(parentOf('altered', 7)).toMatchObject({ tonic: 8 }); // G altered: A♭ melodic minor
    expect(parentOf('major', 0)).toBeNull();
    expect(parentOf('blues', 0)).toBeNull();
  });
});

describe('keys in any scale', () => {
  it('spells 5-, 6-, 8- and 9-note scales on their own degrees', () => {
    expect(keySpellings({ tonic: 0, mode: 'blues' })).toEqual(['C', 'Eb', 'F', 'Gb', 'G', 'Bb']);
    expect(keySpellings({ tonic: 0, mode: 'gospel' })).toEqual(['C', 'D', 'Eb', 'E', 'G', 'A']);
    expect(keySpellings({ tonic: 0, mode: 'half-whole' })).toEqual(['C', 'Db', 'D#', 'E', 'F#', 'G', 'A', 'Bb']);
    expect(keySpellings({ tonic: 0, mode: 'whole-half' })).toEqual(['C', 'D', 'Eb', 'F', 'Gb', 'Ab', 'A', 'B']);
    expect(keySpellings({ tonic: 2, mode: 'altered' })).toEqual(['D', 'Eb', 'F', 'Gb', 'Ab', 'Bb', 'C']);
    expect(keySpellings({ tonic: 0, mode: 'ultralocrian' })).toEqual(['C', 'Db', 'Eb', 'Fb', 'Gb', 'Ab', 'Bbb']);
  });

  it('spells the tonic as a minor or major key would', () => {
    expect(tonicName({ tonic: 6, mode: 'blues' })).toBe('F#');
    expect(tonicName({ tonic: 6, mode: 'gospel' })).toBe('Gb');
    expect(tonicName({ tonic: 6, mode: 'bebop-dorian' })).toBe('F#');
  });

  it('reads chords in a non-7-note key: in the scale or not, with numerals', () => {
    expect(scalePcs({ tonic: 0, mode: 'blues' })).toEqual([0, 3, 5, 6, 7, 10]);
    const f7 = identifyChord([53, 57, 60, 63], { tonic: 0, mode: 'blues-3-6' })[0]; // F A C Eb in C blues + 3 6
    expect(f7.symbol).toBe('F7');
    expect(f7.numeral).toBe('IV7');
    expect(f7.diatonic).toBe(true);
    const db = identifyChord([49, 53, 56], { tonic: 0, mode: 'blues' })[0];
    expect(db.diatonic).toBe(false);
  });
});
