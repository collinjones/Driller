import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseChartText, sliceChart } from './chart';
import { chartTextInKey } from './keys';
import { pieceAsPlayed, prepareStitch, stitchSolo, type StitchBank, type StitchData } from './stitch';
import { eraName, filterSortSolos, findSolo, instrumentName, soloVoice, soloChartText, soloKey, soloKeyGuess, soloPicks, wjdSolos, type WjdSolo } from './wjdSolos';

let bank: StitchBank, solos: WjdSolo[], bags: WjdSolo;
beforeAll(() => {
  const data = JSON.parse(readFileSync(new URL('../../public/data/wjd-stitch.json', import.meta.url), 'utf8')) as StitchData;
  bank = prepareStitch(data);
  solos = wjdSolos(bank);
  bags = findSolo(solos, soloKey('Milt Jackson', "Bag's Groove", 175.1))!;
});

describe('WJD solos', () => {
  it('lists every solo, most of them playable as a chart', () => {
    expect(solos.length).toBe(bank.data.solos.title.length);
    expect(solos.filter((s) => s.playable).length).toBeGreaterThan(290);
    expect(new Set(solos.map((s) => s.key)).size).toBe(solos.length); // two takes of a title still apart
    expect(bags).toMatchObject({ performer: 'Milt Jackson', instrument: 'vib', bars: 24, playable: true });
  });

  it("writes Bag's Groove's chart as its blues, twice through", () => {
    const text = soloChartText(bank, bags);
    expect(text.split('\n')[0]).toBe('| F7 | Bb7 | F7 | % |');
    expect(text.split('\n')[2]).toBe('| Gm7 | C7 | F7 | C7 |');
    const chart = parseChartText(text);
    expect(chart.bars.length).toBe(24);
    expect(chart.segments.map((s) => s.sym).slice(0, 12).join(' ')).toBe('F7 Bb7 F7 F7 Bb7 Bb7 F7 F7 Gm7 C7 F7 C7');
  });

  it('every playable chart reads back with the solo’s chords beat for beat', () => {
    for (const s of solos.filter((x) => x.playable)) {
      const chart = parseChartText(soloChartText(bank, s));
      expect(chart.bars.length, s.key).toBe(s.bars);
      expect(soloPicks(bank, s, chart), s.key).not.toBeNull();
      expect(soloPicks(bank, s, chart)!.every(([, tr]) => tr === 0), s.key).toBe(true);
    }
  });

  it('guesses a solo’s key from its harmony', () => {
    const key = (performer: string, title: string) => soloKeyGuess(bank, solos.find((s) => s.performer === performer && s.title === title)!);
    expect(soloKeyGuess(bank, bags)).toBe('F');
    expect(key('Milt Jackson', 'Softly as in a Morning Sunrise')).toBe('Cm');
    expect(key('Charlie Parker', "Billie's Bounce")).toBe('F');
    expect(key('Miles Davis', 'So What')).toBe('Dm');
  });

  it('plays the solo note for note over its chart', () => {
    const chart = parseChartText(soloChartText(bank, bags));
    const picks = soloPicks(bank, bags, chart)!;
    const st = stitchSolo(bank, chart, { picks, choruses: 1, tempo: 175, lo: 40, hi: 100, seed: 1 });
    const N = bank.data.notes, u0 = bank.units[bags.first], uN = bank.units[bags.first + 23];
    const played = N.pitch.slice(u0.n0, uN.n0 + uN.nc);
    const heard = st.choruses[0].flatMap((n) => (n.grace !== undefined ? [n.grace, n.midi] : [n.midi]));
    expect(heard).toEqual(played);
    expect(st.pieces.length).toBe(1);
    expect(st.pieces[0].performer).toBe('Milt Jackson');
  });

  it('splits the whole solo at its phrases, each heard alone, every note heard once', () => {
    const chart = parseChartText(soloChartText(bank, bags));
    const picks = soloPicks(bank, bags, chart)!;
    const st = stitchSolo(bank, chart, { picks, choruses: 1, tempo: 175, lo: 40, hi: 100, seed: 1, phrases: true });
    const ps = st.pieces;
    expect(ps.length).toBeGreaterThan(3);
    // they cover the solo cell by cell, numbered in order, one source throughout
    expect(ps[0].first).toBe(0);
    expect(ps[ps.length - 1].last).toBe(st.cells.length - 1);
    ps.forEach((p, k) => {
      expect(p.phrase).toBe(k + 1);
      expect(p.colour).toBe(0);
      if (k) expect(p.first).toBe(ps[k - 1].last + 1);
      expect(p.src[0]).toBe(bank.units[picks[p.first][0]].bar);
    });
    // heard phrase by phrase, every note of the solo is heard exactly once, in order
    const N = bank.data.notes, u0 = bank.units[bags.first], uN = bank.units[bags.first + 23];
    const heard = ps.flatMap((p, k) => pieceAsPlayed(bank, picks, p, undefined, ps[k + 1]).notes.map((n) => n.pitch));
    expect(heard).toEqual([...N.pitch.slice(u0.n0, uN.n0 + uN.nc)]);
    // a phrase heard from a pickup starts on a beat: its first note within the beat
    for (const [k, p] of ps.entries()) {
      const h = pieceAsPlayed(bank, picks, p, undefined, ps[k + 1]);
      if (h.notes.length) expect(h.notes[0].at).toBeLessThan(1.1);
      expect(h.beats).toBeGreaterThan(0);
    }
    // without it, one piece as before
    expect(stitchSolo(bank, chart, { picks, choruses: 1, tempo: 175, lo: 40, hi: 100, seed: 1 }).pieces.length).toBe(1);
  });

  it('keeps a phrase that is only a pickup with the phrase before (So What, bar 8)', () => {
    const sw = solos.find((s) => s.performer === 'Miles Davis' && s.title === 'So What')!;
    const chart = parseChartText(soloChartText(bank, sw));
    const picks = soloPicks(bank, sw, chart)!;
    const ps = stitchSolo(bank, chart, { picks, choruses: 1, tempo: 139, lo: 40, hi: 100, seed: 1, phrases: true }).pieces;
    // no phrase is silent in its own cells but for a pickup in the cell before
    const silent = (t: number) => { const u = bank.units[picks[t][0]]; return u.nc === 0; };
    for (const p of ps) if ((p.at ?? 0) < 0) expect(Array.from({ length: p.last - p.first + 1 }, (_, i) => silent(p.first + i)).every(Boolean)).toBe(false);
    // the phrase over bars 6–8 plays bar 8's D D D D, then the bar of rest after it
    const p5 = ps.find((p) => p.first === 6)!;
    expect(p5.last).toBeGreaterThanOrEqual(9);
    const heard = pieceAsPlayed(bank, picks, p5, undefined, ps[ps.indexOf(p5) + 1]).notes.map((n) => n.pitch);
    expect(heard.slice(-4)).toEqual([74, 74, 74, 74]);
  });

  it('moves with the chart, loops a stretch of it, and refuses a chart that isn’t it', () => {
    const text = soloChartText(bank, bags);
    const inG = parseChartText(chartTextInKey(text, 'F', 'G'));
    expect(soloPicks(bank, bags, inG)!.every(([, tr]) => tr === 2)).toBe(true);
    const inD = parseChartText(chartTextInKey(text, 'F', 'D'));
    expect(soloPicks(bank, bags, inD)![0][1]).toBe(-3);
    const full = parseChartText(text);
    const loop = soloPicks(bank, bags, sliceChart(full, 8, 11), 8)!;
    expect(loop.map(([i]) => i)).toEqual([8, 9, 10, 11].map((b) => bags.first + b));
    expect(soloPicks(bank, bags, full, 0, 2)!.length).toBe(48);
    expect(soloPicks(bank, bags, parseChartText(text + ' | F7 |'))).toBeNull();
    expect(soloPicks(bank, bags, parseChartText('3/4 | F7 |'))).toBeNull();
  });
});

describe('the Solos list, filtered and sorted', () => {
  it('gives each instrument the nearest melody sound', () => {
    expect(['ts', 'as', 'ss', 'bs', 'ts-c', 'bcl'].map(soloVoice)).toEqual(Array(6).fill('tenor'));
    expect(['tp', 'cor', 'tb'].map(soloVoice)).toEqual(Array(3).fill('trumpet'));
    expect(soloVoice('cl')).toBe('flute');
    expect(['vib', 'g', 'p', '?'].map(soloVoice)).toEqual(Array(4).fill('piano'));
  });

  it('names every instrument and era in words', () => {
    for (const s of solos) {
      expect(instrumentName(s.instrument)).not.toBe(s.instrument);
      expect(eraName(s.style)).not.toBe(s.style);
    }
  });

  it('keeps only what each filter asks, and all of them together', () => {
    const vib = filterSortSolos(solos, { instrument: 'vib' }, 'performer');
    expect(vib.length).toBeGreaterThan(0);
    expect(vib.every((s) => s.instrument === 'vib')).toBe(true);
    expect(filterSortSolos(solos, { era: 'BEBOP' }, 'performer').every((s) => s.style === 'BEBOP')).toBe(true);
    const ballads = filterSortSolos(solos, { tempo: 0 }, 'performer');
    expect(ballads.length).toBeGreaterThan(0);
    expect(ballads.every((s) => Math.round(s.tempo) < 100)).toBe(true); // as the list shows it: 99.5 reads 100, so Medium
    const milt = filterSortSolos(solos, { performer: 'Milt Jackson', instrument: 'vib' }, 'performer');
    expect(milt).toContain(bags);
    expect(milt.every((s) => s.performer === 'Milt Jackson')).toBe(true);
    expect(filterSortSolos(solos, {}, 'performer').length).toBe(solos.length);
  });

  it('sorts by tempo either way, by era oldest first, and by length', () => {
    const up = filterSortSolos(solos, {}, 'tempo').map((s) => s.tempo);
    expect(up).toEqual([...up].sort((a, b) => a - b));
    const down = filterSortSolos(solos, {}, 'tempo-desc').map((s) => s.tempo);
    expect(down).toEqual([...down].sort((a, b) => b - a));
    const eras = filterSortSolos(solos, {}, 'era').map((s) => s.style);
    expect(eras[0]).toBe('SWING');
    expect(eras.at(-1)).toBe('POSTBOP');
    const bars = filterSortSolos(solos, {}, 'bars').map((s) => s.bars);
    expect(bars).toEqual([...bars].sort((a, b) => a - b));
    const players = filterSortSolos(solos, {}, 'performer').map((s) => s.performer);
    expect(players).toEqual([...players].sort((a, b) => a.localeCompare(b)));
  });

  it('does not reorder the bank it is given', () => {
    const before = solos.map((s) => s.id);
    filterSortSolos(solos, {}, 'tempo');
    expect(solos.map((s) => s.id)).toEqual(before);
  });
});
