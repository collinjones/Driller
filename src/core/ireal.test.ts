import { describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { hasIRealLink, irealChord, irealLinks, irealToChartText, looksLikeIReal, parseIReal, unscramble } from './ireal';

// the first two songs of an iReal Pro "Jazz 1460" export, as the link reads
const LINK = 'irealb://9%2E20%20Special=Warren%20Earl==Medium%20Swing=C==1r34LbKcu7bB%2C7B4D9%2CXQyX%2CC%7CQyX6%2DF%7CQXy%2C9D%7CQyX%2C6%2DF%7CQy%7CsC7%2C4TA%2A%7B%20%2C7G%7CN1lD9Dl2NZL%20QyXQyX%7DG7%2C7bAs%20%2C7G%7CQyX%2C9%2CXyQ%7C7A%2C7KQyX%2C%2ABC7%2ClcKQyX%2C7DZL%20lcQKyX%2C6FZL%20lcKQyX%20LZG7%5B%5D%206C7B%2C7C%5B%2AAD9%2CC%7CQyX%2C6%2DF%7CQyX9%2CD%7CQyX%2C6%2DF%7CQyX%2CXyQ%7Cs%5D%20%20lc%2CBb7%2CA7%7ClD9%2CXyQ%7CG7%2C%20C6%20Z%20==0=0===26%2D2=Coltrane%20John==Medium%20Up%20Swing=F==1r34LbKcu7ZL7bD4F%5E7%20ZL7F%207%2DCZL7C%207A%5EZL7E%207%5EbDZL7bABb%5E7%204T%5BA%2A%207%5EAZA7LZD%5EbDZL7bA%207%5EF%5BA%5D%2A%207C%207%2DGZL7G%207%2D7%20E7L%207%5EbGC%5BB%2A%5D%2D7%20F7FZL7C%207%5EAZL7E%20%5E7bDZL7bA%207%5EbBZL%5E7XyQCZL7C7%5EbD%7CLZE%2D7A%7CQyX7%2DbE%7CQyX7b%5EBZL7F%207%5EDZL7A%20b7XyQ7F%207%2DBZL7F%2D7%20C7L7C%207%5EAZL7E%207%5EDbZL7bA%207%5EF%5BA%2A%5D%20ZC%2D7%20G%7CQyXb%5E7%20Ab7LZDb%5E7%20E7LZA%5E7%20C7LZF%5E7%20%20%20Z==0=0===Two%20Songs';

describe('parseIReal', () => {
  it('reads a link pasted on its own with raw spaces and braces', () => {
    const pl = parseIReal('irealbook://Deacon Blues Page 1%3DWalter Becker Donald Fagen%3DFunk Rock%3DC%3Dn%3D%7B*AT44G13 %7CF13 %7D ');
    expect(pl?.songs.map((x) => [x.title, x.composer, x.key, x.music.trim()])).toEqual([['Deacon Blues Page 1', 'Walter Becker Donald Fagen', 'C', '{*AT44G13 |F13 }']]);
    expect(parseIReal('<a href="irealbook://A%3DB%3DSwing%3DC%3Dn%3D%7CC%5E7 %7C">x</a> irealbook://more')?.songs[0].title).toBe('A'); // in a page: up to the quote
  });
  it('reads a playlist link: name, titles, composers, keys, music unscrambled', () => {
    const pl = parseIReal(LINK)!;
    expect(pl.name).toBe('Two Songs');
    expect(pl.songs.map((s) => [s.title, s.composer, s.style, s.key])).toEqual([
      ['9.20 Special', 'Earl Warren', 'Medium Swing', 'C'],
      ['26-2', 'John Coltrane', 'Medium Up Swing', 'F'],
    ]);
    expect(pl.songs[1].music.startsWith('*A[T44F^7 Ab7 |Db^7 E7 |')).toBe(true);
  });

  it('finds the link inside an export file (HTML, RTF)', () => {
    const rtf = '{\\rtf1\\ansi\n\\f0\\fs24 \\cf0 ' + LINK + '}';
    expect(parseIReal(rtf)!.songs).toHaveLength(2);
    expect(parseIReal('<a href="' + LINK + '">Two Songs</a>')!.songs).toHaveLength(2);
    expect(hasIRealLink('Dm7 G7 | Cmaj7')).toBe(false);
    expect(parseIReal('no link here')).toBeNull();
  });

  it('lists every playlist on a page, as irealpro.com lists its main playlists', () => {
    const blues = 'irealbook://' + encodeURIComponent('Song A=Smith John=Blues=F=n=[T44F7 |Bb7 Z===Blues 1');
    const page = `<a href="${LINK}">Two Songs</a> <p>text</p> <a href="${blues}">Blues 1</a> <a href="irealb://nothing">x</a>`;
    expect(irealLinks(page).map(({ name, count }) => [name, count])).toEqual([['Two Songs', 2], ['Blues 1', 1]]);
    expect(irealLinks(page)[1].link).toBe(blues);
    expect(irealLinks('no links')).toEqual([]);
  });

  it('turns "Title, The" around and keeps minor keys as the app spells them', () => {
    const pl = parseIReal('irealbook://' + encodeURIComponent('Days Of Wine And Roses, The=Mancini Henry=Ballad=A-=n=[T44C^7 |D-7 G7 Z'))!;
    expect(pl.songs[0]).toMatchObject({ title: 'The Days Of Wine And Roses', key: 'Am', music: '[T44C^7 |D-7 G7 Z' });
  });

  it('unscrambles: every 50 characters but the last run, then iReal\'s shorthands', () => {
    const s = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWX' + 'C7XyQKcl LZ';
    expect(unscramble(s).slice(50)).toBe('C7   | x  |');
  });
});

describe('irealChord', () => {
  it('spells chords the app\'s way', () => {
    expect(['C-7', 'C^7', 'C^', 'Ch7', 'Ch', 'Co7', 'C-^7', 'C7b9', 'C69', 'C2', 'C5', 'C-7/Bb', 'C+'].map(irealChord))
      .toEqual(['Cm7', 'Cmaj7', 'Cmaj7', 'Cm7b5', 'Cm7b5', 'Cdim7', 'CmMaj7', 'C7b9', 'C69', 'Cadd9', 'C', 'Cm7/Bb', 'C+']);
  });
});

describe('irealToChartText', () => {
  const text = (music: string) => irealToChartText(music);

  it('bars, meters, x repeats and closes', () => {
    expect(text('*A[T44C^7   |D-7 G7 | x  ]')).toBe('4/4 Cmaj7 | Dm7 G7 | %');
    expect(text('[T34C^7 |D-7 G7 Z')).toBe('3/4 Cmaj7 | Dm7 / G7');
  });

  it('places chords by their cells: a space is a beat held, commas place none', () => {
    expect(text('[T44C^7  A-7|D-7 sG7,C7,Z')).toBe('4/4 Cmaj7 / / Am7 | Dm7 / G7 C7');
    expect(text('[T44C7, Db7, D7, Eb7,Z')).toBe('4/4 C7 Db7 D7 Eb7');
  });

  it('6/8 as 3/4, 2/2 in quarters', () => {
    expect(text('[T68C^7     |D-7  G7  Z')).toBe('3/4 Cmaj7 | Dm7 , G7 ,'); // G7 on 2&
    expect(text('[T68C^7  D-7  Z')).toBe('3/4 Cmaj7 , Dm7 ,');
    expect(text('[T22C^7 |D-7 G7 Z')).toBe('4/4 Cmaj7 | Dm7 G7');
  });

  it('repeats, endings and a repeat count', () => {
    expect(text('{T44C^7 |N1D-7 G7 }  |N2D-7 G7 ]E7 Z'))
      .toBe('|: 4/4 Cmaj7 | [1 Dm7 G7 :| [2 Dm7 G7 || E7');
    expect(text('{T44C^7 |D-7 G7 <3x>}')).toBe('|: 4/4 Cmaj7 | Dm7 G7 :| x3');
  });

  it('three endings: the repeat plays three times', () => {
    const t = text('{T44C^7 |N1D-7 }N2E-7 }N3F^7 Z');
    expect(t).toBe('|: 4/4 Cmaj7 | [1 Dm7 | [2 Em7 :| x3 [3 Fmaj7');
    expect(parseChartText(t).bars.map((b) => b.segments[0].sym)).toEqual(['Cmaj7', 'Dm7', 'Cmaj7', 'Em7', 'Cmaj7', 'Fmaj7']);
  });

  it('an N1 with no N2: the bars after the repeat are the 2nd ending', () => {
    expect(text('{T44C^7 |N1D-7 G7 }   |E-7 A7 ]F^7 Z')).toBe('|: 4/4 Cmaj7 | [1 Dm7 G7 :| [2 Em7 A7 || Fmaj7');
  });

  it('a repeat opened and never closed is dropped', () => {
    expect(text('{T44C^7 |D-7 ]G7 Z')).toBe('4/4 Cmaj7 | Dm7 || G7');
  });

  it('r repeats the two bars before', () => {
    expect(text('{T44C^7 |D-7 |  r|    }')).toBe('|: 4/4 Cmaj7 | Dm7 | Cmaj7 | Dm7 :|');
  });

  it('N.C. before the first chord: the chord takes its place', () => {
    expect(text('[T44n   |C^7 Z')).toBe('4/4 Cmaj7');
    expect(text('[T44nC7D7 |C^7 Z')).toBe('4/4 C7 D7 | Cmaj7');
  });

  it('an invisible root takes the chord before over a new bass; alternate chords are left out', () => {
    expect(text('[T44C-7 W/Bb |D7(Ab7) Z')).toBe('4/4 Cm7 Cm7/Bb | D7');
  });

  it('D.C. al Coda: the form, from the top to the coda sign, then the coda', () => {
    const t = text('[T44C^7 |D-7 Q|E-7 |<D.C. al Coda>F^7 ]Q[G7 |C^7 Z');
    expect(t).toBe('4/4 Cmaj7 | Dm7 | Em7 | Fmaj7 || Cmaj7 | Dm7 | G7 | Cmaj7');
  });

  it('D.C. al Fine, and a D.C. pass takes the last ending', () => {
    expect(text('{T44C^7 |N1D-7 }N2E-7 <Fine>]F^7 |<D.C. al Fine>G7 Z'))
      .toBe('|: 4/4 Cmaj7 | [1 Dm7 :| [2 Em7 || Fmaj7 | G7 || Cmaj7 | Em7');
  });

  it('D.C. al 2nd ending stops at the end of it', () => {
    expect(text('{T44C^7 |N1D-7 }N2E-7 ]F^7 |<D.C. al 2nd End.>G7 ]A-7 Z'))
      .toBe('|: 4/4 Cmaj7 | [1 Dm7 :| [2 Em7 || Fmaj7 | G7 || Cmaj7 | Em7 || Am7');
  });

  it('a coda with no D.C. is the last chorus\'s ending: left off', () => {
    expect(text('[T44C^7 |D-7 Q|G7 Z Y[QA7 |D7 Z')).toBe('4/4 Cmaj7 | Dm7 | G7');
  });

  it('the two songs of the fixture read as charts', () => {
    for (const s of parseIReal(LINK)!.songs) expect(() => parseChartText(irealToChartText(s.music))).not.toThrow();
    expect(irealToChartText(parseIReal(LINK)!.songs[1].music).startsWith('4/4 Fmaj7 Ab7 | Dbmaj7 E7 |')).toBe(true);
  });
});

describe('looksLikeIReal', () => {
  it('tells iReal\'s notation from the app\'s', () => {
    expect(looksLikeIReal('*A[T44C^7 |D-7 G7 Z')).toBe(true);
    expect(looksLikeIReal('{C^7 |D-7 G7 }')).toBe(true);
    expect(looksLikeIReal('Dm7 G7 | Cmaj7 | |: Am7 :| x3 [1 C')).toBe(false);
    expect(looksLikeIReal('C / F G | 3/4 Dm7 , G7 | %')).toBe(false);
  });
});

describe('parseChartText reads iReal notation', () => {
  it('as the chart text it stands for', async () => {
    const { parseChartText: parse } = await import('./chart');
    const a = parse('*A{T44C^7 |N1D-7 G7 }  |N2E-7 A7 Z');
    const b = parse('|: 4/4 Cmaj7 | [1 Dm7 G7 :| [2 Em7 A7');
    expect(a.segments.map((s) => s.sym)).toEqual(b.segments.map((s) => s.sym));
    expect(parse(LINK).bars.length).toBeGreaterThan(8);
  });
});
