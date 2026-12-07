import { describe, expect, it } from 'vitest';
import { parseChord } from '../core/chords';
import { abBadge } from './format';
import { shapeKeys, shapeSpan } from './shapes';

describe('shapeSpan', () => {
  it('shows the voicing and at most 2 semitones either side, ending on white keys', () => {
    expect(shapeSpan([65, 69, 72, 76])).toEqual({ lo: 63 + 1, hi: 78 - 1 }); // Eb→E, F#→F
    expect(shapeSpan([60, 64])).toEqual({ lo: 58 + 1, hi: 66 - 1 }); // Bb→B, F#→F
    expect(shapeSpan([62, 67])).toEqual({ lo: 60, hi: 69 }); // C and A: 2 each side
  });
});

describe('shapeKeys', () => {
  it('lights the voicing, guide tones apart, and names its notes', () => {
    const k = shapeKeys([65, 69, 72, 76], parseChord('Dm7')); // E4..F5: 9 white keys
    expect(k.html).toContain('width="99"');
    expect(k.html.match(/class="w on( g)?"/g)).toHaveLength(4);
    expect(k.html.match(/class="w on g"/g)).toHaveLength(2); // F and C: Dm7's 3rd and 7th
    expect(k.title).toContain('F4 A4 C5 E5');
    expect(shapeKeys([], parseChord('C')).html).toBe('');
  });

  it('marks guide tones on every kind of chord', () => {
    const g = (notes: number[], sym: string) => (shapeKeys(notes, parseChord(sym)).html.match(/ on g"/g) ?? []).length;
    expect(g([59, 64, 65, 69], 'G7')).toBe(2); // B F guide; E A colours
    expect(g([64, 69, 74], 'C6')).toBe(2); // E and the 6th, A
    expect(g([65, 70, 74], 'C7sus4')).toBe(2); // F (the sus 4th) and Bb
    expect(g([62, 67], 'Cmaj7')).toBe(0); // 9 and 5
  });

  it('badges a rootless A or B and names it in the title', () => {
    const k = shapeKeys([53, 57, 60, 64], parseChord('Dm7'), false, null, 'A');
    expect(k.html.startsWith(abBadge('A'))).toBe(true);
    expect(k.title).toContain('A voicing (3rd at the bottom)');
    expect(shapeKeys([53, 57, 60, 64], parseChord('Dm7')).html).not.toContain('class="ab');
  });
  it('brackets an upper structure triad and names it', () => {
    const k = shapeKeys([59, 65, 69, 73, 76], parseChord('G7'), false, { sym: 'A', degree: 'II', notes: [69, 73, 76] });
    expect(k.html).toContain('class="grp"');
    expect(k.html).toMatch(/<text[^>]*>A<\/text>/);
    expect(k.title).toContain('A triad (II) on top: A4 C♯5 E5');
    expect(shapeKeys([59, 65], parseChord('G7')).html).not.toContain('grp');
  });

  it('lights black keys too', () => {
    expect(shapeKeys([70, 76], parseChord('Gb7')).html).toContain('class="b on g"'); // Bb, the 3rd
  });
});
