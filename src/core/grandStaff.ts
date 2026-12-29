// The notes held, on a grand staff: middle C and up on the treble staff, below it on the bass. Each note keeps the name
// the Monitor reads it by; its accidental shows only where the key signature doesn't already say it. Notes far off a
// staff are written an octave (or two) nearer, under an 8va. Pure; ui/notation draws it.
import { keySpellings, tonicName, type KeyCtx } from './chordId';
import { keyScale } from './keyScales';
import { MAJOR_KEYS, MINOR_KEYS } from './keys';
import { mod, parseNote } from './notes';
import { keyAccidentals } from './notation';

export interface StaffNote {
  midi: number;
  letter: string; // 'c'
  acc: string; // as spelled: '', 'b', '##'
  octave: number; // as written (an 8va taken off)
  show: string; // the accidental to draw: '', 'b', '#', 'n'…
}
export interface StaffPart {
  notes: StaffNote[]; // lowest first
  /** Octaves the notes sound above (+) or below (-) where they're written: 1 = 8va, -1 = 8vb. */
  shift: number;
}
export interface GrandStaff { key: string; treble: StaffPart; bass: StaffPart }

const MIDDLE_C = 60;
/** Written higher than E6 or lower than C2, notes hang on too many ledger lines to read. */
const TOP = 88, BOTTOM = 36;

/**
 * The signature a key is written with: a major mode's is its parent's (D Dorian: C), any other scale's the plain major or
 * minor key on its tonic. '' = none (no key, or one no signature is written for).
 */
export function signatureOf(k: KeyCtx | null): string {
  if (!k) return '';
  const sc = keyScale(k.mode);
  if (sc.family === 'major' && sc.mode) {
    const parent = keySpellings(k)[mod(8 - sc.mode, 7)];
    return MAJOR_KEYS.includes(parent) || ['F#', 'C#', 'Cb'].includes(parent) ? parent : '';
  }
  const name = tonicName(k) + (sc.minor ? 'm' : '');
  return (sc.minor ? MINOR_KEYS : MAJOR_KEYS).includes(name) ? name : '';
}

/** Notes (MIDI, with the name each is read by) as a grand staff shows them, under the signature `key`. */
export function grandStaff(notes: readonly { midi: number; name: string }[], key = ''): GrandStaff {
  const sig = keyAccidentals(key || undefined);
  const part = (ns: { midi: number; name: string }[], shift: number): StaffPart => {
    const placed = ns.map(({ midi, name }) => {
      const p = parseNote(name), letter = name[0].toLowerCase(), acc = name.slice(1);
      return { midi, letter, acc, octave: Math.floor((midi - p.acc) / 12) - 1 - shift, show: '' }; // Cb5 is MIDI 71
    });
    for (const n of placed) {
      // two forms of one note (D and D♯ on C7♯9): both say which they are
      const twin = placed.some((m) => m !== n && m.letter === n.letter && m.octave === n.octave && m.acc !== n.acc);
      if (twin || n.acc !== (sig[n.letter] ?? '')) n.show = n.acc || 'n';
    }
    return { notes: placed, shift };
  };
  const sorted = [...notes].sort((a, b) => a.midi - b.midi);
  const hi = sorted.filter((n) => n.midi >= MIDDLE_C), lo = sorted.filter((n) => n.midi < MIDDLE_C);
  let up = 0, down = 0;
  if (hi.length) while (hi[hi.length - 1].midi - 12 * up > TOP && hi[0].midi - 12 * (up + 1) >= MIDDLE_C) up++;
  if (lo.length) while (lo[0].midi + 12 * down < BOTTOM && lo[lo.length - 1].midi + 12 * (down + 1) < MIDDLE_C) down++;
  return { key, treble: part(hi, up), bass: part(lo, down ? -down : 0) };
}
