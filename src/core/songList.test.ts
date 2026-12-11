import { describe, expect, it } from 'vitest';
import type { IRealSong } from './ireal';
import { filterSortSongs, formLengths, keyRank, titleSortKey } from './songList';

const song = (title: string, composer: string, style: string, key: string): IRealSong => ({ title, composer, style, key, bpm: 0, music: '' });
const songs = [
  song('The Song Is You', 'Jerome Kern', 'Medium Swing', 'C'),
  song('Blue Monk', 'Thelonious Monk', 'Medium Swing', 'Bb'),
  song('Autumn Leaves', 'Joseph Kosma', 'Medium Swing', 'Gm'),
  song('Waltz for Debby', 'Bill Evans', 'Waltz', 'F'),
  song('Monk\'s Dream', 'Thelonious Monk', 'Medium Up Swing', 'C'),
  song('Footprints', 'Wayne Shorter', 'Waltz', 'Cm'),
];
const bars = [32, 12, 32, 48, 32, 24];
const titles = (ix: number[]) => ix.map((i) => songs[i].title);

describe('the Standards list, filtered and sorted', () => {
  it('sorts by title leaving off a leading The', () => {
    expect(titleSortKey('The Song Is You')).toBe('Song Is You');
    expect(titles(filterSortSongs(songs, {}, 'title'))).toEqual(['Autumn Leaves', 'Blue Monk', 'Footprints', 'Monk\'s Dream', 'The Song Is You', 'Waltz for Debby']);
  });

  it('filters by style, composer, and key: one, or any major or minor', () => {
    expect(titles(filterSortSongs(songs, { style: 'Waltz' }, 'title'))).toEqual(['Footprints', 'Waltz for Debby']);
    expect(titles(filterSortSongs(songs, { composer: 'Thelonious Monk' }, 'title'))).toEqual(['Blue Monk', 'Monk\'s Dream']);
    expect(titles(filterSortSongs(songs, { key: 'minor' }, 'title'))).toEqual(['Autumn Leaves', 'Footprints']);
    expect(filterSortSongs(songs, { key: 'major' }, 'title')).toHaveLength(4);
    expect(titles(filterSortSongs(songs, { key: 'C' }, 'title'))).toEqual(['Monk\'s Dream', 'The Song Is You']);
    expect(titles(filterSortSongs(songs, { style: 'Medium Swing', key: 'minor' }, 'title'))).toEqual(['Autumn Leaves']);
  });

  it('filters by form length once counted, other lengths too; waits for the count', () => {
    const lens = formLengths(bars, 2);
    expect(lens).toEqual([32]);
    expect(titles(filterSortSongs(songs, { bars: '32' }, 'title', bars, lens))).toEqual(['Autumn Leaves', 'Monk\'s Dream', 'The Song Is You']);
    expect(titles(filterSortSongs(songs, { bars: 'other' }, 'title', bars, lens))).toEqual(['Blue Monk', 'Footprints', 'Waltz for Debby']);
    expect(filterSortSongs(songs, { bars: '32' }, 'title', null)).toHaveLength(6);
  });

  it('sorts by key C to B, major before minor; by length either way; by composer', () => {
    expect(keyRank('C')).toBeLessThan(keyRank('Cm'));
    expect(keyRank('Cm')).toBeLessThan(keyRank('Db'));
    expect(keyRank('')).toBeGreaterThan(keyRank('B'));
    expect(filterSortSongs(songs, {}, 'key').map((i) => songs[i].key)).toEqual(['C', 'C', 'Cm', 'F', 'Gm', 'Bb']);
    expect(filterSortSongs(songs, {}, 'bars', bars).map((i) => bars[i])).toEqual([12, 24, 32, 32, 32, 48]);
    expect(filterSortSongs(songs, {}, 'bars-desc', bars).map((i) => bars[i])).toEqual([48, 32, 32, 32, 24, 12]);
    expect(filterSortSongs(songs, {}, 'composer').map((i) => songs[i].composer)[0]).toBe('Bill Evans');
  });
});
