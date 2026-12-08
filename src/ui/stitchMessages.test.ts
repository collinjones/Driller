import { describe, expect, it } from 'vitest';
import { parseChartText } from '../core/chart';
import { chartTarget, type Join, type Piece } from '../core/stitch';
import { eraName, fitWords, movedWords, intervalWords, joinWords, pieceHead, pieceLabel, pieceWords } from './stitchMessages';

const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 |');
const one = chartTarget(chart), two = chartTarget(chart, 2);
const piece = (o: Partial<Piece> = {}): Piece => ({
  first: 1, last: 2, performer: 'Charlie Parker', title: 'Donna Lee', style: 'BEBOP', src: [18, 19], tr: 5, rest: false, colour: 0, ...o,
});

describe('stitched solo in words', () => {
  it('names a piece: label, heading, era and the key it was moved from', () => {
    expect(pieceLabel(piece())).toBe('Charlie Parker · Donna Lee');
    expect(pieceHead(piece())).toBe('Charlie Parker – Donna Lee, bars 18–19');
    expect(pieceHead(piece({ src: [0, 0] }))).toBe('Charlie Parker – Donna Lee, the pickup');
    expect(pieceWords(piece())).toBe("Bebop, moved up a 4th from the player's key.");
    expect(pieceWords(piece({ tr: 0, style: 'HARDBOP' }))).toBe("Hard bop, in the player's own key.");
    expect(pieceWords(piece({ tr: -14 }))).toBe("Bebop, moved down an octave and a whole step from the player's key.");
    expect(pieceLabel(piece({ rest: true }))).toBe('');
    expect(eraName('POSTBOP')).toBe('Post-bop');
    expect(intervalWords(-1)).toBe('a half step');
  });

  it('a splice: where the line goes across it, onto what, and why it works', () => {
    // bar 3 (Cmaj7): from D5 down a whole step to C5... spelled over the chords
    const j: Join = { kind: 'splice', from: 74, to: 72, gap: 0.5, at: 8, sameNext: true, lick: { notes: 5, players: 16, strength: 0.8 } };
    const w = joinWords(j, 2, one, chart, piece({ first: 2 }));
    expect(w[0]).toBe('Spliced mid-phrase: the line goes from D5 down a whole step to C5, the root of Cmaj7.');
    expect(w).toContain('Smooth: a step or less across the join.');
    expect(w).toContain('A 5-note lick runs across the join: 16 players in the database use it.');
    expect(w.some((x) => x.includes('same next chord as here (Cmaj7)'))).toBe(true);
    const leap = joinWords({ ...j, from: 79, to: 71, lick: undefined, sameNext: false }, 2, one, chart, piece({ first: 2 }));
    expect(leap[0]).toMatch(/goes from G5 down a minor 6th to B4, the major 7th of Cmaj7/);
    expect(leap).toContain('A leap across the join: the search allows it at a price.');
    expect(leap).toHaveLength(2);
  });

  it('the other joins: start, continues (the source bars as played), breath, rest', () => {
    expect(joinWords({ kind: 'start', sameNext: false }, 0, one, chart, piece({ first: 0 }))).toEqual(['The solo starts here.']);
    expect(joinWords({ kind: 'continues', sameNext: true }, 2, one, chart, piece())[0]).toBe('Continues the source as played: bar 19 follows bar 18.');
    expect(joinWords({ kind: 'breath', sameNext: false }, 1, one, chart, piece())[0]).toMatch(/new phrase/);
    expect(joinWords({ kind: 'rest', sameNext: false }, 5, two, chart, piece({ rest: true }))[0]).toBe('A bar of rest after chorus 2, bar 1.');
  });

  it('in a bar of two cells (5/4 as 3 + 2), a cut source bar and the beat a cell starts on', () => {
    const odd = parseChartText('5/4 | Dm7 | G7 |');
    const cells = chartTarget(odd);
    expect(joinWords({ kind: 'rest', sameNext: false }, 2, cells, odd, piece({ rest: true }))[0]).toBe('A bar of rest after bar 1, beat 4.');
    expect(pieceWords(piece({ cut: [3, 4] }))).toBe("Bebop, moved up a 4th from the player's key. Its first 3 beats of 4: no 3-beat bar fitted better.");
  });
  it('notes moved to fit the scale, per chord, spelled from it', () => {
    const chart = parseChartText('| G7alt | Cmaj7 |');
    const name = (i: number) => ['Altered', 'Ionian'][i];
    expect(fitWords([], chart, name)).toBe('');
    // over G7alt the 5th goes to the ♭13 and the 9th to the ♭9
    expect(fitWords([{ cell: 0, at: 1, from: 62, to: 63 }, { cell: 0, at: 2, from: 69, to: 68 }], chart, name))
      .toBe('Moved to fit G7alt (Altered): D → E♭, A → A♭.');
    expect(fitWords([{ cell: 1, at: 5, from: 66, to: 65 }], chart, name)).toBe('Moved to fit Cmaj7 (Ionian): F♯ → F.');
    expect(movedWords(62, 63, 1, chart, name)).toBe('Played as D; moved to E♭ to fit G7alt (Altered).');
  });
});
