// Built-in progressions, written in C and transposed with correct spelling.
import { parseNote, simpleName, spell } from './notes';

export const CYCLE_KEYS = ['C', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'B', 'E', 'A', 'D', 'G'];

export interface Preset {
  id: string;
  name: string;
  template: string; // chart text, in C unless `fixed`
  defaultKey?: string;
  fixed?: boolean; // a real tune in its own key: not transposable
  home?: string; // a fixed one's key, for its chords' degrees (none: it has no one key)
}

/** One chord for 16 bars, written out each bar (a % would join the bars on the chart, and hide what each one plays). */
const held = (sym: string): string => `${`| ${sym} `.repeat(16)}|`;
/** One kind of chord a bar, round the cycle of 4ths. */
const cycle = (q: string): string => `${CYCLE_KEYS.map((k) => `| ${k}${q} `).join('')}|`;

export const PRESETS: Preset[] = [
  { id: '251-long', name: 'ii–V–I major (4 bars)', template: '| Dm7 | G7 | Cmaj7 | Cmaj7 |', defaultKey: 'C' },
  { id: '251-short', name: 'ii–V–I major (2 bars)', template: '| Dm7 G7 | Cmaj7 |', defaultKey: 'C' },
  { id: '251-minor', name: 'ii–V–i minor', template: '| Dm7b5 | G7b9 | Cm7 | Cm7 |', defaultKey: 'C' },
  { id: '251-alt', name: 'ii–V–i minor, altered', template: '| Dm7b5 | G7alt | Cm(maj7) | Cm(maj7) |', defaultKey: 'C' },
  { id: 'sus-1', name: 'Sus to I', template: '| G7sus4 | G7sus4 | Cmaj7 | Cmaj7 |', defaultKey: 'C' },
  { id: 'modal', name: 'Modal minor, up a half step (16 bars)', fixed: true, home: 'Dm', template: '| Dm7 | % | % | % | % | % | % | % | Ebm7 | % | % | % | Dm7 | % | % | % |' },
  { id: 'one-minor', name: 'One minor chord (16 bars)', template: '| Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 | Cm7 |', defaultKey: 'D' },
  { id: 'one-major', name: 'One major chord (16 bars)', template: '| Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 | Cmaj7 |', defaultKey: 'C' },
  { id: 'one-lydian', name: 'One lydian chord (16 bars)', template: '| Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 | Cmaj7#11 |', defaultKey: 'F' },
  { id: 'so-what-3', name: 'Minor, major, lydian: one shape', template: '| Am7 | Fmaj7 | Bbmaj7#11 | Am7 |', defaultKey: 'C' },
  { id: 'one-maj6', name: 'One major 6th chord (16 bars)', template: held('C6'), defaultKey: 'C' },
  { id: 'one-m6', name: 'One minor 6th chord (16 bars)', template: held('Cm6'), defaultKey: 'C' },
  { id: 'one-7', name: 'One dominant 7th chord (16 bars)', template: held('C7'), defaultKey: 'C' },
  { id: 'one-sus', name: 'One 7sus4 chord (16 bars)', template: held('C7sus4'), defaultKey: 'C' },
  { id: 'one-m7b5', name: 'One half-diminished chord (16 bars)', template: held('Cm7b5'), defaultKey: 'C' },
  { id: 'one-dim7', name: 'One diminished 7th chord (16 bars)', template: held('Cdim7'), defaultKey: 'C' },
  { id: 'one-mmaj7', name: 'One minor-major 7th chord (16 bars)', template: held('Cm(maj7)'), defaultKey: 'C' },
  { id: 'one-b9', name: 'One 13♭9 chord (16 bars)', template: held('C13b9'), defaultKey: 'C' },
  { id: 'diatonic', name: 'The seven chords of a key', template: '| Cmaj7 | Dm7 | Em7 | Fmaj7 | G7 | Am7 | Bm7b5 | Cmaj7 |', defaultKey: 'C' },
  { id: 'phrygian-1', name: 'Phrygian to I', template: '| G7sus4b9 | G7sus4b9 | Cmaj7 | Cmaj7 |', defaultKey: 'C' },
  { id: 'whole-tone', name: 'Augmented V to I', template: '| G7#5 | G7#5 | Cmaj7 | Cmaj7 |', defaultKey: 'C' },
  { id: 'passing-dim', name: 'Passing diminished chords', template: '| Cmaj7 | C#dim7 | Dm7 | D#dim7 | Em7 | A7b9 | Dm7 | G7 |', defaultKey: 'C' },
  { id: '25-25', name: 'Minor ii–V, then ii–V (4 bars)', template: '| F#m7b5 | B13b9 | Dm7 | G7 |', defaultKey: 'Bb' },
  { id: '251-tritone', name: 'ii–V a tritone away', template: '| Abm7 | Db7 | Cmaj7 | Cmaj7 |', defaultKey: 'C' },
  { id: '251-down', name: 'ii–V–I in three keys, down by whole steps', template: '| Dm7 | G7 | Cmaj7 | Cmaj7 | Cm7 | F7 | Bbmaj7 | Bbmaj7 | Bbm7 | Eb7 | Abmaj7 | Abmaj7 |', defaultKey: 'C' },
  { id: 'major-thirds', name: 'Keys a major 3rd apart', template: '| Cmaj7 Eb7 | Abmaj7 B7 | Emaj7 G7 | Cmaj7 |', defaultKey: 'C' },
  { id: 'dom-cycle', name: 'Dominants round the cycle', fixed: true, template: cycle('7') },
  { id: 'alt-cycle', name: 'Altered dominants round the cycle', fixed: true, template: cycle('7alt') },
  { id: 'b9-cycle', name: '13♭9 dominants round the cycle', fixed: true, template: cycle('13b9') },
  { id: 'vamp', name: 'Two-chord minor vamp', template: '| Cm7 | F7 | Cm7 | F7 |', defaultKey: 'C' },
  { id: 'turnaround', name: 'I–vi–ii–V turnaround', template: '| Cmaj7 A7 | Dm7 G7 |', defaultKey: 'C' },
  { id: 'blues', name: 'Jazz blues', template: '| C7 | F7 | C7 | Gm7 C7 | F7 | F#dim7 | C7 | A7 | Dm7 | G7 | C7 A7 | Dm7 G7 |', defaultKey: 'F' },
  { id: 'rhythm-a', name: 'Rhythm changes, A section', template: '| Cmaj7 A7 | Dm7 G7 | Em7 A7 | Dm7 G7 | Gm7 C7 | Fmaj7 Bb7 | Em7 A7 | Dm7 G7 |', defaultKey: 'Bb' },
  {
    id: 'autumn', name: 'Autumn Leaves changes (G minor)', fixed: true, home: 'Gm',
    template:
      '| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |\n' +
      '| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |\n' +
      '| Am7b5 | D7 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7 |\n' +
      '| Am7b5 | D7 | Gm7 C7 | Fm7 Bb7 | Am7b5 | D7 | Gm7 | Gm7 |',
  },
];

/** The kinds of chord the one-chord picker offers (Drop 2 inversions): each a built-in chart of that chord alone, its root the Key. */
export const ONE_CHORDS: { preset: string; quality: string; name: string }[] = [
  { preset: 'one-major', quality: 'maj7', name: 'Major 7th' },
  { preset: 'one-7', quality: '7', name: 'Dominant 7th' },
  { preset: 'one-minor', quality: 'm7', name: 'Minor 7th' },
  { preset: 'one-m7b5', quality: 'm7b5', name: 'Half-diminished' },
  { preset: 'one-dim7', quality: 'dim7', name: 'Diminished 7th' },
  { preset: 'one-maj6', quality: '6', name: 'Major 6th' },
  { preset: 'one-m6', quality: 'm6', name: 'Minor 6th' },
  { preset: 'one-mmaj7', quality: 'm(maj7)', name: 'Minor-major 7th' },
  { preset: 'one-sus', quality: '7sus4', name: 'Dominant 7th, suspended 4th' },
];

/** Transpose chart text written in C into `key`, spelling roots correctly for that key. */
export function transposeFromC(text: string, key: string): string {
  const k = parseNote(key);
  return text.replace(/(^|[\s|/])([A-G])(b|#)?/g, (_all, pre: string, letter: string, acc?: string) => {
    const n = parseNote(letter + (acc ?? ''));
    const to = spell(k, n.letter + 1, n.pc);
    return pre + (/bb|##/.test(to) ? simpleName(parseNote(to).pc, !to.includes('#')) : to); // no double flats or sharps as roots
  });
}

/** Chart text for a preset. `key` is a key name, 'all' (cycle of fourths) or undefined (default key). */
export function presetChartText(presetId: string, key?: string): string {
  const p = PRESETS.find((x) => x.id === presetId);
  if (!p) throw new Error('Unknown preset ' + presetId);
  if (p.fixed) return p.template;
  if (key === 'all') return CYCLE_KEYS.map((k) => transposeFromC(p.template, k).trim()).join('\n');
  return transposeFromC(p.template, key ?? p.defaultKey ?? 'C').trim();
}
