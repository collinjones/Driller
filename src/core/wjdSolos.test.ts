import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseChartText, sliceChart } from './chart';
import { chartTextInKey } from './keys';
import { prepareStitch, stitchSolo, type StitchBank, type StitchData } from './stitch';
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
