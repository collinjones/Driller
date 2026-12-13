import { describe, expect, it } from 'vitest';
import { parseChord } from '../core/chords';
import { abBadge } from './format';
import { shapeKeys, shapeSpan, voicedSymbol } from './shapes';

describe('shapeSpan', () => {
  it('shows the voicing in whole black-key groups, from a C or F to an E or B', () => {
    expect(shapeSpan([57, 62, 64, 65])).toEqual({ lo: 53, hi: 71 }); // A3 D E F4: F3..B4, the low F# whole
    expect(shapeSpan([65, 69, 72, 76])).toEqual({ lo: 65, hi: 76 }); // F4..E5 already ends on group edges
    expect(shapeSpan([60, 64])).toEqual({ lo: 60, hi: 64 }); // C..E
    expect(shapeSpan([61, 70])).toEqual({ lo: 60, hi: 71 }); // C#..Bb: C..B
  });
});

describe('shapeKeys', () => {
  it('lights the voicing, guide tones apart, and names its notes', () => {
    const k = shapeKeys([65, 69, 72, 76], parseChord('Dm7')); // F4..E5: 7 white keys
    expect(k.html).toContain('width="77"');
    expect(k.html.match(/class="w on( g)?"/g)).toHaveLength(4);
    expect(k.html.match(/class="w on g"/g)).toHaveLength(2); // F and C: Dm7's 3rd and 7th
    expect(k.title).toContain('F4 A4 C5 E5');
    expect(shapeKeys([], parseChord('C')).html).toBe('');
    // a voicing that bends a rule: a dial mark, and the bend in the title
    const bent = shapeKeys([57, 60, 64, 65], parseChord('Dm7'), false, null, null, undefined, undefined, ['shape']);
    expect(bent.html).toContain('class="bent-mark"');
    expect(bent.title).toContain('breaks a rule: another inversion');
    expect(shapeKeys([57, 60, 64, 65], parseChord('Dm7')).html).not.toContain('bent-mark');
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

describe('shared span', () => {
  it('draws every keyboard on one span, so they line up', () => {
    const span = shapeSpan([[57, 62, 64, 65], [60, 64, 67, 71]].flat()); // F3..B4
    const a = shapeKeys([57, 62, 64, 65], parseChord('Bm7b5'), false, null, null, span);
    const b = shapeKeys([60, 64], parseChord('C'), false, null, null, span);
    expect(a.html.match(/width="(\d+)"/)![1]).toBe(b.html.match(/width="(\d+)"/)![1]);
    expect(b.html).toContain('width="121"'); // F3..B4: 11 white keys
  });
});

describe('voicedSymbol', () => {
  it('names a rootless voicing over the chart root', () => {
    expect(voicedSymbol([53, 57, 59, 64], parseChord('G7'))).toBe('G13');
    expect(voicedSymbol([53, 57, 60, 64], parseChord('Dm7'))).toBe('Dm9');
    expect(voicedSymbol([56, 60, 62, 67], parseChord('Bb7'))).toBe('Bb13');
  });
  it('keeps the chart spelling of the root, and gives nothing for one note', () => {
    expect(voicedSymbol([52, 57, 60, 66], parseChord('F#m7b5'))).toBe('F#m7b5');
    expect(voicedSymbol([60], parseChord('C'))).toBe('');
  });
});
