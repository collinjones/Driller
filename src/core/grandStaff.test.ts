import { describe, expect, it } from 'vitest';
import { grandStaff, signatureOf, type StaffPart } from './grandStaff';

const show = (p: StaffPart) => p.notes.map((n) => `${n.letter}${n.show}${n.octave}`).join(' ');
const notes = (s: string) => s.split(' ').map((x) => { const [name, midi] = x.split(':'); return { name, midi: +midi }; });

describe('grand staff', () => {
  it('splits at middle C, accidentals shown with no key', () => {
    const g = grandStaff(notes('D:50 F:53 A:57 C:60 Eb:63'));
    expect(show(g.bass)).toBe('d3 f3 a3');
    expect(show(g.treble)).toBe('c4 eb4');
  });
  it('leaves out what the signature says, and cancels it with a natural', () => {
    expect(show(grandStaff(notes('Bb:70 Eb:75 F#:78'), 'Bb').treble)).toBe('b4 e5 f#5');
    expect(show(grandStaff(notes('B:71 E:76'), 'Bb').treble)).toBe('bn4 en5');
  });
  it('puts a note in the octave of its letter', () => {
    expect(show(grandStaff(notes('Cb:71 B#:72')).treble)).toBe('cb5 b#4');
  });
  it('marks both of two notes on one line', () => {
    expect(show(grandStaff(notes('D:62 D#:63')).treble)).toBe('dn4 d#4');
  });
  it('writes far-off notes nearer, under 8va or 8vb, but never across middle C', () => {
    const top = grandStaff(notes('C:96 E:100')).treble;
    expect([show(top), top.shift]).toEqual(['c6 e6', 1]);
    expect(grandStaff(notes('C:108')).treble.shift).toBe(2);
    const low = grandStaff(notes('A:21')).bass;
    expect([show(low), low.shift]).toEqual(['a2', -2]);
    expect(grandStaff(notes('C:60 C:96')).treble.shift).toBe(0);
  });
  it('is empty with nothing held', () => {
    expect(grandStaff([])).toEqual({ key: '', treble: { notes: [], shift: 0 }, bass: { notes: [], shift: 0 } });
  });
});

describe('the Monitor key as a signature', () => {
  it('a mode takes its parent\'s, other scales their tonic\'s major or minor', () => {
    expect(signatureOf(null)).toBe('');
    expect(signatureOf({ tonic: 3, mode: 'major' })).toBe('Eb');
    expect(signatureOf({ tonic: 2, mode: 'dorian' })).toBe('C');
    expect(signatureOf({ tonic: 9, mode: 'minor' })).toBe('C');
    expect(signatureOf({ tonic: 0, mode: 'melodic' })).toBe('Cm');
  });
});
