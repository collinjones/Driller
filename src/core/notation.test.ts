import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { beatGroups, keyAccidentals, keySignature, notateSolo, parsePitch, scorePerLine, wordSpans, writeSpan } from './notation';
import { WALKIN_69 } from './fixtures/walkin69';
import { soloFromChoruses, type SoloNote } from './solo';

const chart = parseChartText('| Cm7 | F7 | Bbmaj7 | Bbmaj7 |');
const N = (beat: number, len: number, midi: number, o: Partial<SoloNote> = {}): SoloNote => ({ beat, len, midi, fig: 'scale', group: 0, ...o });
const notate = (notes: SoloNote[], o: { fromBar?: number; bars?: number; key?: string; c?: typeof chart } = {}) => {
  const c = o.c ?? chart;
  return notateSolo({ solo: soloFromChoruses([notes], c.totalBeats), chart: c, fromBar: o.fromBar ?? 0, bars: o.bars ?? 1, total: notes.length, key: o.key });
};
const durs = (bar: { pieces: { dur: string; dots: number; rest: boolean; triplet: boolean; tie: boolean }[] }) =>
  bar.pieces.map((p) => p.dur + (p.dots ? '.' : '') + (p.rest ? 'r' : '') + (p.triplet ? 't' : '') + (p.tie ? '~' : '')).join(' ');

describe('key signatures', () => {
  it('sharps and flats, minor keys as their relative major', () => {
    expect([keySignature('C'), keySignature('Bb'), keySignature('E'), keySignature('Cm'), keySignature('Em'), keySignature(undefined)]).toEqual([0, -2, 4, -3, 1, 0]);
    expect(keyAccidentals('Bb')).toEqual({ b: 'b', e: 'b' });
    expect(keyAccidentals('D')).toEqual({ f: '#', c: '#' });
  });
  it('reads a spelled note', () => {
    expect(parsePitch('Eb4')).toEqual({ letter: 'e', acc: 'b', octave: 4 });
    expect(parsePitch('F##5')).toEqual({ letter: 'f', acc: '##', octave: 5 });
  });
});

describe('writing a span', () => {
  const duple = () => 4;
  it('whole beats: a quarter anywhere, a half on an even beat, a dotted half or whole from the bar line', () => {
    expect(writeSpan(0, 4, 4, duple).map((p) => p.dur)).toEqual(['w']);
    expect(writeSpan(0, 3, 4, duple).map((p) => p.dur + p.dots)).toEqual(['h1']);
    expect(writeSpan(1, 3, 4, duple).map((p) => p.dur)).toEqual(['q', 'q']); // never a half across the middle
    expect(writeSpan(2, 4, 4, duple).map((p) => p.dur)).toEqual(['h']);
    expect(writeSpan(0, 3, 3, duple).map((p) => p.dur + p.dots)).toEqual(['h1']);
  });
  it('inside beats: sixteenths, eighths, dotted eighths; cut at each beat', () => {
    expect(writeSpan(0.5, 2, 4, duple).map((p) => `${p.dur}@${p.at}`)).toEqual(['8@0.5', 'q@1']);
    expect(writeSpan(0.25, 1, 4, duple).map((p) => p.dur + p.dots)).toEqual(['81']);
    expect(writeSpan(1.5, 2.75, 4, duple).map((p) => p.dur + p.dots)).toEqual(['80', '81']);
  });
  it('a triplet beat: triplet eighths and quarters; its whole beat a plain quarter', () => {
    const trip = () => 3;
    expect(writeSpan(0, 1 / 3, 4, trip)).toMatchObject([{ dur: '8', triplet: true }]);
    expect(writeSpan(1 / 3, 1, 4, trip)).toMatchObject([{ dur: 'q', triplet: true }]);
    expect(writeSpan(0, 1, 4, trip)).toMatchObject([{ dur: 'q', triplet: false }]);
  });
});

describe('a solo as notation', () => {
  it('eighths on the beat and the "and"', () => {
    const bar = notate([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((b, k) => N(b, 0.5, 60 + k)))[0];
    expect(durs(bar)).toBe('8 8 8 8 8 8 8 8');
    expect(bar.pieces.map((p) => p.idx)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('rests fill the gaps; an empty bar is a whole rest', () => {
    expect(durs(notate([N(1, 1, 60), N(2.5, 0.5, 62)])[0])).toBe('qr q 8r 8 qr');
    expect(durs(notate([N(0, 0.5, 60)], { fromBar: 1 })[0])).toBe('wr');
  });

  it('a note across a beat or a bar line is tied; the tied-over note shows no accidental', () => {
    const [a, b] = notate([N(1.5, 1, 61), N(3.5, 1, 66), N(4.5, 0.5, 66)], { bars: 2 });
    expect(durs(a)).toBe('qr 8r 8~ 8 8r 8r 8~');
    expect(durs(b)).toBe('8 8 qr hr');
    expect(b.pieces[0].pitch!.show).toBeNull();
    // on F7 the F# after the tie is spelled G♭ (its ♭9): shown, it's the bar's first
    expect(b.pieces[1].pitch).toMatchObject({ letter: 'g', acc: 'b', show: 'b' });
  });

  it('triplets: a beat read in thirds', () => {
    const bar = notate([N(0, 1 / 3, 60), N(1 / 3, 1 / 3, 62), N(2 / 3, 1 / 3, 63), N(1, 3, 65)])[0];
    expect(durs(bar)).toBe('8t 8t 8t q~ h'); // held from beat 2: a quarter tied to a half
  });

  it('swing is written as eighths: a note two-thirds through a beat, with none a third through, is on the "and"', () => {
    // a real player's swung eighths: on the beat, then late in it (8/12)
    const bar = notate([N(0, 2 / 3, 60), N(2 / 3, 1 / 3, 62), N(1, 2 / 3, 64), N(5 / 3, 1 / 3, 65), N(2, 2, 67)])[0];
    expect(durs(bar)).toBe('8 8 8 8 h');
    // a swung "and" alone, after a rest on the beat
    expect(durs(notate([N(2 / 3, 1 / 3, 62), N(1, 3, 64)])[0])).toBe('8r 8 q~ h');
    // three notes in the beat stay a triplet
    expect(durs(notate([N(0, 1 / 3, 60), N(1 / 3, 1 / 3, 62), N(2 / 3, 1 / 3, 63), N(1, 3, 65)])[0])).toBe('8t 8t 8t q~ h');
  });

  it('written as heard: Walkin\' bar 69, an even stream the database reads half as sixteenths, is four beats of triplets', () => {
    const notes = WALKIN_69.map((o, i) => N(o.grid, 0.25, i % 2 ? 69 : 70, { feel: o.at - o.grid }));
    expect(durs(notate(notes)[0])).toBe(Array(12).fill('8t').join(' '));
  });

  it('a chord change under a held note splits it, tied, and the symbol sits on the piece', () => {
    const c = parseChartText('| Dm7 G7 | Cmaj7 |');
    const bar = notate([N(0, 4, 65)], { c })[0];
    expect(durs(bar)).toBe('h~ h');
    expect(bar.pieces.map((p) => p.chord ?? '')).toEqual(['Dm7', 'G7']);
  });

  it('accidentals against the key and the bar: shown once, a natural to cancel', () => {
    // in B♭ over Cm7: B♭ needs nothing; B natural a natural, again nothing; B♭ back a flat
    const bar = notate([N(0, 1, 70), N(1, 1, 71), N(2, 1, 71), N(3, 1, 70)], { key: 'Bb' })[0];
    expect(bar.pieces.map((p) => p.pitch!.show)).toEqual([null, 'n', null, 'b']);
    // in C, the same: a flat, a natural, nothing, a flat
    const c = notate([N(0, 1, 70), N(1, 1, 71), N(2, 1, 71), N(3, 1, 70)])[0];
    expect(c.pieces.map((p) => p.pitch!.show)).toEqual(['b', 'n', null, 'b']);
  });

  it('a grace note rides on its note', () => {
    const bar = notate([N(0, 1, 64, { grace: 63 }), N(1, 3, 67)])[0];
    expect(bar.pieces[0].grace).toMatchObject({ letter: 'e', acc: 'b', show: 'b' });
    expect(bar.pieces[0].pitch).toMatchObject({ letter: 'e', acc: '', show: 'n' }); // E after E♭: a natural
  });

  it('a stitched solo\'s twelfths land on the grid; odd meters keep their beats', () => {
    const w = parseChartText('3/4 | Dm7 | G7 |');
    const bars = notateSolo({ solo: soloFromChoruses([[N(0.08, 0.42, 62), N(0.5, 0.5, 64), N(1.25, 0.25, 65), N(2, 1, 67), N(3.33, 0.67, 65)]], w.totalBeats), chart: w, fromBar: 0, bars: 2, total: 5 });
    expect(durs(bars[0])).toBe('8 8 16r 16 8r q');
    expect(bars[0].pieces.reduce((a, p) => a + p.len, 0)).toBeCloseTo(3);
    expect(bars[1].pieces.reduce((a, p) => a + p.len, 0)).toBeCloseTo(3);
  });
});

describe('the words on the score', () => {
  it('a run of one figure as one span; an approach with its target; plain line and targets none', () => {
    const notes: SoloNote[] = [
      N(0, 0.5, 60, { fig: 'scale', group: 1 }),
      N(0.5, 0.5, 63, { fig: 'enc-above-below', group: 2 }), N(1, 0.5, 61, { fig: 'enc-above-below', group: 2 }), N(1.5, 0.5, 62, { fig: 'target', group: 3 }),
      N(2, 0.5, 65, { fig: 'arpeggio', group: 4 }), N(2.5, 0.5, 69, { fig: 'arpeggio', group: 4 }), N(3, 0.5, 72, { fig: 'arpeggio', group: 4 }),
      N(3.5, 0.5, 68, { fig: 'dominant', group: 5 }),
    ];
    const solo = soloFromChoruses([notes], 16);
    expect(wordSpans(solo, 0, 7)).toEqual([
      { word: 'enclosure', label: 'enclosure', first: 1, last: 3 },
      { word: 'arpeggio', label: 'arpeggio', first: 4, last: 6 },
      { word: 'dominant', label: '♭9', first: 7, last: 7 },
    ]);
    expect(wordSpans(solo, 4, 5)).toEqual([{ word: 'arpeggio', label: 'arpeggio', first: 4, last: 5 }]); // cut to the window
  });
});

describe('lead-sheet rhythm conventions', () => {
  const c34 = parseChartText('3/4 | Dm7 | G7 |');
  const bar = (notes: SoloNote[], c = chart) => durs(notate(notes, { c })[0]);
  it('beats grouped as they read: 4/4 in halves, 3/4 whole, 5/4 as 3 + 2, 7/4 as 2 + 2 + 3', () => {
    expect(beatGroups(4)).toEqual([2, 4]);
    expect(beatGroups(3)).toEqual([3]);
    expect(beatGroups(5)).toEqual([3, 5]);
    expect(beatGroups(7)).toEqual([2, 4, 7]);
  });
  it('the 8-q-8 syncopation and dotted quarters, without ties, inside a half bar', () => {
    expect(bar([N(0, 0.5, 60), N(0.5, 1, 62), N(1.5, 0.5, 64), N(2, 2, 65)])).toBe('8 q 8 h');
    expect(bar([N(0, 1.5, 60), N(1.5, 0.5, 62), N(2, 0.5, 64), N(2.5, 1.5, 65)])).toBe('q. 8 8 q.');
  });
  it('the middle of a 4/4 bar is always shown: a note across it is tied', () => {
    expect(bar([N(0, 1.5, 60), N(1.5, 1, 62), N(2.5, 1.5, 64)])).toBe('q. 8~ 8 q.');
    expect(bar([N(1, 2, 60), N(3, 1, 62)], chart)).toBe('qr q~ q q');
  });
  it('a 3/4 bar is one group: a half on beat 2', () => {
    expect(bar([N(0, 1, 60), N(1, 2, 62)], c34)).toBe('q h');
  });
  it('rests show every beat they cover', () => {
    expect(bar([N(0, 0.5, 60), N(1.5, 0.5, 62), N(2, 2, 64)])).toBe('8 8r 8r 8 h');
  });
  it('legato: a note a little short of the next is written to it, not with a sixteenth rest', () => {
    expect(bar([N(0, 0.4, 60), N(0.5, 0.3, 62), N(1, 0.45, 64), N(1.5, 0.5, 65), N(2, 2, 67)])).toBe('8 8 8 8 h');
  });
});

describe('the score: bars to a line by its width', () => {
  it('as many as hold 280 px each, one at least, four at most', () => {
    expect([200, 279, 280, 559, 560, 802, 840, 1150, 2400].map(scorePerLine)).toEqual([1, 1, 1, 1, 2, 2, 3, 4, 4]);
  });
});

describe('a note ringing into the window', () => {
  it('is marked carried and says its accidental again (its tie is in a bar not shown); a note struck in the window is not', () => {
    // F#5/Gb5 struck on beat 4 of bar 1, held over the bar line; bar 2 then plays E5 on the "and" of 1
    const notes = [N(3, 1.5, 78), N(4.5, 1, 76)];
    const [bar2] = notate(notes, { fromBar: 1 });
    const first = bar2.pieces[0];
    expect(first.idx).toBe(0);
    expect(first.carried).toBe(true);
    expect(first.pitch?.show).toBe('b'); // a courtesy flat: Gb over F7, as it was struck
    expect(bar2.pieces.filter((p) => p.idx === 1).every((p) => !p.carried)).toBe(true);
    // shown from bar 1, the same note is struck there: nothing carried
    expect(notate(notes, { fromBar: 0, bars: 2 }).flatMap((b) => b.pieces).some((p) => p.carried)).toBe(false);
  });
});
