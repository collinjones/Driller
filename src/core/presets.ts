// Built-in progressions, written in C and transposed with correct spelling.
import { parseNote, spell } from './notes';

export const CYCLE_KEYS = ['C', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'B', 'E', 'A', 'D', 'G'];

export interface Preset {
  id: string;
  name: string;
  template: string; // chart text, in C unless `fixed`
  defaultKey?: string;
  fixed?: boolean; // a real tune in its own key: not transposable
}

export const PRESETS: Preset[] = [
  { id: '251-long', name: 'ii–V–I major (4 bars)', template: '| Dm7 | G7 | Cmaj7 | Cmaj7 |', defaultKey: 'C' },
  { id: '251-short', name: 'ii–V–I major (2 bars)', template: '| Dm7 G7 | Cmaj7 |', defaultKey: 'C' },
  { id: '251-minor', name: 'ii–V–i minor', template: '| Dm7b5 | G7b9 | Cm7 | Cm7 |', defaultKey: 'C' },
  { id: 'turnaround', name: 'I–vi–ii–V turnaround', template: '| Cmaj7 A7 | Dm7 G7 |', defaultKey: 'C' },
  { id: 'blues', name: 'Jazz blues', template: '| C7 | F7 | C7 | Gm7 C7 | F7 | F#dim7 | C7 | A7 | Dm7 | G7 | C7 A7 | Dm7 G7 |', defaultKey: 'F' },
  { id: 'rhythm-a', name: 'Rhythm changes, A section', template: '| Cmaj7 A7 | Dm7 G7 | Em7 A7 | Dm7 G7 | Gm7 C7 | Fmaj7 Bb7 | Em7 A7 | Dm7 G7 |', defaultKey: 'Bb' },
  {
    id: 'autumn', name: 'Autumn Leaves changes (G minor)', fixed: true,
    template:
      '| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |\n' +
      '| Cm7 | F7 | Bbmaj7 | Ebmaj7 | Am7b5 | D7 | Gm7 | Gm7 |\n' +
      '| Am7b5 | D7 | Gm7 | Gm7 | Cm7 | F7 | Bbmaj7 | Ebmaj7 |\n' +
      '| Am7b5 | D7 | Gm7 C7 | Fm7 Bb7 | Am7b5 | D7 | Gm7 | Gm7 |',
  },
];

/** Transpose chart text written in C into `key`, spelling roots correctly for that key. */
export function transposeFromC(text: string, key: string): string {
  const k = parseNote(key);
  return text.replace(/(^|[\s|/])([A-G])(b|#)?/g, (_all, pre: string, letter: string, acc?: string) => {
    const n = parseNote(letter + (acc ?? ''));
    return pre + spell(k, n.letter + 1, n.pc);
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
