import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { parseChartText } from './chart';
import { allKeysText, guessKey } from './keys';
import { degreeName, filterLicks, findLicks, landingOf, LICK_CATEGORIES, MAX_BARS, MIN_NOTES, type Lick } from './lickBook';
import { familyOf, prepareStitch, type StitchBank, type StitchData } from './stitch';
import { soloPicks, TEMPO_BANDS, unitsChartText, wjdSolos, type WjdSolo } from './wjdSolos';

let bank: StitchBank, solos: WjdSolo[], licks: Map<string, Lick[]>;
beforeAll(() => {
  const data = JSON.parse(readFileSync(new URL('../../public/data/wjd-stitch.json', import.meta.url), 'utf8')) as StitchData;
  bank = prepareStitch(data);
  solos = wjdSolos(bank);
  licks = findLicks(bank, solos);
});

/** A lick's chords as written, a chord repeated (held into the next bar) once. */
const chordsOf = (l: Lick) => parseChartText(unitsChartText(bank, l.unit, l.bars)).segments.map((s) => s.chord)
  .filter((c, i, a) => i === 0 || c.root.pc !== a[i - 1].root.pc || familyOf(c) !== familyOf(a[i - 1]));

describe('licks', () => {
  it('finds plenty in every category but the rarest', () => {
    const n = (id: string) => licks.get(id)!.length;
    for (const c of LICK_CATEGORIES) expect(n(c.id), c.id).toBeGreaterThan(c.id === 'dim' || c.id === 'sus7' ? 20 : 50);
    expect(n('251')).toBeGreaterThan(800);
    expect(n('m251')).toBeGreaterThan(200);
    expect(n('dom')).toBeGreaterThan(4000);
  });

  it('keeps each lick inside its solo, short, with notes', () => {
    for (const list of licks.values()) {
      for (const l of list) {
        const s = solos[l.solo];
        expect(s.playable).toBe(true);
        expect(l.from + l.bars).toBeLessThanOrEqual(s.bars);
        expect(l.unit).toBe(s.first + l.from);
        expect(l.bars).toBeLessThanOrEqual(MAX_BARS);
        expect(l.notes).toBeGreaterThanOrEqual(MIN_NOTES);
      }
    }
  });

  it('cuts a ii-V-I where its chords are: minor, dominant a 4th up, major a 4th up, ending in the bar the I arrives in', () => {
    for (const l of licks.get('251')!.slice(0, 200)) {
      const cs = chordsOf(l);
      const k = cs.findIndex((c, j) => j + 2 < cs.length && familyOf(c) === 'm' && familyOf(cs[j + 1]) === '7' && familyOf(cs[j + 2]) === 'M'
        && (cs[j + 1].root.pc - c.root.pc + 12) % 12 === 5 && (cs[j + 2].root.pc - cs[j + 1].root.pc + 12) % 12 === 5);
      expect(k, unitsChartText(bank, l.unit, l.bars)).toBeGreaterThanOrEqual(0);
    }
  });

  it('says where a cadence lands', () => {
    const landed = licks.get('251')!.filter((l) => l.landing);
    expect(landed.length / licks.get('251')!.length).toBeGreaterThan(0.6);
    expect(new Set(landed.map((l) => l.landing)).size).toBeGreaterThan(4);
    expect(degreeName(3, 'm')).toBe('♭3');
    expect(degreeName(3, '7')).toBe('♯9');
    expect(landingOf(3, 'm')).toBe('3');
    expect(landingOf(3, '7')).toBe('9');
    expect(landingOf(11, 'M')).toBe('7');
  });

  it('plays a lick in all 12 keys, each pass moved to its own key', () => {
    const l = licks.get('251')![0];
    const text = unitsChartText(bank, l.unit, l.bars);
    const chart = parseChartText(allKeysText(text, guessKey(text)));
    expect(chart.bars.length).toBe(12 * l.bars);
    const picks = soloPicks(bank, solos[l.solo], chart, l.from, 1, { bars: l.bars, at: 0 })!;
    expect(picks.length).toBe(12 * l.bars);
    for (let k = 0; k < 12; k++) {
      expect(picks[k * l.bars][0]).toBe(l.unit); // every pass starts on the lick's first bar
      const tr = picks[k * l.bars][1];
      expect(Math.abs(tr)).toBeLessThanOrEqual(6);
      expect(((tr - picks[0][1]) % 12 + 12) % 12).toBe((5 * k) % 12); // round the cycle of 4ths
    }
    // a loop starting on the second pass's bar 0 starts the lick again
    const one = soloPicks(bank, solos[l.solo], parseChartText(text), l.from, 1, { bars: l.bars, at: l.bars })!;
    expect(one.map((p) => p[0])).toEqual(picks.slice(0, l.bars).map((p) => p[0]));
  });

  it('filters by words, landing, tempo and a search, and sorts', () => {
    const all = licks.get('251')!;
    const enc = filterLicks(all, solos, { words: ['enclosure'] }, 'shared', TEMPO_BANDS);
    expect(enc.length).toBeGreaterThan(0);
    expect(enc.every((l) => l.words.includes('enclosure'))).toBe(true);
    expect(enc.every((l, i) => i === 0 || enc[i - 1].lang >= l.lang)).toBe(true);
    const on3 = filterLicks(all, solos, { landing: '3' }, 'tempo', TEMPO_BANDS);
    expect(on3.every((l) => l.landing === '3')).toBe(true);
    expect(on3.every((l, i) => i === 0 || solos[on3[i - 1].solo].tempo <= solos[l.solo].tempo)).toBe(true);
    const up = filterLicks(all, solos, { tempo: 2 }, 'shared', TEMPO_BANDS);
    expect(up.every((l) => solos[l.solo].tempo >= 159.5 && solos[l.solo].tempo < 239.5)).toBe(true);
    const parker = filterLicks(all, solos, { search: 'parker' }, 'shared', TEMPO_BANDS);
    expect(parker.length).toBeGreaterThan(0);
    expect(parker.every((l) => /parker/i.test(solos[l.solo].performer))).toBe(true);
  });
});
