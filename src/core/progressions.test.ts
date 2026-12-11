import { describe, expect, it } from 'vitest';
import {
  addProgression, cleanName, duplicateProgression, parseProgressions, removeProgression, savedId, savedValue, uniqueName, updateProgression,
  type SavedProgression,
} from './progressions';

const p = (id: string, name: string, text = '| C7 |'): SavedProgression => ({ id, name, text });

describe('saved progressions', () => {
  it('cleans names', () => {
    expect(cleanName('  Giant   Steps ')).toBe('Giant Steps');
    expect(cleanName('   ')).toBe('Untitled');
    expect(cleanName('x'.repeat(100))).toHaveLength(60);
  });

  it('keeps names unique, ignoring case', () => {
    const list = [p('a', 'Blues'), p('b', 'blues (2)')];
    expect(uniqueName(list, 'Blues')).toBe('Blues (3)');
    expect(uniqueName(list, 'BLUES (2)')).toBe('BLUES (3)');
    expect(uniqueName(list, 'Blues', 'a')).toBe('Blues'); // renaming to its own name
    expect(uniqueName(list, 'Rhythm')).toBe('Rhythm');
  });

  it('keeps the WJD solo a chart comes with, through edits, copies and a reload', () => {
    const k = "Milt Jackson|Bag's Groove|175.1";
    let list = addProgression([], 'a', "Bag's Groove", '| F7 |', { key: 'F', play: 'default', wjd: k });
    expect(list[0].wjd).toBe(k);
    list = updateProgression(list, 'a', { text: '| F7 | Bb7 |', name: 'Bags' });
    list = duplicateProgression(list, 'a', 'b');
    expect(list.map((x) => x.wjd)).toEqual([k, k]);
    expect(parseProgressions(JSON.parse(JSON.stringify(list))).map((x) => x.wjd)).toEqual([k, k]);
    expect(parseProgressions([{ id: 'c', name: 'C', text: '| C |', wjd: 3 }])[0].wjd).toBeUndefined();
  });

  it('adds in name order', () => {
    const list = addProgression(addProgression([], '1', 'Tune 10', 'x'), '2', 'Tune 9', 'y');
    expect(list.map((x) => x.name)).toEqual(['Tune 9', 'Tune 10']);
  });

  it('edits text and renames without touching the others', () => {
    const list = [p('a', 'A'), p('b', 'B')];
    const edited = updateProgression(list, 'a', { text: '| F7 |' });
    expect(edited[0]).toEqual(p('a', 'A', '| F7 |'));
    expect(edited[1]).toBe(list[1]);
    expect(updateProgression(list, 'a', { name: 'B' }).map((x) => x.name)).toEqual(['B', 'B (2)']);
    expect(updateProgression(list, 'zz', { name: 'Q' })).toEqual(list);
  });

  it('duplicates with a copy name and deletes', () => {
    const list = duplicateProgression([p('a', 'Bird blues', '| F7 |')], 'a', 'b');
    expect(list).toEqual([p('a', 'Bird blues', '| F7 |'), p('b', 'Bird blues copy', '| F7 |')]);
    expect(duplicateProgression(list, 'a', 'c').find((x) => x.id === 'c')!.name).toBe('Bird blues copy (2)');
    expect(removeProgression(list, 'a')).toEqual([p('b', 'Bird blues copy', '| F7 |')]);
  });

  it('parses storage defensively', () => {
    expect(parseProgressions(null)).toEqual([]);
    expect(parseProgressions([p('a', 'X'), { id: 'a', name: 'dupe', text: '' }, { id: 'b', text: 3 }, 'junk', { id: 'c', name: 'X', text: '' }]))
      .toEqual([p('a', 'X'), p('c', 'X (2)', '')]);
  });

  it('keeps each progression\'s keys, dropping junk', () => {
    let list = addProgression([], 'a', 'Blue Bossa', '| Cm7 |', { key: 'Cm', play: 'Ebm' });
    expect(list[0]).toMatchObject({ key: 'Cm', play: 'Ebm' });
    list = updateProgression(list, 'a', { play: 'all' });
    expect(list[0]).toMatchObject({ key: 'Cm', play: 'all' });
    list = updateProgression(list, 'a', { key: 'H', play: 'x' });
    expect(list[0]).toMatchObject({ key: 'Cm', play: 'all' });
    expect(duplicateProgression(list, 'a', 'b')[1]).toMatchObject({ key: 'Cm', play: 'all' });
    expect(parseProgressions([{ id: 'a', name: 'X', text: '', key: 3, play: 'Bb' }])).toEqual([{ id: 'a', name: 'X', text: '', play: 'Bb' }]);
  });

  it('maps picker values', () => {
    expect(savedId(savedValue('k1'))).toBe('k1');
    expect(savedId('blues')).toBeNull();
  });
});
