import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { everyLick, filterLicks, findLicks, type Lick } from './lickBook';
import { applyFacet, dropFacet, facetsOf, interpret, norm, searchIndex, suggest, type Facet, type SearchEntry } from './lickSearch';
import { prepareStitch, WORDS, type StitchData } from './stitch';
import { ERAS, eraName, instrumentName, TEMPO_BANDS, wjdSolos, type WjdSolo } from './wjdSolos';

let solos: WjdSolo[], licks: Map<string, Lick[]>, index: SearchEntry[];
beforeAll(() => {
  const bank = prepareStitch(JSON.parse(readFileSync(new URL('../../public/data/wjd-stitch.json', import.meta.url), 'utf8')) as StitchData);
  solos = wjdSolos(bank);
  licks = findLicks(bank, solos);
  index = searchIndex(solos, {
    words: WORDS.map((w) => [w, w === 'enclosure' ? 'Enclosures' : w === 'bebop' ? 'Bebop scales' : w] as const),
    eras: ERAS.map((e) => [e, eraName(e)] as const), tempos: TEMPO_BANDS.map(([l]) => l), instrument: instrumentName,
  });
});
const any = () => 1;
const first = (q: string) => suggest(index, q, any)[0]?.facet;

describe('lick search', () => {
  it('reads words as players write them', () => {
    expect(norm('Dm7♭5 → G7♯9')).toEqual(['dm7b5', 'g7#9']);
    expect(norm("Bag's Groove")).toEqual(['bags', 'groove']);
    expect(norm('Cm7ø')).toEqual(['cm7', 'half', 'diminished']);
  });

  it('suggests a pattern by any of its names', () => {
    for (const q of ['251', '2-5-1', 'ii v i', 'two five one']) expect(first(q), q).toEqual({ kind: 'cat', value: '251' });
    expect(first('minor 251')).toEqual({ kind: 'cat', value: 'm251' });
    expect(first('tritone')).toEqual({ kind: 'cat', value: 'trit' });
    expect(first('backdoor')).toEqual({ kind: 'cat', value: 'back' });
    expect(first('rhythm changes bridge')).toEqual({ kind: 'cat', value: 'chain' });
    expect(first('half dim')).toEqual({ kind: 'cat', value: 'half' });
  });

  it('suggests players, tunes, instruments, eras, tempos, words and landings as they are typed', () => {
    expect(first('parker')).toEqual({ kind: 'performer', value: 'Charlie Parker' });
    expect(first('char park')).toEqual({ kind: 'performer', value: 'Charlie Parker' });
    expect(first('trump')).toEqual({ kind: 'instrument', value: 'tp' });
    expect(first('bebop')?.kind).toMatch(/era|word/);
    expect(suggest(index, 'bebop', any).map((x) => x.facet.kind)).toEqual(expect.arrayContaining(['era', 'word']));
    expect(first('ballad')).toEqual({ kind: 'tempo', value: 0 });
    expect(first('enclos')).toEqual({ kind: 'word', value: 'enclosure' });
    expect(first('lands on the 3rd')).toEqual({ kind: 'landing', value: '3' });
    expect(suggest(index, 'zzzz', any)).toEqual([]);
  });

  it('leaves out what has nothing to show, but never a pattern', () => {
    const none = suggest(index, 'parker', (f) => (f.kind === 'performer' ? 0 : 1));
    expect(none.some((x) => x.facet.kind === 'performer')).toBe(false);
    expect(suggest(index, '251', () => 0)[0].facet).toEqual({ kind: 'cat', value: '251' });
  });

  it('reads a whole query into its facets, what is left searching players and tunes', () => {
    const r = interpret(index, 'parker minor 251 enclosures fast');
    expect(r.facets).toEqual(expect.arrayContaining<Facet>([
      { kind: 'performer', value: 'Charlie Parker' }, { kind: 'cat', value: 'm251' }, { kind: 'word', value: 'enclosure' },
    ]));
    expect(r.facets.some((f) => f.kind === 'tempo')).toBe(true);
    expect(interpret(index, 'licks by coltrane on trumpet').facets).toEqual(expect.arrayContaining<Facet>([{ kind: 'instrument', value: 'tp' }]));
    expect(interpret(index, 'qwerty 251')).toEqual({ facets: [{ kind: 'cat', value: '251' }], rest: 'qwerty' });
  });

  it('sets, lists and takes away facets', () => {
    let st = applyFacet({}, '251', { kind: 'performer', value: 'Charlie Parker' });
    st = applyFacet(st.filter, st.cat, { kind: 'word', value: 'enclosure' });
    st = applyFacet(st.filter, st.cat, { kind: 'word', value: 'bebop' });
    st = applyFacet(st.filter, st.cat, { kind: 'cat', value: 'm251' });
    expect(st).toEqual({ cat: 'm251', filter: { performer: 'Charlie Parker', words: ['enclosure', 'bebop'] } });
    expect(facetsOf(st.filter, st.cat).map((f) => f.kind)).toEqual(['cat', 'performer', 'word', 'word']);
    expect(dropFacet(st.filter, st.cat, { kind: 'word', value: 'enclosure' }).filter.words).toEqual(['bebop']);
    expect(dropFacet(st.filter, st.cat, { kind: 'cat', value: 'm251' }).cat).toBe('');
    expect(dropFacet(st.filter, st.cat, { kind: 'performer', value: 'Charlie Parker' }).filter.performer).toBeUndefined();
  });

  it('every pattern at once: each lick once', () => {
    const all = everyLick(licks);
    expect(new Set(all.map((l) => `${l.unit}:${l.bars}`)).size).toBe(all.length);
    expect(all.length).toBeGreaterThan(licks.get('dom')!.length);
    const p = filterLicks(all, solos, { performer: 'Charlie Parker', bars: 2 }, 'shared', TEMPO_BANDS);
    expect(p.length).toBeGreaterThan(0);
    expect(p.every((l) => solos[l.solo].performer === 'Charlie Parker' && l.bars === 2)).toBe(true);
  });
});
