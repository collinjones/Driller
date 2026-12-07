import { describe, expect, it } from 'vitest';
import { identifyChord, intervalName, noteName, scalePcs, tonicName, type KeyCtx } from './chordId';

const PC: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 };
/** "D F A C" stacked upward from the octave below middle C. */
const notes = (s: string): number[] => {
  let last = 47;
  return s.split(' ').map((n) => { let m = 48 + PC[n]; while (m <= last) m += 12; last = m; return m; });
};
const best = (s: string, key?: KeyCtx) => identifyChord(notes(s), key)[0];
const symbols = (s: string, key?: KeyCtx) => identifyChord(notes(s), key).map((r) => r.symbol);
const C: KeyCtx = { tonic: 0, mode: 'major' };

describe('identifyChord', () => {
  it.each([
    ['C E G', 'C'], ['C Eb G', 'Cm'], ['C Eb Gb', 'Cdim'], ['C E G#', 'C+'], ['C D G', 'Csus2'], ['C F G', 'Csus4'],
    ['C E G B', 'Cmaj7'], ['C E G Bb', 'C7'], ['C Eb G Bb', 'Cm7'], ['C Eb Gb Bb', 'Cm7b5'], ['C Eb Gb A', 'Cdim7'],
    ['C Eb G B', 'Cm(maj7)'], ['C E G A', 'C6'], ['C Eb G A', 'Cm6'], ['C F G Bb', 'C7sus4'], ['C E G# Bb', 'C7#5'],
    ['C E G D', 'Cadd9'], ['C Eb G D', 'Cm(add9)'], ['C E G A D', 'C6/9'],
  ])('%s is %s', (v, sym) => expect(best(v).symbol).toBe(sym));

  it('stacks the highest plain tension in place of the 7th, and adds the altered ones', () => {
    expect(best('C E Bb D').symbol).toBe('C9');
    expect(best('C E Bb D A').symbol).toBe('C13');
    expect(best('D F A C E G').symbol).toBe('Dm11');
    expect(best('C E G B D').symbol).toBe('Cmaj9');
    expect(best('C E Gb B').symbol).toBe('Cmaj7#11');
    expect(best('G B D F Ab Eb').symbol).toBe('G7b9b13');
    expect(best('C E Bb Eb').symbol).toBe('C7#9'); // the minor 3rd over a major one is the #9
    expect(best('D F# A C Eb').symbol).toBe('D7b9');
  });

  it('names inversions as slash chords, by the note in the bass', () => {
    expect(best('E G C').symbol).toBe('C/E');
    expect(best('G C E').symbol).toBe('C/G');
    expect(best('Bb C E G').symbol).toBe('C7/Bb');
  });

  it('prefers the root in the bass: F A C D is F6, D F A C is Dm7, each with the other as a reading', () => {
    expect(symbols('F A C D').slice(0, 2)).toEqual(['F6', 'Dm7/F']);
    expect(symbols('D F A C').slice(0, 2)).toEqual(['Dm7', 'F6/D']);
  });

  it('offers the rootless reading of a left-hand voicing, marked as such', () => {
    const r = identifyChord(notes('E G B D'));
    expect(r[0].symbol).toBe('Em7');
    const rootless = r.find((x) => x.rootless)!;
    expect(rootless.symbol).toBe('Cmaj9');
    expect(rootless.tones.map((t) => t.label)).toEqual(['3', '5', 'maj7', '9']);
  });

  it('never hears a plain triad as a rootless 7th chord', () => {
    expect(identifyChord(notes('C E G')).some((r) => r.rootless)).toBe(false);
  });

  it('names each note over the root, spelled from it', () => {
    const r = best('Db F Ab Cb');
    expect(r.symbol).toBe('Db7');
    expect(r.tones.map((t) => `${t.name}:${t.label}`)).toEqual(['Db:R', 'F:3', 'Ab:5', 'Cb:b7']);
  });

  it('needs three pitch classes', () => {
    expect(identifyChord(notes('C E'))).toEqual([]);
    expect(identifyChord([60, 72, 64])).toEqual([]);
    expect(identifyChord([])).toEqual([]);
  });

  it('keeps awkward spellings out of slash basses', () => {
    for (const r of identifyChord(notes('C E Ab'))) expect(r.symbol).not.toMatch(/B#|bb|##/);
  });
});

describe('identifyChord with rootless voicings on', () => {
  const rl = (v: string, key?: KeyCtx) => identifyChord(notes(v), key, 5, { rootless: true })[0];
  it.each([
    ['E G B D', 'Cmaj9'], ['F A C E', 'Dm9'], ['E G Bb D', 'C9'], ['Bb D E G', 'C9'], ['Bb D E A', 'C13'],
    ['E Bb D', 'C9'], ['F B E', 'G13'],
  ])('%s is %s', (v, sym) => {
    const r = rl(v);
    expect(r.symbol).toBe(sym);
    expect(r.rootless).toBe(true);
  });

  it('leaves triads and voicings with no 3rd and 7th alone', () => {
    expect(rl('C E G').symbol).toBe('C');
    expect(rl('E G C').symbol).toBe('C/E');
    expect(rl('C F G').symbol).toBe('Csus4');
  });

  it('a key picks between rootless readings of the same notes', () => {
    // D F Ab B: G7b9, Bb7b9, Db7b9 or E7b9 without its root; in C it's the V
    expect(rl('D F Ab B', C).symbol).toBe('G7b9');
    expect(rl('D F Ab B', { tonic: 9, mode: 'harmonic' }).symbol).toBe('E7b9');
  });

  it('still offers the reading with the root played', () => {
    expect(identifyChord(notes('E G B D'), null, 5, { rootless: true }).map((r) => r.symbol)).toContain('Em7');
  });

  it('names any voicing over a given root, played or not, first', () => {
    const over = (v: string, root: number) => identifyChord(notes(v), C, 5, { rootless: true, root })[0];
    expect(over('E Bb D F# A', 0).symbol).toBe('C13#11'); // five notes, no C
    expect(over('Bb E Ab Db F# B', 2).rootless).toBe(true); // a six-note cluster still reads over D
    expect(over('E G B D', 0).symbol).toBe('Cmaj9');
    expect(over('E Bb', 0).symbol).toBe('C7'); // a shell: two notes are enough
    expect(over('E G C', 0).symbol).toBe('C'); // the bass player has the root: no slash
    expect(over('Eb G Bb D F A', 5).symbol).toBe('F13(add11)');
    expect(over('F A C E G B', 2).symbol).toBe('Dm13'); // over D, not Fmaj9#11
    expect(over('D F A C', 0).root).toBe(0); // whatever it is, it's over C
    expect(identifyChord(notes('E Bb'), C, 5, { rootless: true })).toEqual([]); // no root given: an interval
  });

  it('a 6 chord with a #11 is named so, not as a plain 6', () => {
    expect(best('Bb D E G').symbol).toBe('Bb6#11');
  });
});

describe('identifyChord in a key', () => {
  it('gives Roman numerals, minor lower case', () => {
    expect(best('D F A C', C).numeral).toBe('ii7');
    expect(best('G B D F', C).numeral).toBe('V7');
    expect(best('C E G B', C).numeral).toBe('Imaj7');
    expect(best('B D F A', C).numeral).toBe('viiø7');
    expect(best('Bb D F Ab', C).numeral).toBe('bVII7');
    expect(best('F Ab C Eb', C).numeral).toBe('iv7');
  });

  it('names secondary dominants by the chord they lead to', () => {
    expect(best('A C# E G', C).numeral).toBe('V7/ii');
    expect(best('E G# B D', C).numeral).toBe('V7/vi');
    expect(best('D F# A C', C).numeral).toBe('V7/V');
    expect(best('C E G Bb', C).numeral).toBe('V7/IV'); // into a major chord: upper case
    expect(best('E G# B D', { tonic: 9, mode: 'minor' }).numeral).toBe('V7'); // the V of A minor
  });

  it('flags the notes outside the key and says whether the chord is diatonic', () => {
    const r = best('A C# E G', C);
    expect(r.diatonic).toBe(false);
    expect(r.tones.filter((t) => t.outside).map((t) => t.name)).toEqual(['C#']);
    expect(best('D F A C', C).diatonic).toBe(true);
  });

  it('spells roots as the key has them: Gb in Db, F# in D', () => {
    expect(best('Gb Bb Db F', { tonic: 1, mode: 'major' }).symbol).toBe('Gbmaj7');
    expect(best('F# A C# E', { tonic: 2, mode: 'major' }).symbol).toBe('F#m7');
    expect(best('Db F Ab Cb', C).symbol).toBe('Db7'); // a flat degree (bII) off the key
  });

  it('breaks a tie toward the reading that belongs to the key', () => {
    // C E G A: C6 or Am7/C. In A minor still C6 (root in the bass), but both readings are diatonic
    expect(best('C E G A', { tonic: 9, mode: 'minor' }).symbol).toBe('C6');
    // E G B D played as a rootless voicing: in G major, Em7 is vi7; the rootless Cmaj9 is IVmaj7
    const r = identifyChord(notes('E G B D'), { tonic: 7, mode: 'major' });
    expect(r[0].numeral).toBe('vi7');
    expect(r.find((x) => x.rootless)!.numeral).toBe('IVmaj7');
  });
});

describe('helpers', () => {
  it('names intervals, simple and compound', () => {
    expect(intervalName(60, 64)).toBe('major 3rd');
    expect(intervalName(60, 70)).toBe('minor 7th');
    expect(intervalName(60, 72)).toBe('octave');
    expect(intervalName(48, 64)).toBe('major 10th');
    expect(intervalName(64, 60)).toBe('major 3rd');
  });

  it('spells single notes in the key', () => {
    expect(noteName(61)).toBe('Db');
    expect(noteName(61, { tonic: 2, mode: 'major' })).toBe('C#');
    expect(noteName(70, { tonic: 5, mode: 'major' })).toBe('Bb');
  });

  it('spells tonics by mode and lists the scale', () => {
    expect(tonicName({ tonic: 6, mode: 'major' })).toBe('Gb');
    expect(tonicName({ tonic: 6, mode: 'dorian' })).toBe('F#');
    expect(scalePcs({ tonic: 2, mode: 'dorian' })).toEqual([2, 4, 5, 7, 9, 11, 0]);
  });
});
