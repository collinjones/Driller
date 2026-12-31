// Chord-symbol parsing and describing pitches relative to a chord.
import { mod, parseNote, spell, type SpelledNote } from './notes';

export type ChordType = 'maj7' | 'm7' | 'mMaj7' | 'm6' | '6' | '7' | '7#5' | 'aug' | 'm7b5' | 'dim7';
export type MemberRole = 'root' | 'third' | 'fifth' | 'seventh';

export interface ChordMember {
  semis: number; // above the root
  deg: number; // diatonic degree used for spelling
  label: string; // R, b3, 3, 4, 5, b5, #5, b13, b7, maj7, 6, bb7
  role: MemberRole;
  name: string; // spelled pitch name, e.g. "Cb"
}

export interface Chord {
  sym: string;
  /** N.C.: no chord (a recording's bars before the changes are given, an intro). Read as C6 by anything that needs notes; the band rests. */
  nc?: boolean;
  root: SpelledNote;
  type: ChordType;
  third: number;
  fifths: number[];
  seventh: number;
  isSixth: boolean;
  dominant: boolean;
  ninth: number; // 1 (b9), 2 or 3 (#9): used for comping
  /** Colours written in the symbol. n9 and n11 only off dominants (Am9, Cmaj9, Dm11): a G9 stays a plain dominant. */
  flags: { b9: boolean; s9: boolean; s11: boolean; b13: boolean; n13: boolean; alt: boolean; n9: boolean; n11: boolean };
  members: ChordMember[];
  guide: ChordMember[];
  guidePcs: number[];
  tonePcs: number[];
  /**
   * The voicing form the player picked for this chord in this progression (`core/formPicks`): A, the 3rd under the
   * 7th; B, the 7th under the 3rd. Suggestions keep to it and grading asks for it, where the drill has that form.
   */
  form?: 'A' | 'B';
  /**
   * The note written after a slash (Emaj7/D#: D#), when it isn't the root. The bass plays it in the root's place,
   * and a voicing that holds the root holds it instead, at the bottom (`bassPc`, `slashShape` in voicings).
   */
  bass?: SpelledNote;
  /** A half-diminished chord voiced without its 11: Think's Darkest plays Super Locrian on it, which has none (Bm7b5(no11), "no11" in the symbol). */
  no11?: boolean;
}

/** The note a bass plays for a chord: its slash bass (Emaj7/D#: D#), else its root. */
export const bassPc = (c: Chord): number => c.bass?.pc ?? c.root.pc;
/** The slash bass as semitones above the root (0: no slash, or one naming the root). */
export const bassRel = (c: Chord): number => mod(bassPc(c) - c.root.pc, 12);

/** "N.C." (or NC): no chord. */
export const NO_CHORD = /^N\.?C\.?$/i;

export function parseChord(sym: string): Chord {
  const raw = sym.trim();
  if (NO_CHORD.test(raw)) return { ...parseChord('C6'), sym: raw, nc: true };
  const m = /^([A-G])(b|#)?([^/]*)(?:\/([A-G](?:b|#)?))?$/.exec(raw);
  if (!m) throw new Error(`Can't read chord "${sym}"`);
  const root = parseNote(m[1] + (m[2] ?? ''));
  const bass = m[4] ? parseNote(m[4]) : null;
  const written = (m[3] ?? '').replace(/[()]/g, ''), no11 = /no11/.test(written), q = written.replace('no11', '');
  const has = (s: string) => q.includes(s);

  let third = 4, fifth = 7, seventh = 11, isSixth = false;
  let type: ChordType;
  let fifths: number[] | null = null;

  if (/^(m7b5|-7b5|mi7b5|min7b5|ø|h)/.test(q)) {
    type = 'm7b5'; third = 3; fifth = 6; seventh = 10;
  } else if (/^(dim|o|°)/.test(q)) {
    type = 'dim7'; third = 3; fifth = 6; seventh = 9;
  } else if (/^(maj|M|Δ|\^|ma(?![jd]))/.test(q)) { // not "madd9": that's minor
    type = 'maj7'; seventh = 11;
    if (has('#5') || has('+')) fifth = 8;
  } else if (/^(m|-|min|mi)/.test(q)) {
    third = 3;
    if (/(maj7|Maj7|M7|Δ|ma7|\^)/.test(q)) { type = 'mMaj7'; seventh = 11; }
    else if (/^(m|-|min|mi)6/.test(q)) { type = 'm6'; seventh = 9; isSixth = true; }
    else { type = 'm7'; seventh = 10; }
    if (has('b5')) fifth = 6;
  } else if (/^(\+|aug)/.test(q)) {
    fifth = 8; seventh = 10;
    type = /7|9|13/.test(q) ? '7#5' : 'aug';
  } else if (/^(7|9|11|13|alt)/.test(q)) {
    type = '7'; seventh = 10;
    if (has('sus')) third = 5;
    if (has('alt')) fifths = [6, 8];
    else {
      if (has('b5')) fifth = 6;
      if (has('#5') || has('+')) fifth = 8;
    }
  } else if (/^6/.test(q)) {
    type = '6'; seventh = 9; isSixth = true;
  } else if (/^sus/.test(q)) {
    type = '7'; third = 5; seventh = 10;
  } else if (q === '' || /^add9/.test(q)) {
    type = '6'; seventh = 9; isSixth = true; // a plain triad in a jazz chart is read as a 6 chord
  } else {
    throw new Error(`Unknown chord quality "${q}" in "${sym}"`);
  }
  if (!fifths) fifths = [fifth];
  const dominant = type === '7' || type === '7#5';

  const members: ChordMember[] = [
    { semis: 0, deg: 1, label: 'R', role: 'root', name: '' },
    { semis: third, deg: third === 5 ? 4 : 3, label: third === 3 ? 'b3' : third === 4 ? '3' : '4', role: 'third', name: '' },
    ...fifths.map((f): ChordMember =>
      f === 8 && dominant
        ? { semis: f, deg: 6, label: 'b13', role: 'fifth', name: '' }
        : { semis: f, deg: 5, label: f === 6 ? 'b5' : f === 8 ? '#5' : '5', role: 'fifth', name: '' }),
    {
      semis: seventh, deg: isSixth ? 6 : 7, role: 'seventh', name: '',
      label: isSixth ? '6' : seventh === 11 ? 'maj7' : seventh === 10 ? 'b7' : 'bb7',
    },
  ];
  for (const mb of members) mb.name = spell(root, mb.deg, mb.semis);
  const guide = members.filter((mb) => mb.role === 'third' || mb.role === 'seventh');

  return {
    sym: raw, root, type, third, fifths, seventh, isSixth, dominant,
    ninth: has('b9') || has('alt') ? 1 : has('#9') ? 3 : 2,
    flags: {
      b9: has('b9'), s9: has('#9'), s11: has('#11'), b13: has('b13'), n13: /(^|[^b])13/.test(q), alt: has('alt'),
      // a written 11 or 13 off a dominant carries the 9 under it (Dm11 = 9 and 11)
      n9: !dominant && /(^|[^b#])(9|11|13)/.test(q.replace(/^(m|-|min|mi)?(maj|ma|M|Δ|\^)?7/, '')),
      n11: !dominant && /(^|[^b#])11/.test(q),
    },
    members,
    guide,
    guidePcs: guide.map((g) => mod(root.pc + g.semis, 12)),
    tonePcs: members.map((mb) => mod(root.pc + mb.semis, 12)),
    ...(bass && bass.pc !== root.pc ? { bass } : {}),
    ...(no11 && type === 'm7b5' ? { no11 } : {}),
  };
}

export interface PitchDescription {
  label: string;
  name: string;
  member: ChordMember | null;
  rel: number;
}

/** Describe any pitch by its function over a chord ("9", "b13", "3"...), spelled from the chord root. */
export function describe(midi: number, chord: Chord): PitchDescription {
  const rel = mod(midi - chord.root.pc, 12);
  const member = chord.members.find((mb) => mb.semis === rel);
  if (member) return { label: member.label, name: member.name, member, rel };
  const table: Record<number, [string, number]> = {
    0: ['R', 1],
    1: ['b9', 2],
    2: ['9', 2],
    3: chord.third === 4 ? ['#9', 2] : ['b3', 3],
    4: ['3', 3],
    5: ['11', 4],
    6: ['#11', 4],
    7: ['5', 5],
    8: ['b13', 6], // a ♯5 is a chord member (C+, C7♯5), named above; on Bm7♭5 or C7♭5 this is the ♭13 (G, not F𝄪)
    9: [chord.isSixth ? '6' : '13', 6],
    10: ['b7', 7],
    11: ['maj7', 7],
  };
  const [label, deg] = table[rel];
  return { label, name: spell(chord.root, deg, rel), member: null, rel };
}

/** MIDI note spelled the way it functions in `chord`, with octave (e.g. "Cb4"). */
export function spellIn(midi: number, chord: Chord): string {
  const name = describe(midi, chord).name;
  const acc = (name.match(/#/g)?.length ?? 0) - (name.slice(1).match(/b/g)?.length ?? 0);
  return name + (Math.floor((midi - acc) / 12) - 1); // Cb5 is MIDI 71, B#4 is MIDI 72
}
