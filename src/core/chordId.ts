// Naming the chord a player holds: every reading of a set of notes as a chord symbol, most likely first. Pure.
// Each pitch class (and, for rootless voicings, a root that isn't played) is tried as the root; the notes are read
// as 3rd, 5th, 7th and tensions over it, named the jazz way (Cmaj9, G7b9b13, F6/9, Dm11, C/E), and scored on how
// natural that reading is: the root in the bass, plain tensions, a real 3rd. A key, if set, prefers readings in it,
// spells the notes as they are in it, and gives each reading its Roman numeral (ii7, V7/vi, bVII7).
import { mod, parseNote, spell, type SpelledNote } from './notes';
import { MAJOR_KEYS, MINOR_KEYS } from './keys';

export type ScaleMode = 'major' | 'minor' | 'dorian' | 'phrygian' | 'lydian' | 'mixolydian' | 'locrian' | 'harmonic' | 'melodic';

export const SCALE_MODES: { id: ScaleMode; name: string; semis: number[]; minor: boolean }[] = [
  { id: 'major', name: 'Major', semis: [0, 2, 4, 5, 7, 9, 11], minor: false },
  { id: 'minor', name: 'Minor', semis: [0, 2, 3, 5, 7, 8, 10], minor: true },
  { id: 'dorian', name: 'Dorian', semis: [0, 2, 3, 5, 7, 9, 10], minor: true },
  { id: 'phrygian', name: 'Phrygian', semis: [0, 1, 3, 5, 7, 8, 10], minor: true },
  { id: 'lydian', name: 'Lydian', semis: [0, 2, 4, 6, 7, 9, 11], minor: false },
  { id: 'mixolydian', name: 'Mixolydian', semis: [0, 2, 4, 5, 7, 9, 10], minor: false },
  { id: 'locrian', name: 'Locrian', semis: [0, 1, 3, 5, 6, 8, 10], minor: true },
  { id: 'harmonic', name: 'Harmonic minor', semis: [0, 2, 3, 5, 7, 8, 11], minor: true },
  { id: 'melodic', name: 'Melodic minor', semis: [0, 2, 3, 5, 7, 9, 11], minor: true },
];
export const isScaleMode = (m: unknown): m is ScaleMode => SCALE_MODES.some((x) => x.id === m);
const modeOf = (m: ScaleMode) => SCALE_MODES.find((x) => x.id === m)!;

/** A key to hear chords in: its tonic (pitch class) and mode. */
export interface KeyCtx { tonic: number; mode: ScaleMode }

/** The tonic as it's spelled in this mode: the major-key names (Db, Gb) or the minor-key ones (C#, F#). */
export function tonicName(k: KeyCtx): string {
  const list = modeOf(k.mode).minor ? MINOR_KEYS.map((n) => n.slice(0, -1)) : MAJOR_KEYS;
  return list[mod(k.tonic, 12)];
}

/** The key's scale, as pitch classes. */
export const scalePcs = (k: KeyCtx): number[] => modeOf(k.mode).semis.map((s) => mod(k.tonic + s, 12));

/** What a note is over a root, and the diatonic degree it's spelled on. */
const LABEL: Record<string, number> = { R: 1, b9: 2, '9': 2, '#9': 2, b3: 3, '3': 3, '4': 4, '11': 4, '#11': 4, b5: 5, '5': 5, '#5': 5, b13: 6, '6': 6, '13': 6, bb7: 7, b7: 7, maj7: 7 };

export interface ChordTone { midi: number; label: string; name: string; outside: boolean }

export interface ChordReading {
  /** ASCII symbol (Cmaj9, G7b9b13, C/E); `ui/format.pretty()` adds ♭ ♯. */
  symbol: string;
  root: number;
  rootName: string;
  /** Not played: a rootless voicing, named for the root it implies. */
  rootless: boolean;
  /** The quality without tensions or bass: maj7, 7, m7, m7b5, dim7, 6, m6, sus4, 7sus4, '', m, dim, +... */
  quality: string;
  /** Each note held, low to high, named over the root. */
  tones: ChordTone[];
  /** Lower is likelier. */
  score: number;
  /** In a key: its Roman numeral (ii7, V7/vi, bVII7) and whether every note is in the key's scale. */
  numeral?: string;
  diatonic?: boolean;
}

const DEFAULT_ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
/** The degree (0-based, from the tonic) a chromatic root is spelled on: flats (bII bIII bV bVI bVII), but #IV off dominants. */
const CHROMA_DEG: Record<number, number> = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 };

/** Spellings that read badly out of context: a double flat or sharp, or B#, E#, Cb, Fb outside a key that has them. */
function awkward(name: string, key: KeyCtx | null | undefined): boolean {
  if (/bb|##/.test(name.slice(1))) return true;
  if (!['B#', 'E#', 'Cb', 'Fb'].includes(name)) return false;
  return !key || !keySpellings(key).includes(name);
}

/** The key's scale, spelled (D E F# G A B C# in D major). */
function keySpellings(key: KeyCtx): string[] {
  const tonic = parseNote(tonicName(key));
  return modeOf(key.mode).semis.map((s, i) => spell(tonic, i + 1, s));
}

/** A root's name: as it is in the key (diatonic, or as a flat/sharp degree of it), or a plain one with no key. */
function rootSpelling(pc: number, key: KeyCtx | null | undefined, dominant: boolean): SpelledNote {
  if (!key) return parseNote(DEFAULT_ROOTS[pc]);
  const tonic = parseNote(tonicName(key));
  const rel = mod(pc - key.tonic, 12);
  const semis = modeOf(key.mode).semis;
  let deg = semis.indexOf(rel);
  if (deg < 0) {
    const major = SCALE_MODES[0].semis;
    deg = major.includes(rel) ? major.indexOf(rel) : rel === 6 && !dominant ? 3 : CHROMA_DEG[rel];
  }
  const name = spell(tonic, deg + 1, rel);
  if (awkward(name, key)) return parseNote(DEFAULT_ROOTS[pc]);
  return parseNote(name);
}

/** With rootless voicings on: a voicing with no root beats one with the root in the bass (-2). */
const ROOTLESS_BONUS = -3;
/** The colours that make three notes a rootless voicing (a 3rd, a 7th and one of these). */
const THREE_NOTE_COLOURS = new Set(['b9', '9', '#9', '#11', 'b13', '13']);

/** The notes read over one root (relative pitch classes), or null if they make no sense as a chord. */
interface Reading { quality: string; symbol: string; labels: Map<number, string>; score: number; third: number | null; seventh: number | null }

function readOver(rel: Set<number>, rootPlayed: boolean, bassRel: number, rootless: boolean): Reading | null {
  const h = (n: number) => rel.has(n);
  const labels = new Map<number, string>();
  if (rootPlayed) labels.set(0, 'R');
  let score = 0;

  // the 3rd: a major 3rd wins (a minor 3rd beside it is the #9)
  const third = h(4) ? 4 : h(3) ? 3 : null;
  const sharp9 = third === 4 && h(3);
  if (third) labels.set(third, third === 4 ? '3' : 'b3');

  // the 7th (both: the maj7 is a stray)
  let seventh: number | null = h(10) ? 10 : h(11) ? 11 : null;
  if (h(10) && h(11)) score += 4;
  if (seventh) labels.set(seventh, seventh === 10 ? 'b7' : 'maj7');

  // the 5th
  let fifth: number | null = h(7) ? 7 : null;
  if (!fifth && third === 3 && h(6)) fifth = 6; // diminished
  if (!fifth && third === 4 && h(8) && !(seventh === 10 && (h(1) || h(3)))) fifth = 8; // augmented (G7b9 with a b13 is altered, not +)
  if (!fifth && third === 4 && h(6) && seventh !== 11 && !h(2) && !h(9)) fifth = 6; // b5 (on maj7, or with a 9, 13 or 6, it's the #11)
  if (fifth) labels.set(fifth, fifth === 7 ? '5' : fifth === 6 ? 'b5' : '#5');

  // a 6th (or the dim7's bb7) where there's no 7th
  let sixth = false;
  if (!seventh && h(9) && third) {
    if (third === 3 && fifth === 6) { seventh = 9; labels.set(9, 'bb7'); } else { sixth = true; labels.set(9, '6'); }
  }

  // no 3rd: suspended (the 4th, else the 2nd, takes its place)
  let sus = '';
  if (!third) {
    if (h(5)) { sus = 'sus4'; labels.set(5, '4'); } else if (h(2)) { sus = 'sus2'; labels.set(2, '9'); }
  }

  // tensions: whatever is left
  const ext: string[] = [];
  const name = (n: number, l: string) => { if (h(n) && !labels.has(n)) { labels.set(n, l); ext.push(l); } };
  name(1, 'b9'); name(2, '9'); if (sharp9) name(3, '#9'); name(5, '11'); name(6, '#11'); name(8, 'b13'); name(9, '13');
  for (const n of rel) if (!labels.has(n)) return null;

  const dom = third === 4 && seventh === 10;
  // ---- the quality
  let q: string;
  if (third === 4) {
    q = seventh === 11 ? (fifth === 8 ? 'maj7#5' : 'maj7') : seventh === 10 ? (fifth === 8 ? '7#5' : fifth === 6 ? '7b5' : '7')
      : sixth ? '6' : fifth === 8 ? '+' : fifth === 6 ? 'b5' : '';
  } else if (third === 3) {
    q = fifth === 6 ? (seventh === 10 ? 'm7b5' : seventh === 9 ? 'dim7' : seventh === 11 ? 'dim(maj7)' : 'dim')
      : seventh === 11 ? 'm(maj7)' : seventh === 10 ? 'm7' : sixth ? 'm6' : 'm';
  } else if (sus) {
    q = seventh === 10 ? '7' + sus : seventh === 11 ? 'maj7' + sus : sixth ? '6' + sus : sus;
  } else {
    q = seventh === 10 ? '7(no3)' : seventh === 11 ? 'maj7(no3)' : fifth === 7 && rel.size <= 2 ? '5' : '(no3)';
  }

  // ---- how natural it is
  const minor = third === 3;
  const cost: Record<string, number> = {
    '9': 0.4, '13': 0.6, '11': minor || sus ? 0.6 : 3, '#11': minor ? 2 : 0.8,
    b9: dom ? 0.8 : 3, '#9': dom ? 0.9 : 3, b13: dom ? 0.8 : 3.5,
  };
  for (const e of ext) score += cost[e];
  if (!seventh && ext.length) score += 1.2 * (ext.length - (ext[0] === '9' ? 1 : 0)); // an add9 is common; more added notes aren't
  if (ext.includes('13') && ext.includes('b13')) score += 3;
  if (ext.includes('9') && (ext.includes('b9') || ext.includes('#9'))) score += 1;
  if (!third) score += sus ? 1.5 : 3;
  if (!fifth && rootPlayed) score += seventh || sixth ? 0.3 : 0.5; // a rootless voicing drops the 5th as a rule
  if (!rootPlayed && sixth) score += 1; // rootless 6 chords are rarer than rootless 7ths (Bb D E A: C13, not Gm6/9)
  score += ({ dim: 0.8, '+': 1, 'm(maj7)': 0.5, '7#5': 0.3, dim7: 0.3, b5: 1.5, '7b5': 0.8, 'maj7#5': 1, 'dim(maj7)': 3 } as Record<string, number>)[q] ?? 0;
  if (!rootPlayed) score += rootless ? ROOTLESS_BONUS : 5;
  else if (bassRel === 0) score -= 2;
  else {
    const l = labels.get(bassRel)!;
    score += ['3', 'b3', '4', '5', 'b5', '#5', 'b7', 'maj7', '6', 'bb7'].includes(l) ? 1 : 2.5;
  }

  // ---- the symbol: the highest plain tension stands for the 7th (C13, Dm11), the rest are added
  const alters = ext.filter((e) => e.startsWith('b') || e.startsWith('#'));
  const plain = ext.filter((e) => !alters.includes(e));
  let sym = q;
  if (seventh === 10 || seventh === 11) {
    const top = plain.includes('13') ? '13' : plain.includes('11') && (minor || sus) ? '11' : plain.includes('9') ? '9' : '';
    const over = plain.filter((e) => +e > +top || (e === '11' && !(minor || sus)));
    if (top) sym = sym.replace('7', top);
    sym += over.map((e) => (e === '11' ? '(add11)' : e)).join('') + alters.join('');
  } else if (sixth) {
    if (plain.includes('9')) sym = sym.replace('6', '6/9');
    sym += plain.filter((e) => e !== '9').map((e) => 'add' + e).join('') + alters.join('');
  } else if (ext.length) {
    const adds = ext.map((e) => 'add' + e);
    sym = q === 'm' ? 'm' + adds.map((a) => `(${a})`).join('') : q + adds.join('');
  }
  return { quality: q, symbol: sym, labels, score, third, seventh };
}

/** The diatonic 7th chord's quality on each degree of a mode (maj7, m7, 7, m7b5, dim7, m(maj7), maj7#5). */
function diatonicQuality(semis: number[], deg: number): string {
  const at = (i: number) => mod(semis[(deg + i) % 7] - semis[deg], 12);
  const [t, f, s] = [at(2), at(4), at(6)];
  if (t === 4) return f === 8 ? 'maj7#5' : s === 11 ? 'maj7' : '7';
  return f === 6 ? (s === 10 ? 'm7b5' : 'dim7') : s === 11 ? 'm(maj7)' : 'm7';
}

/** Readings scoring worse than this are listed only if there's nothing better. */
const MAX_SCORE = 6.5;

const NUMERALS = ['I', 'bII', 'II', 'bIII', 'III', 'IV', '#IV', 'V', 'bVI', 'VI', 'bVII', 'VII'];

/** The numeral's quality mark: ii7, V7, Imaj7, viiø7, vii°7, III+, Isus4. */
function numeralSuffix(q: string): string {
  return ({ m7b5: 'ø7', dim7: '°7', dim: '°', m7: '7', m: '', m6: '6', 'm(maj7)': '(maj7)', '+': '+', b5: '(b5)' } as Record<string, string>)[q] ?? q;
}

function numeralOf(rel: number, q: string, minorish: boolean, dominant: boolean): string {
  let n = NUMERALS[rel];
  if (rel === 6 && dominant) n = 'bV';
  return (minorish ? n.toLowerCase() : n) + numeralSuffix(q);
}

export interface IdentifyOpts {
  /**
   * Hear voicings as rootless (a left hand over a bass player): a voicing holding a 3rd and a 7th (or 6th), and a
   * colour if it's only three notes, is named for the root it implies first (E G B D: Cmaj9, not Em7).
   */
  rootless?: boolean;
  /**
   * The root is this pitch class, played or not (the Monitor: Rootless with a key set, the key's tonic). The reading
   * over it comes first, whatever it holds, with no slash bass (a bass player has the root); two notes are enough
   * (E Bb over C: C7). The others follow as usual.
   */
  root?: number;
}

/**
 * Every reading of the notes held as a chord, likeliest first (at most `max`). Needs three different pitch classes;
 * fewer (a single note, an interval) give none: see `intervalName`.
 */
export function identifyChord(midis: readonly number[], key?: KeyCtx | null, max = 5, opts: IdentifyOpts = {}): ChordReading[] {
  const notes = [...new Set(midis)].sort((a, b) => a - b);
  const pcs = [...new Set(notes.map((m) => mod(m, 12)))];
  const fixed = opts.root === undefined ? null : mod(opts.root, 12);
  if (pcs.length < (fixed === null ? 3 : 2)) return [];
  const bass = mod(notes[0], 12);
  const scale = key ? scalePcs(key) : null;
  const semis = key ? modeOf(key.mode).semis : null;
  const out: ChordReading[] = [];
  // a plain triad (major, minor, sus) over one of its notes: never heard as a rootless voicing
  const triad = pcs.length === 3 && pcs.some((r) => {
    const set = pcs.map((p) => mod(p - r, 12)).sort((a, b) => a - b).join();
    return ['0,4,7', '0,3,7', '0,5,7', '0,2,7'].includes(set);
  });

  for (let root = 0; root < 12; root++) {
    const played = pcs.includes(root);
    const given = root === fixed; // the root the player named: read over it whatever the notes are
    if (pcs.length < 3 && !given) continue;
    const rel = new Set(pcs.map((p) => mod(p - root, 12)));
    // a root not played is only heard under a rootless voicing: a 3rd and a 7th (or 6th), at least three notes
    if (!given && !played && !((rel.has(3) || rel.has(4)) && (rel.has(10) || rel.has(11) || rel.has(9)))) continue;
    if (!given && !played && rel.has(3) && rel.has(4)) continue; // ... with one clear 3rd
    const r = readOver(rel, played, mod(bass - root, 12), !!opts.rootless);
    if (!r) continue;
    // three notes are a rootless voicing only with a 7th and a colour (E Bb D: C9; F B E: G13): never a triad (C E G
    // isn't Am7), a 6 chord's 3 6 9, or a sus triad (C F G isn't Dm11)
    if (!given && !played && pcs.length === 3 && (triad || !(r.seventh === 10 || r.seventh === 11))) continue;
    if (!given && !played && pcs.length === 3 && ![...r.labels.values()].some((l) => THREE_NOTE_COLOURS.has(l))) continue;
    const dominant = r.third === 4 && r.seventh === 10;
    const rs = rootSpelling(root, key, dominant);
    let score = r.score;

    let numeral: string | undefined;
    let diatonic: boolean | undefined;
    if (key && scale && semis) {
      const deg = mod(root - key.tonic, 12);
      const inScale = scale.includes(root);
      diatonic = pcs.every((p) => scale.includes(p));
      if (!inScale) score += played ? 1 : 1.5;
      if (diatonic) score -= 0.5;
      const d = semis.indexOf(deg);
      if (d >= 0) {
        const dq = diatonicQuality(semis, d);
        if (r.quality === dq || (dq === '7' && r.quality === '7sus4') || r.quality.replace('6', 'maj7') === dq) score -= 0.5;
      }
      numeral = numeralOf(deg, r.quality, r.third === 3 && !r.quality.startsWith('+'), dominant);
      // a secondary dominant: a dominant (or vii°7) leading to a chord of the key other than I
      if ((dominant || r.quality === '7#5' || r.quality === '7b5') && deg !== 7) {
        const to = mod(deg - 7, 12);
        const td = semis.indexOf(to);
        if (td > 0 && !diatonicQuality(semis, td).startsWith('m7b5') && !diatonicQuality(semis, td).startsWith('dim')) {
          const tq = diatonicQuality(semis, td);
          numeral = 'V' + numeralSuffix(r.quality) + '/' + numeralOf(to, '', /^m(?!aj)/.test(tq), false);
        }
      }
    }

    const tones: ChordTone[] = notes.map((m) => {
      const label = r.labels.get(mod(m - root, 12))!;
      return { midi: m, label, name: spell(rs, LABEL[label], mod(m - root, 12)), outside: !!scale && !scale.includes(mod(m, 12)) };
    });
    const bassName = awkward(tones[0].name, key) ? noteName(notes[0], key) : tones[0].name; // C+/C, not E+/B#
    // over a given root the bass player has it: the voicing's lowest note isn't an inversion
    const symbol = rs.name + r.symbol + (played && bass !== root && !given ? '/' + bassName : '');
    out.push({ symbol, root, rootName: rs.name, rootless: !played, quality: r.quality, tones, score: Math.round(score * 100) / 100, numeral, diatonic });
  }
  out.sort((a, b) => +(b.root === fixed) - +(a.root === fixed) || a.score - b.score || +a.rootless - +b.rootless);
  // far-fetched readings (stacks of added notes, a tension in the bass) are left out
  // with a given root, its reading is first even if far-fetched: the player said what the root is
  return out.filter((r, i) => i === 0 || r.score <= MAX_SCORE).slice(0, max);
}

const INTERVALS = ['unison', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone', 'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th'];

/** Two notes: the interval between them ("major 3rd", "minor 10th" past the octave, "octave"). */
export function intervalName(a: number, b: number): string {
  const d = Math.abs(b - a);
  if (d === 0) return 'unison';
  if (d === 12) return 'octave';
  if (d > 12 && d < 24) {
    const compound: Record<number, string> = { 1: 'minor 9th', 2: 'major 9th', 3: 'minor 10th', 4: 'major 10th', 5: '11th', 6: 'tritone + octave', 7: '12th', 8: 'minor 13th', 9: 'major 13th', 10: 'minor 14th', 11: 'major 14th' };
    return compound[d - 12];
  }
  return d > 12 ? INTERVALS[d % 12] + ' (+' + Math.floor(d / 12) + ' oct)' : INTERVALS[d];
}

/** A single note's name: as it is in the key, if one is set. */
export function noteName(midi: number, key?: KeyCtx | null): string {
  return rootSpelling(mod(midi, 12), key, false).name;
}
