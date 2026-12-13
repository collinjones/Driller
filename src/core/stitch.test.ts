import { readFileSync } from 'node:fs';
import { beforeAll, describe as suite, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { soloFromChoruses } from './solo';
import { createAutoSolo } from './autoLine';
import { playedBeat, swingFor, swungBeat } from './soloGrader';
import { realize, cellsOf, chartTarget, DEFAULT_STITCH_STYLE, familyOf, encloses, fitLine, keepCells, pieceAsPlayed, pieceCells, prepareStitch, scaleMask, readStacks, readWords, stitch, stitchSolo, type Family, type StitchBank, type StitchData } from './stitch';
import { parseChord } from './chords';
import { chartScales } from './scales';
import parity from './fixtures/stitch-parity.json';
import { soloFeatures, type StatNote } from './soloStats';

let bank: StitchBank;
beforeAll(() => {
  const data = JSON.parse(readFileSync(new URL('../../public/data/wjd-stitch.json', import.meta.url), 'utf8')) as StitchData;
  bank = prepareStitch(data);
});

const IIVI = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 | Cm7 | F7 | Bbmaj7 | Bbmaj7 |');
const base = { tempo: 160, lo: 58, hi: 84, seed: 1, choruses: 1 };

suite('stitched solo: the target', () => {
  it("reads each beat's chord family and root motion", () => {
    const t = chartTarget(parseChartText('| Dm7 G7 | Cmaj7 | F#m7b5 B7b9 | Em6 |'));
    expect(t[0]).toEqual({ root: 2, fam: ['m', 'm', '7', '7'], rel: [0, 0, 5, 5], start: 0, beats: 4, bar: 0, seg: [0, 0, 1, 1] });
    expect(t[2]).toEqual({ root: 6, fam: ['h', 'h', '7', '7'], rel: [0, 0, 5, 5], start: 8, beats: 4, bar: 2, seg: [3, 3, 4, 4] });
    expect(t[3].fam).toEqual(['m', 'm', 'm', 'm']);
  });

  it('maps chord types to families', () => {
    expect(['C6', 'C', 'Cmaj7#11', 'Cm', 'CmMaj7', 'C7sus', 'Csus', 'C7alt', 'C+', 'C7#5', 'Co7', 'Cm7b5'].map((s) => familyOf(parseChord(s))))
      .toEqual(['M', 'M', 'M', 'm', 'm', 's', 's', '7', '+', '7', 'o', 'h']);
  });

  it('other meters: a cell per bar of up to 4 beats, longer bars cut as they are felt', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((b) => cellsOf(b).join('+'))).toEqual(
      ['1', '2', '3', '4', '3+2', '3+3', '4+3', '4+4', '3+3+3', '4+3+3', '4+4+3', '4+4+4']);
    const t = chartTarget(parseChartText('3/4 | Dm7 | G7 | 5/4 | Cmaj7 | 7/4 | Dm7 G7 |'), 2);
    expect(t.map((c) => [c.start, c.beats, c.bar])).toEqual([
      [0, 3, 0], [3, 3, 1], [6, 3, 2], [9, 2, 2], [11, 4, 3], [15, 3, 3],
      [18, 3, 4], [21, 3, 5], [24, 3, 6], [27, 2, 6], [29, 4, 7], [33, 3, 7]]);
    // 7/4 as 4 + 3, as the chart writes two chords in it: Dm7 for 4 beats, G7 for 3
    expect(t[4].fam).toEqual(['m', 'm', 'm', 'm']);
    expect(t[5].fam).toEqual(['7', '7', '7']);
  });
});

suite('stitched solo: the search', () => {
  it('picks what the Python stitcher picks, with no noise', () => {
    expect(bank.units.filter((u) => u.beats === 4).length).toBe(parity.units); // re-export both together if this fails
    const picks = stitch(bank, { target: chartTarget(parseChartText(parity.chart)), tempo: 160, lo: 58, hi: 84, seed: 0, noise: 0 });
    expect(picks).toEqual(parity.picks);
  });

  it('is the same solo for the same seed, another for another', () => {
    const a = stitchSolo(bank, IIVI, base), b = stitchSolo(bank, IIVI, base), c = stitchSolo(bank, IIVI, { ...base, seed: 2 });
    expect(a.choruses).toEqual(b.choruses);
    expect(a.choruses).not.toEqual(c.choruses);
  });

  it('stays in range, in order, one note at a time, with sources for every bar', () => {
    const s = stitchSolo(bank, IIVI, { ...base, choruses: 2 });
    expect(s.choruses).toHaveLength(2);
    expect(s.bars).toHaveLength(16);
    for (const ch of s.choruses) {
      for (let i = 0; i < ch.length; i++) {
        const n = ch[i];
        expect(n.midi).toBeGreaterThanOrEqual(58);
        expect(n.midi).toBeLessThanOrEqual(84);
        expect(n.beat).toBeGreaterThanOrEqual(0);
        expect(n.beat).toBeLessThan(IIVI.totalBeats);
        if (i) expect(n.beat).toBeGreaterThan(ch[i - 1].beat);
        if (i) expect(ch[i - 1].beat + ch[i - 1].len).toBeLessThanOrEqual(n.beat + 1e-9);
      }
    }
    expect(s.bars.every((b) => b.rest || (b.performer && b.title && b.bar > 0))).toBe(true);
    // it plays as a Solo
    const solo = soloFromChoruses(s.choruses, IIVI.totalBeats);
    expect(solo.note(0).midi).toBe(s.choruses[0][0].midi);
  });

  it('builds a chorus of a 32-bar tune quickly', () => {
    const t0 = performance.now();
    stitchSolo(bank, parseChartText(Array(8).fill('| Dm7 | G7 | Cmaj7 | A7 |').join(' ')), base);
    expect(performance.now() - t0).toBeLessThan(4000);
  });
});

suite('stitched solo: the controls', () => {
  const count = (s: ReturnType<typeof stitchSolo>, w: string) => s.bars.filter((b) => (b.words as string[]).includes(w)).length;
  const long = parseChartText(Array(4).fill('| Dm7 | G7 | Cmaj7 | Cmaj7 |').join(' '));
  const seeds = [1, 2, 3];

  it('favoured words come up more, avoided ones less', () => {
    const sum = (style: typeof DEFAULT_STITCH_STYLE) => seeds.reduce((a, seed) => a + count(stitchSolo(bank, long, { ...base, seed, style }), 'enclosure'), 0);
    const plain = sum(DEFAULT_STITCH_STYLE);
    expect(sum({ ...DEFAULT_STITCH_STYLE, favour: ['enclosure'] })).toBeGreaterThan(plain);
    expect(sum({ ...DEFAULT_STITCH_STYLE, avoid: ['enclosure'] })).toBeLessThan(plain);
  });

  it("an era or a player: their bars only, where they have enough", () => {
    const s = stitchSolo(bank, long, { ...base, style: { ...DEFAULT_STITCH_STYLE, eras: ['BEBOP'] } });
    const played = s.bars.filter((b) => !b.rest);
    expect(played.filter((b) => b.style === 'BEBOP').length).toBeGreaterThanOrEqual(played.length - 1);
    const p = stitchSolo(bank, long, { ...base, style: { ...DEFAULT_STITCH_STYLE, players: ['Charlie Parker'] } });
    expect(p.bars.filter((b) => b.performer === 'Charlie Parker').length).toBeGreaterThan(p.bars.length / 2);
  });

  it('busy plays more notes than space', () => {
    const notes = (busy: number) => seeds.reduce((a, seed) => a + stitchSolo(bank, long, { ...base, seed, style: { ...DEFAULT_STITCH_STYLE, busy } }).choruses[0].length, 0);
    expect(notes(1)).toBeGreaterThan(notes(0) * 1.2);
  });

  it('a run of one: no two bars in a row from the same solo, as a run', () => {
    const s = stitchSolo(bank, long, { ...base, style: { ...DEFAULT_STITCH_STYLE, run: 1 } });
    let runs = 0;
    for (let i = 1; i < s.bars.length; i++) if (!s.bars[i].rest && s.bars[i].title === s.bars[i - 1].title && s.bars[i].bar === s.bars[i - 1].bar + 1) runs++;
    const free = stitchSolo(bank, long, { ...base, style: { ...DEFAULT_STITCH_STYLE, run: 8 } });
    let freeRuns = 0;
    for (let i = 1; i < free.bars.length; i++) if (!free.bars[i].rest && free.bars[i].title === free.bars[i - 1].title && free.bars[i].bar === free.bars[i - 1].bar + 1) freeRuns++;
    expect(runs).toBeLessThan(freeRuns);
  });
});

suite('stitched solo: chords spelled in the line', () => {
  const Fm: [number, Family] = [5, 'm'], C7: [number, Family] = [0, '7'], C: [number, Family] = [0, 'M'];
  const line = (ps: number[], step = 0.5) => ps.map((pitch, i) => ({ grid: i * step, pitch, dur: step, bar: 0 }));
  const read = (ps: number[], c: [number, Family]) => readStacks(line(ps), () => c).map((x) => [x.first, x.last, x.degs.join('-'), x.rel, x.q]);

  it('the 3 5 7 9 of Fm: A♭maj7, up or down, in any inversion that keeps going one way', () => {
    expect(read([68, 72, 75, 79], Fm)).toEqual([[0, 3, '3-5-7-9', 3, 'maj7']]); // A♭ C E♭ G
    expect(read([79, 75, 72, 68], Fm)).toEqual([[0, 3, '3-5-7-9', 3, 'maj7']]);
    expect(read([72, 75, 79, 80], Fm)).toEqual([[0, 2, '5-7-9', 7, 'm']]); // C E♭ G, then a step: the Cm triad over Fm alone
    expect(read([72, 75, 79, 84], Fm)).toEqual([[0, 2, '5-7-9', 7, 'm']]); // C E♭ G C: the C twice ends it
    expect(read([60, 68, 75, 79], Fm)).toEqual([[0, 3, '3-5-7-9', 3, 'maj7']]); // C A♭ E♭ G: spread, still one way up
  });

  it('a plain chord, tensions on a dominant, a wrap round the top', () => {
    expect(read([65, 68, 72, 75], Fm)).toEqual([[0, 3, '1-3-5-7', 0, 'm7']]);
    expect(read([64, 67, 70, 73], C7)).toEqual([[0, 3, '3-5-7-b9', 4, 'dim7']]);
    expect(read([70, 74, 78, 81], C7)).toEqual([[0, 3, '7-9-#11-13', 10, '+maj7']]); // B♭ D F♯ A over C7: B♭+maj7
    expect(read([62, 66, 69], C)).toEqual([[0, 2, '9-#11-13', 2, '']]); // D F♯ A: II triad over C, an upper structure
    expect(read([60, 64, 67], C)).toEqual([]); // a plain triad: the arpeggio word has it
  });

  it('only over one chord, notes close together, starting anew after a scale step', () => {
    expect(readStacks(line([68, 72, 75, 79]), (n) => (n.grid < 1 ? Fm : C7))).toEqual([]);
    expect(read([67, 65, 68, 72, 75, 79], Fm).map((x) => x.slice(0, 3))).toEqual([[1, 5, '1-3-5-7-9']]);
    expect(readStacks(line([68, 72, 75, 79], 1.5), () => Fm)).toEqual([]);
  });
});

suite('stitched solo: the words', () => {
  const C7: [number, 'M' | '7'] = [0, '7'];
  const line = (ps: number[], step = 0.5) => ps.map((pitch, i) => ({ grid: i * step, pitch, dur: step, bar: 0 }));

  it('an enclosure: above and a half step below, into a chord tone', () => {
    const r = readWords(line([65, 63, 64]), () => C7); // F D# -> E over C7
    expect(r.map((x) => x.fig)).toEqual(['enc-above-below', 'enc-above-below', 'target']);
    expect(r[0].words).toContain('enclosure');
  });

  it('enclosures: chromatic either way round, three notes in, delayed, into a colour', () => {
    const figs = (ps: number[], c: [number, Family] = C7) => readWords(line(ps), () => c).map((x) => x.fig);
    expect(figs([61, 59, 60])).toEqual(['enc-chromatic', 'enc-chromatic', 'target']); // D♭ B -> C
    expect(figs([59, 61, 60])).toEqual(['enc-chromatic', 'enc-chromatic', 'target']); // B D♭ -> C: below first, still chromatic
    expect(figs([59, 62, 60])).toEqual(['enc-below-above', 'enc-below-above', 'target']); // B D -> C
    expect(figs([62, 61, 59, 60])).toEqual(['enc-three', 'enc-three', 'enc-three', 'target']); // D D♭ B -> C
    expect(figs([59, 62, 61, 60])).toEqual(['enc-three', 'enc-three', 'enc-three', 'target']); // B D D♭ -> C
    expect(figs([62, 57, 59, 60])).toEqual(['enc-three', 'enc-three', 'enc-three', 'target']); // delayed: D A B -> C
    expect(figs([64, 61, 62], [0, 'M'])).toEqual(['enc-above-below', 'enc-above-below', 'target']); // E C♯ -> D, the 9th
    expect(figs([64, 61, 62], [0, 'o'])).not.toContain('enc-above-below'); // a diminished chord has no 9th to aim at
    expect(figs([60, 62, 64, 62])).not.toContain('enc-three'); // a scale up and back is no enclosure
  });

  it('encloses: the shapes, and what isn\'t one', () => {
    expect(encloses([62, 59], 60)).toBe(true);
    expect(encloses([62, 63], 60)).toBe(false); // both above
    expect(encloses([63, 59], 60)).toBe(false); // a minor 3rd off
    expect(encloses([62, 61, 59], 60)).toBe(true);
    expect(encloses([62, 62, 59], 60)).toBe(false); // a repeated note
    expect(encloses([62, 57, 59], 60)).toBe(true); // delayed
    expect(encloses([62, 54, 59], 60)).toBe(false); // the dip too far
    expect(encloses([62, 64, 59], 60)).toBe(false); // the middle note on the wrong side
  });

  it('double chromatic, arpeggio and 1-2-3-5', () => {
    expect(readWords(line([62, 63, 64]), () => C7).map((x) => x.fig)).toEqual(['dbl-chr-below', 'dbl-chr-below', 'target']);
    expect(readWords(line([55, 60, 64, 67]), () => C7).slice(1).map((x) => x.fig)).toEqual(['arpeggio', 'arpeggio', 'arpeggio']);
    expect(readWords(line([60, 62, 64, 67]), () => [0, 'M']).map((x) => x.fig)).toEqual(['digital', 'digital', 'digital', 'digital']);
  });

  it('a pivot arpeggio: the second note an octave the other way, then on up the chord', () => {
    const CM: [number, 'M'] = [0, 'M'];
    const figs = (ps: number[], c: [number, 'M' | '7'] = CM) => readWords(line(ps), () => c).map((x) => x.fig);
    expect(figs([60, 52, 55, 59])).toEqual(['pivot', 'pivot', 'pivot', 'pivot']); // C, the E below, G B over Cmaj7
    expect(figs([60, 52, 55, 57])).toEqual(['pivot', 'pivot', 'pivot', 'pivot']); // ... G A over C6
    expect(figs([64, 55, 58, 60], C7)).toEqual(['pivot', 'pivot', 'pivot', 'pivot']); // E, the G below, B♭ C over C7
    expect(figs([67, 76, 72, 71])).toEqual(['pivot', 'pivot', 'pivot', 'pivot']); // coming down: G, the E above, C B
    expect(figs([60, 64, 67, 71])).not.toContain('pivot'); // straight up: an arpeggio
    expect(figs([60, 52, 57])).not.toContain('pivot'); // E then A: not on up the chord
    expect(readWords(line([60, 52, 55, 59]), () => CM)[0].words).toContain('pivot');
  });

  it('a chord tone on the beat otherwise reads as a target, other notes as line', () => {
    const r = readWords(line([60, 62, 65, 69], 1), () => [0, 'M']);
    expect(r[0].fig).toBe('target');
    expect(r[2].fig).toBe('scale'); // F over C major
  });

  it('every stitched note has a figure, and the solo names its words', () => {
    const s = stitchSolo(bank, IIVI, base);
    expect(s.choruses[0].every((n) => typeof n.fig === 'string' && n.vel! > 0)).toBe(true);
    expect(s.bars.some((b) => b.words.length > 0)).toBe(true);
  });
});

suite('stitched solo: joins and pieces', () => {
  const long = parseChartText(Array(4).fill('| Dm7 | G7 | Cmaj7 | Cmaj7 |').join(' '));
  let made: ReturnType<typeof stitchSolo>[] | null = null;
  const solosOf = () => (made ??= [1, 2, 3, 4].map((seed) => stitchSolo(bank, long, { ...base, seed, choruses: 2 })));

  it('a join per bar, the first a start; pieces cover every bar in order, a new one wherever a bar does not continue', () => {
    for (const s of solosOf()) {
      expect(s.joins).toHaveLength(32);
      expect(s.joins[0].kind).toBe('start');
      expect(s.pieces[0].first).toBe(0);
      expect(s.pieces[s.pieces.length - 1].last).toBe(31);
      s.pieces.forEach((p, k) => {
        if (k) expect(p.first).toBe(s.pieces[k - 1].last + 1);
        expect(s.joins[p.first].kind).not.toBe('continues');
        for (let t = p.first + 1; t <= p.last; t++) expect(s.joins[t].kind).toBe('continues');
        expect(p.src[1] - p.src[0]).toBe(p.last - p.first); // the source's own bars, in a row
        expect(s.bars[p.first].performer).toBe(p.performer);
      });
    }
  });

  it('a splice joins inside a phrase (under a beat apart) and says from what note to what; a breath leaves room', () => {
    const all = solosOf().flatMap((s) => s.joins);
    const splices = all.filter((j) => j.kind === 'splice');
    expect(splices.length).toBeGreaterThan(0);
    for (const j of splices) { expect(j.gap!).toBeLessThan(1); expect(j.from).toBeTypeOf('number'); expect(j.to).toBeTypeOf('number'); }
    expect(splices.some((j) => j.lick && j.lick.players >= 2 && j.lick.notes >= 4)).toBe(true);
    expect(all.some((j) => j.kind === 'breath')).toBe(true);
    // the note before a splice is the line's last note before the bar, as heard
    for (const s of solosOf()) {
      const line = s.choruses.flatMap((c, k) => c.map((n) => ({ ...n, beat: n.beat + k * long.totalBeats })));
      s.joins.forEach((j, t) => {
        if (j.kind !== 'splice') return;
        const after = line.find((n) => n.beat >= t * 4 - 1e-9);
        if (after && after.grace === undefined) expect(after.midi).toBe(j.to);
      });
    }
  });

  it('one colour per source solo, numbered as they first appear', () => {
    for (const s of solosOf()) {
      const by = new Map<string, number>();
      let next = 0;
      for (const p of s.pieces) {
        const k = p.performer + '|' + p.title;
        if (!by.has(k)) { expect(p.colour).toBe(next++); by.set(k, p.colour); } else expect(p.colour).toBe(by.get(k));
      }
    }
  });

  it('a piece as its player played it: its whole bars, in the solo\'s key, their own timing, at the source tempo', () => {
    for (const s of solosOf()) {
      const T = long.totalBeats;
      const line = s.choruses.flatMap((c, k) => c.map((n) => ({ ...n, beat: n.beat + k * T })));
      for (const p of s.pieces) {
        const heard = pieceAsPlayed(bank, s.picks, p);
        expect(heard.beats).toBe((p.last - p.first + 1) * 4);
        expect(heard.bars).toEqual(Array.from({ length: p.last - p.first + 1 }, (_, i) => i * 4)); // where its bars start: the clicks' accents
        expect(heard.tempo).toBeGreaterThan(30);
        if (p.rest) { expect(heard.notes).toHaveLength(0); continue; }
        expect(heard.notes.length).toBeGreaterThan(0);
        // the same pitches as the solo plays over those bars (grace notes folded in there aren't notes of the solo)
        const mine = line.filter((n) => n.beat >= p.first * 4 - 1e-9 && n.beat < (p.last + 1) * 4 - 1e-9);
        const heardPitches = new Set(heard.notes.map((n) => n.pitch));
        for (const n of mine) expect(heardPitches.has(n.midi)).toBe(true);
        // the player's timing: near the grid, not on it, and in order
        expect(heard.notes.every((n, k) => k === 0 || n.at >= heard.notes[k - 1].at - 0.25)).toBe(true);
      }
    }
  });

  it("Auto-play plays a real solo where its player played it (in a swing feel), and the grader hears it there; straight: on the grid", () => {
    const s = solosOf()[0], T = long.totalBeats;
    const solo = soloFromChoruses(s.choruses, T);
    const notes = s.choruses.flat();
    expect(notes.every((n) => typeof n.feel === 'number' && Math.abs(n.feel) < 1)).toBe(true);
    const swing = 0.62;
    const strikes = createAutoSolo(solo, long, 2, swing).between(0, 2 * T).filter((x) => Number.isInteger(x.i));
    expect(strikes).toHaveLength(solo.firstOf(2));
    strikes.forEach((x, k) => {
      const n = solo.note(x.i);
      expect(x.beat).toBeCloseTo(n.beat + n.feel!, 6);
      expect(x.beat).toBeCloseTo(playedBeat(n, swing), 6); // where the grader expects it
      if (k) expect(x.beat).toBeGreaterThan(strikes[k - 1].beat);
    });
    // not the app's swing: the record's (its "and"s land where the player put them)
    expect(strikes.filter((x) => Math.abs(x.beat - swungBeat(solo.note(x.i).beat, swing)) > 0.02).length).toBeGreaterThan(strikes.length / 4);
    // as heard at any beat: the note struck last
    const mid = strikes[10];
    expect(createAutoSolo(solo, long, 2, swing).at(mid.beat + 0.01)?.i).toBe(mid.i);
    const straight = createAutoSolo(solo, long, 2, 0.5).between(0, 2 * T).filter((x) => Number.isInteger(x.i));
    expect(straight.every((x) => Math.abs(x.beat - solo.note(x.i).beat) < 1e-9)).toBe(true);
  });

  it('fewer bars in a row from one solo: more pieces', () => {
    const n = (run: number) => [1, 2, 3].reduce((a, seed) => a + stitchSolo(bank, long, { ...base, seed, style: { ...DEFAULT_STITCH_STYLE, run } }).pieces.length, 0);
    expect(n(1)).toBeGreaterThan(n(8));
  });
});

suite('stitched solo: breaths', () => {
  it('real players\' breaths and phrase lengths, as costs: the commonest free, rarer dearer', () => {
    const { rest, notes } = bank.breath;
    expect(rest).toHaveLength(33);
    expect(notes).toHaveLength(49);
    expect(Math.min(...rest)).toBe(0);
    expect(Math.min(...notes)).toBe(0);
    expect(notes[12]).toBeLessThan(notes[40]); // a phrase of 12 notes is common, of 40 rare
    expect(rest[6]).toBeLessThan(rest[32]); // a beat and a half's breath is common, two bars' rare
  });

  // (phrase lengths and their variety need more solos than a unit test makes: `npm run solo-report` measures them)
  it('Natural: quicker breaths than Classic, as many notes', () => {
    const chart = parseChartText(Array(2).fill('| Dm7 | G7 | Cmaj7 | Cmaj7 | Cm7 | F7 | Bbmaj7 | Bbmaj7 |').join(' '));
    const feats = (breath: 'classic' | 'natural') => [1, 2, 3].map((seed) => {
      const s = stitchSolo(bank, chart, { ...base, seed, choruses: 2, style: { ...DEFAULT_STITCH_STYLE, breath } });
      const notes: StatNote[] = s.choruses.flatMap((c, k) => c.map((n) => ({ beat: n.beat + k * chart.totalBeats, dur: n.len, pitch: n.midi, end: !!n.end })));
      return soloFeatures(notes, (b) => { const c = chart.segAt(b).chord; return [c.root.pc, familyOf(c)]; });
    });
    const avg = (fs: ReturnType<typeof feats>, k: 'restBefore' | 'restShort' | 'density') => fs.reduce((a, f) => a + f[k], 0) / fs.length;
    const c = feats('classic'), n = feats('natural');
    expect(avg(n, 'restBefore')).toBeLessThan(avg(c, 'restBefore'));
    expect(avg(n, 'restShort')).toBeGreaterThan(avg(c, 'restShort'));
    expect(avg(n, 'density')).toBeGreaterThan(avg(c, 'density') * 0.9); // not sparser
  });
});

suite('stitched solo: odd meters', () => {
  const at = (s: ReturnType<typeof stitchSolo>) => s.choruses.flatMap((c, k) => c.map((n) => ({ ...n, beat: n.beat + k * s.cells.length })));

  it('a jazz waltz: every bar filled, notes inside their 3-beat bars, the real waltz bars preferred', () => {
    const waltz = parseChartText('3/4 ' + Array(4).fill('| Dm7 | G7 | Cmaj7 | Cmaj7 |').join(' '));
    const s = stitchSolo(bank, waltz, { ...base, choruses: 1 });
    expect(s.cells).toHaveLength(16);
    expect(s.cells.every((c) => c.beats === 3)).toBe(true);
    const notes = s.choruses[0];
    expect(notes.length).toBeGreaterThan(16);
    for (const n of notes) { expect(n.beat).toBeLessThan(waltz.totalBeats); expect(n.beat + n.len).toBeLessThanOrEqual(waltz.totalBeats + 1e-9); }
    for (let i = 1; i < notes.length; i++) expect(notes[i].beat).toBeGreaterThan(notes[i - 1].beat);
    // real 3/4 bars are in the bank and come first where they fit (a cut 4/4 bar costs a little)
    const waltzBars = bank.units.filter((u) => u.beats === 3).length;
    expect(waltzBars).toBeGreaterThan(300);
    const real = [1, 2, 3, 4].reduce((a, seed) => a + stitchSolo(bank, waltz, { ...base, seed }).pieces.filter((p) => !p.cut && !p.rest).length, 0);
    expect(real).toBeGreaterThan(0);
  });

  it('a cut bar says so, and a run from one source never continues across a cut', () => {
    const waltz = parseChartText('3/4 ' + Array(4).fill('| Dm7 | G7 | Cmaj7 | Cmaj7 |').join(' '));
    for (const seed of [1, 2, 3]) {
      const s = stitchSolo(bank, waltz, { ...base, seed });
      for (const p of s.pieces) {
        if (p.cut) { expect(p.cut[0]).toBe(3); expect(p.cut[1]).toBeGreaterThan(3); expect(p.first).toBe(p.last); }
      }
    }
  });

  it('5/4 and 7/4: bars cut into cells, the solo fills them all, joins and pieces per cell', () => {
    const odd = parseChartText('5/4 | Dm7 | G7 | Cmaj7 | A7 | 7/4 | Dm7 | G7 | Cmaj7 | Cmaj7 |');
    const s = stitchSolo(bank, odd, { ...base, choruses: 2 });
    expect(s.cells).toHaveLength(2 * 8 * 2);
    expect(s.joins).toHaveLength(s.cells.length);
    expect(s.pieces[s.pieces.length - 1].last).toBe(s.cells.length - 1);
    const line = at(s);
    expect(line.length).toBeGreaterThan(20);
    expect(s.choruses[1].length).toBeGreaterThan(0);
  });

  it('4/4 with a bar of 2: the short bar takes the first half of a real bar', () => {
    const s = stitchSolo(bank, parseChartText('| Dm7 | G7 | 2/4 | Cmaj7 | 4/4 | Cmaj7 |'), base);
    expect(s.cells.map((c) => c.beats)).toEqual([4, 4, 2, 4]);
  });
});


suite('stitched solo: the chord scales', () => {
  const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 | Em7b5 | A7b9 | Dm7 | G7alt | Cmaj7 | Cmaj7 |');
  const scales = chartScales(chart).map((c) => c.scale.rels);
  const solo = (fit: 'regular' | 'fit', seed: number, more: Partial<Parameters<typeof stitchSolo>[2]> = {}) =>
    stitchSolo(bank, chart, { ...base, seed, style: { ...DEFAULT_STITCH_STYLE, fit }, scales, ...more });
  // scales picked after the roll: Cmaj7 as Lydian, Dm7 as Aeolian, G7 as altered: not those the bars were picked for
  const lyd = [0, 2, 4, 6, 7, 9, 11], aeo = [0, 2, 3, 5, 7, 8, 10], alt = [0, 1, 3, 4, 6, 8, 10];
  const now = scales.map((sc, i) => ({ Cmaj7: lyd, Dm7: aeo, G7: alt } as Record<string, number[]>)[chart.segments[i].sym] ?? sc);
  /** Notes outside their chord's scale: on a beat or held, and all. */
  const outside = (s: ReturnType<typeof stitchSolo>, sc: readonly (readonly number[])[] = scales) => {
    let strong = 0, all = 0;
    for (const n of s.choruses[0]) {
      const seg = chart.segAt(n.beat);
      if (sc[seg.index].includes(((n.midi - seg.chord.root.pc) % 12 + 12) % 12)) continue;
      all++;
      if (Math.abs(n.beat - Math.round(n.beat)) < 1e-6 || n.len >= 0.75) strong++;
    }
    return { strong, all };
  };

  it('a scale as a mask over its root', () => {
    expect(scaleMask([0, 2, 4, 5, 7, 9, 11])).toBe(0b101010110101);
    expect(scaleMask([0, 1, 3, 4, 6, 8, 10]) & (1 << 2)).toBe(0); // the altered scale has no natural 9
  });

  it('regular: lines that fit the scales: far fewer notes outside them on the beat, the altered dominant above all', () => {
    let off = 0, regular = 0, offAlt = 0, regularAlt = 0;
    const alt = (s: ReturnType<typeof stitchSolo>) => s.choruses[0].filter((n) => chart.segAt(n.beat).sym === 'G7alt'
      && !scales[chart.segAt(n.beat).index].includes(((n.midi - 7) % 12 + 12) % 12)).length;
    for (const seed of [1, 2, 3, 4]) {
      const a = stitchSolo(bank, chart, { ...base, seed }), b = solo('regular', seed); // no scales: the chord family alone
      off += outside(a).strong; regular += outside(b).strong;
      offAlt += alt(a); regularAlt += alt(b);
    }
    expect(regular).toBeLessThan(off / 2);
    expect(regularAlt).toBeLessThan(offAlt / 2);
    expect(solo('regular', 3).fitted).toEqual([]); // as played
  });

  it('no scales: the bars as before (the fit costs nothing), nothing moved', () => {
    const plain = stitchSolo(bank, chart, { ...base, seed: 3 });
    const fit = stitchSolo(bank, chart, { ...base, seed: 3, style: { ...DEFAULT_STITCH_STYLE, fit: 'fit' } });
    expect(fit.picks).toEqual(plain.picks);
    expect(fit.fitted).toEqual([]);
  });

  it('fit: the same bars as regular, chord tones outside the scale moved a step into it', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const p = solo('regular', seed), a = solo('fit', seed);
      expect(a.picks).toEqual(p.picks);
      expect(outside(a).all).toBeLessThanOrEqual(outside(p).all);
      for (const m of a.fitted) {
        expect(Math.abs(m.to - m.from)).toBeLessThanOrEqual(2);
        const seg = chart.segAt(m.at % chart.totalBeats);
        expect(scales[seg.index]).toContain(((m.to - seg.chord.root.pc) % 12 + 12) % 12);
      }
    }
  });

  it('fit: a scale picked after the roll moves the notes into it, the bars kept (no new search)', () => {
    let moved = 0, clashP = 0, clashA = 0;
    for (const seed of [1, 2, 3, 4]) {
      const p = solo('regular', seed), a = solo('fit', seed, { fitScales: now });
      expect(a.picks).toEqual(p.picks);
      clashP += outside(p, now).strong; clashA += outside(a, now).strong;
      for (const m of a.fitted) {
        const seg = chart.segAt(m.at % chart.totalBeats);
        expect(now[seg.index]).toContain(((m.to - seg.chord.root.pc) % 12 + 12) % 12);
      }
      moved += a.fitted.length;
      // the picks given: the same solo, no search
      const again = stitchSolo(bank, chart, { ...base, seed: seed + 100, style: { ...DEFAULT_STITCH_STYLE, fit: 'fit' }, scales, fitScales: now, picks: p.picks });
      expect(again.picks).toEqual(p.picks);
      expect(again.fitted).toEqual(a.fitted);
    }
    expect(moved).toBeGreaterThan(0);
    expect(clashA).toBeLessThan(clashP / 2); // on the beat, the new scales heard
  });

  it('a piece heard as played keeps Fit\'s moves: every moved note heard moved', () => {
    let heardMoves = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const a = solo('fit', seed, { fitScales: now });
      for (const p of a.pieces) {
        if (p.rest) continue;
        const moves = a.fitted.filter((m) => m.cell >= p.first && m.cell <= p.last);
        if (!moves.length) continue;
        const raw = pieceAsPlayed(bank, a.picks, p), fixed = pieceAsPlayed(bank, a.picks, p, a);
        const changed = fixed.notes.map((n, k) => [raw.notes[k].pitch, n.pitch]).filter(([x, y]) => x !== y);
        expect(changed.sort()).toEqual(moves.map((m) => [m.from, m.to]).sort());
        heardMoves += changed.length;
        expect(fixed.notes.map((n) => n.at)).toEqual(raw.notes.map((n) => n.at)); // only pitches change
      }
    }
    expect(heardMoves).toBeGreaterThan(0);
  });

  it('a moved note carries the pitch it was played as; the rest none', () => {
    let total = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const a = solo('fit', seed, { fitScales: now }), T = chart.totalBeats;
      const notes = a.choruses.flatMap((c, k) => c.map((n) => ({ ...n, at: n.beat + k * T })));
      const moved = notes.filter((n) => n.moved !== undefined);
      // every move lands on a note (grace notes fold into the note after them, so a moved grace note isn't one)
      expect(moved.length).toBeLessThanOrEqual(a.fitted.length);
      total += moved.length;
      for (const n of moved) {
        const m = a.fitted.find((x) => Math.abs(x.at - n.at) < 1e-6)!;
        expect([n.moved, n.midi]).toEqual([m.from, m.to]);
      }
      expect(solo('regular', seed).choruses.flat().some((n) => n.moved !== undefined)).toBe(false);
    }
    expect(total).toBeGreaterThan(0);
  });

  it('fitLine: a half step to the scale, keeping the line\'s shape; approach notes stay', () => {
    const C = scaleMask([0, 2, 4, 5, 7, 9, 11]);
    const line = (ps: number[]) => ps.map((pitch, k) => ({ grid: k * 0.5, exact: k * 0.5, pitch, dur: 0.5, vel: 80, bar: 0, pstart: k === 0 }));
    const at = () => [C, 0] as [number, number];
    // rising C D Eb G: Eb is no approach (it leaps on to G); up a half step would be E, still rising
    const up = line([60, 62, 63, 67]);
    expect(fitLine(up, at, 48, 84)).toEqual([{ cell: 0, at: 1, from: 63, to: 64 }]);
    // C# into D: a chromatic approach, kept; an enclosure Eb C# D kept too
    expect(fitLine(line([61, 62, 64]), at, 48, 84)).toEqual([]);
    expect(fitLine(line([63, 61, 62]), at, 48, 84)).toEqual([]);
    // falling A F# ... E: F# isn't an approach to E (a whole step); down to F keeps it falling, G would too but F is
    // nearer the next note
    const down = line([69, 66, 72, 64]);
    const mv = fitLine(down, at, 48, 84);
    expect(mv).toHaveLength(1);
    expect([65, 67]).toContain(mv[0].to);
    // never onto the note next to it
    const rep = line([65, 66, 67, 72]);
    expect(fitLine(rep, at, 48, 84).every((m) => m.to !== 65 && m.to !== 67)).toBe(true);  });

  it('fitLine: chord tones and notes on the beat move; passing, chromatic and altered notes stay; a chord tone on the beat moves even leading in', () => {
    const C = scaleMask([0, 2, 4, 5, 7, 9, 11]), at = () => [C, 0] as [number, number];
    const line = (ps: number[], ct: boolean[], strong: boolean[] = ps.map(() => false)) =>
      ps.map((pitch, k) => ({ grid: k * 0.5, exact: k * 0.5, pitch, dur: 0.5, vel: 80, bar: 0, pstart: k === 0, ct: ct[k], strong: strong[k] }));
    // C D Eb G: Eb off the beat, not a chord tone of the player's chord: a passing note, it stays
    expect(fitLine(line([60, 62, 63, 67], [true, false, false, true]), at, 48, 84)).toEqual([]);
    // on the beat it's structural: it moves; over a dominant, a ♯9 (an altered tension) stays even there
    const onBeat = [false, false, true, false];
    expect(fitLine(line([60, 62, 63, 67], [true, false, false, true], onBeat), at, 48, 84)).toEqual([{ cell: 0, at: 1, from: 63, to: 64 }]);
    const dom = () => [scaleMask([0, 2, 4, 5, 7, 9, 10]), 0, true] as [number, number, boolean];
    expect(fitLine(line([60, 62, 63, 67], [true, false, false, true], onBeat), dom, 48, 84)).toEqual([]);
    // the same Eb as the player's chord tone (a minor 3rd, heard over C major now): it moves to E
    expect(fitLine(line([60, 62, 63, 67], [true, false, true, true]), at, 48, 84)).toEqual([{ cell: 0, at: 1, from: 63, to: 64 }]);
    // Eb into E off the beat: an approach, kept; on the beat as a chord tone it moves (to D: E is the next note)
    expect(fitLine(line([60, 63, 64], [true, true, true]), at, 48, 84)).toEqual([]);
    expect(fitLine(line([60, 63, 64, 72], [true, true, true, true], [true, true, true, true]), at, 48, 84)).toEqual([{ cell: 0, at: 0.5, from: 63, to: 62 }]);
  });
});

suite('stitched solo: whose bars and the words', () => {
  const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 | Cm7 | F7 | Bbmaj7 | Bbmaj7 |');
  const scales = chartScales(chart).map((c) => c.scale.rels);
  const solo = (st: Partial<typeof DEFAULT_STITCH_STYLE>, seed = 1) => stitchSolo(bank, chart, { ...base, seed, scales, style: { ...DEFAULT_STITCH_STYLE, ...st } });

  it("a chosen player: only their bars; where they never played over a chord, their bars over one with the same notes", () => {
    for (const seed of [1, 2, 3]) {
      const s = solo({ players: ['Herbie Hancock'] }, seed);
      expect(s.bars.filter((b) => !b.rest).every((b) => b.performer === 'Herbie Hancock')).toBe(true);
      // Hancock's bars are nearly all over dominants: the minor and major chords take them by their notes
      const over = s.pieces.filter((p) => p.over);
      expect(over.length).toBeGreaterThan(0);
      for (const p of over) expect(p.over!.root).not.toBe(s.cells[p.first].root);
    }
    // an era too
    expect(solo({ eras: ['COOL'] }).bars.filter((b) => !b.rest).every((b) => b.style === 'COOL')).toBe(true);
  });

  it('a favoured word in most bars that can hold it; an avoided one in none', () => {
    const share = (st: Partial<typeof DEFAULT_STITCH_STYLE>, w: 'enclosure' | 'triplets') => {
      const bars = [1, 2, 3].flatMap((seed) => solo(st, seed).bars.filter((b) => !b.rest));
      return bars.filter((b) => b.words.includes(w)).length / bars.length;
    };
    expect(share({ favour: ['triplets'] }, 'triplets')).toBeGreaterThan(0.8);
    expect(share({}, 'triplets')).toBeLessThan(0.5);
    expect(share({ avoid: ['triplets'] }, 'triplets')).toBe(0);
    expect(share({ favour: ['enclosure'] }, 'enclosure')).toBeGreaterThan(share({}, 'enclosure') + 0.2);
  });
});

suite('stitched solo: keeping some pieces', () => {
  const long = parseChartText(Array(4).fill('| Dm7 | G7 | Cmaj7 | A7 |').join(' '));

  it('kept cells keep their bars; the rest is rolled again around them', () => {
    const a = stitchSolo(bank, long, { ...base, seed: 3 });
    const keep = pieceCells(a.pieces, [0, Math.floor(a.pieces.length / 2)]);
    const fixed = keepCells(a.picks, keep);
    const b = stitchSolo(bank, long, { ...base, seed: 4, fixed });
    for (const t of keep) expect(b.picks[t]).toEqual(a.picks[t]);
    const free = a.picks.map((_, t) => t).filter((t) => !keep.includes(t));
    expect(free.some((t) => b.picks[t][0] !== a.picks[t][0])).toBe(true);
    // a kept bar is heard once: no other cell takes it
    const kept = new Set(keep.map((t) => a.picks[t][0]));
    for (const t of free) expect(kept.has(b.picks[t][0])).toBe(false);
    // a kept cell's notes are as they were
    const notesIn = (s: typeof a, t: number) => s.choruses[0].filter((n) => n.beat >= s.cells[t].start && n.beat < s.cells[t].start + s.cells[t].beats && n.grace === undefined).map((n) => [n.beat, n.midi]);
    for (const t of keep.slice(1, -1)) expect(notesIn(b, t)).toEqual(notesIn(a, t));
  });

  it('rerolling some pieces: the rest is kept, and the rerolled cells take other bars', () => {
    for (const seed of [3, 6, 8]) {
      const a = stitchSolo(bank, long, { ...base, seed });
      const k = a.pieces.findIndex((p) => !p.rest && p.last > p.first) >= 0 ? a.pieces.findIndex((p) => !p.rest && p.last > p.first) : 1;
      const redo = pieceCells(a.pieces, [k]);
      const keep = a.picks.map((_, t) => t).filter((t) => !redo.includes(t));
      const b = stitchSolo(bank, long, { ...base, seed: seed + 100, fixed: keepCells(a.picks, keep), stale: redo.map((t) => a.picks[t][0]) });
      for (const t of keep) expect(b.picks[t]).toEqual(a.picks[t]);
      for (const t of redo) expect(b.picks[t][0]).not.toBe(a.picks[t][0]);
    }
  });

  it('keeps them whatever the range or style is now; every cell kept is the same solo', () => {
    const a = stitchSolo(bank, IIVI, { ...base, seed: 5 });
    const all = keepCells(a.picks, a.picks.map((_, t) => t));
    const b = stitchSolo(bank, IIVI, { ...base, seed: 9, lo: 70, hi: 76, style: { ...DEFAULT_STITCH_STYLE, busy: 0 }, fixed: all });
    expect(b.picks).toEqual(a.picks);
  });

  it('pieceCells: the cells of the pieces asked for, once each, in order', () => {
    const a = stitchSolo(bank, long, { ...base, seed: 3 });
    const k = a.pieces.length - 1;
    expect(pieceCells(a.pieces, [k, 0, 0])).toEqual([
      ...Array.from({ length: a.pieces[0].last - a.pieces[0].first + 1 }, (_, i) => a.pieces[0].first + i),
      ...(k > 0 ? Array.from({ length: a.pieces[k].last - a.pieces[k].first + 1 }, (_, i) => a.pieces[k].first + i) : []),
    ]);
    expect(pieceCells(a.pieces, [99])).toEqual([]);
  });
});

suite('stitched solo: Auto-play plays it as the players did', () => {
  const chart = parseChartText('| Dm7 | G7 | Cmaj7 | Cmaj7 | Gm7 | C7 | Fmaj7 | Fmaj7 | Cm7 | F7 | Bbmaj7 | Bbmaj7 | Em7b5 | A7b9 | Dm7 | % |');
  const scales = chartScales(chart).map((c) => c.scale.rels);
  const made = (seed: number, tempo: number) => stitchSolo(bank, chart, { ...base, tempo, seed, scales, choruses: 1 });

  it('no note lost: every note of the line is a note or a grace note (a fast run is played, not folded away)', () => {
    for (const seed of [1, 2, 3, 4, 5]) for (const tempo of [140, 220]) {
      const st = made(seed, tempo), line = realize(bank, st.picks, st.cells);
      const notes = st.choruses[0];
      expect(notes.length + notes.filter((n) => n.grace !== undefined).length).toBe(line.length);
    }
  });

  it('notes held as long as the player held them (to the next as played), not cut to the grid', () => {
    let heard = 0, played = 0;
    for (const seed of [1, 2, 3, 4, 5]) for (const tempo of [140, 220]) {
      const st = made(seed, tempo), auto = createAutoSolo(soloFromChoruses(st.choruses, chart.totalBeats), chart, 1, swingFor(tempo));
      const strikes = auto.between(-1, chart.totalBeats + 1).filter((x) => Number.isInteger(x.i)); // graces aside
      for (const p of st.pieces) if (!p.rest && !p.cut) for (const n of pieceAsPlayed(bank, st.picks, p).notes) heard += n.dur;
      for (const x of strikes) played += x.dur;
    }
    expect(played / heard).toBeGreaterThan(0.95);
  });
});
