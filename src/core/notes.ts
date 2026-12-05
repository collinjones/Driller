// Pitch classes, note spelling and names.

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const NAT_PC = [0, 2, 4, 5, 7, 9, 11];

export const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** A spelled note without octave, e.g. Bb = { letter: 6, acc: -1, pc: 10 }. */
export interface SpelledNote {
  letter: number; // index into LETTERS
  acc: number; // -2..2
  pc: number; // 0..11
  name: string;
}

export function parseNote(name: string): SpelledNote {
  const m = /^([A-G])(bb|##|b|#)?$/.exec(name);
  if (!m) throw new Error('Bad note name: ' + name);
  const letter = LETTERS.indexOf(m[1] as (typeof LETTERS)[number]);
  const accStr = m[2] ?? '';
  const acc = { '': 0, b: -1, bb: -2, '#': 1, '##': 2 }[accStr] ?? 0;
  return { letter, acc, pc: mod(NAT_PC[letter] + acc, 12), name };
}

function accString(acc: number): string {
  return ({ [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' } as Record<number, string>)[acc] ?? '';
}

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

export function simpleName(pc: number, preferFlats = true): string {
  return (preferFlats ? FLAT_NAMES : SHARP_NAMES)[mod(pc, 12)];
}

export function midiName(midi: number, preferFlats = true): string {
  return simpleName(midi, preferFlats) + (Math.floor(midi / 12) - 1);
}

/** Spell the note `degree` (1-based diatonic number) and `semis` semitones above `root`. */
export function spell(root: SpelledNote, degree: number, semis: number): string {
  const letter = mod(root.letter + degree - 1, 7);
  const target = mod(root.pc + semis, 12);
  const acc = mod(target - NAT_PC[letter] + 6, 12) - 6;
  if (Math.abs(acc) > 2) return simpleName(target, root.acc < 0);
  return LETTERS[letter] + accString(acc);
}
