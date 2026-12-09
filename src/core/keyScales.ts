// The scales a key can be heard in (the Monitor's Key + Scale), grouped as the player picks them: first a family,
// then a scale in it. The four 7-note parent families (major, melodic minor, harmonic minor, harmonic major) give
// their seven modes, each the parent started on its next note; the rest are sets of 5, 6, 8 and 9 notes
// (pentatonics, blues and gospel, bebop, symmetric). Every scale is written as degree labels over its tonic
// ('1', 'b3', '#4', 'bb7'), compared with the major scale, as the player's own chart has them. Pure.
import { mod } from './notes';

/** Semitones of the major scale's degrees, the yardstick every label is measured against. */
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

export type FamilyId = 'major' | 'melodic' | 'harmonic' | 'harmonicMajor' | 'pentatonic' | 'blues' | 'bebop' | 'symmetric';

export interface KeyScale {
  /** Stored in settings: the older Monitor ids (major, minor, dorian, harmonic, melodic...) are kept as they were. */
  id: string;
  name: string;
  /** Other names it goes by. */
  aka?: string;
  family: FamilyId;
  /** Its number in a parent family (1-7); absent for the other sets. */
  mode?: number;
  /** Degree labels over the tonic, ascending: '1', '2', 'b3', '#4', 'bb7'. */
  labels: string[];
  /** Semitones over the tonic, ascending, from 0. */
  semis: number[];
  /** The letter degree (1-7) each note is spelled on. */
  degrees: number[];
  /** Spell the tonic as a minor key would (C#, F#, G#), not a major one (Db, Gb, Ab). */
  minor: boolean;
  /** The 7th chord on its tonic, for a parent family's mode (as on the chart: m7, 7#11, 7alt). */
  chord?: string;
}

export interface ScaleFamily {
  id: FamilyId;
  name: string;
  /** For the family's chip. */
  short: string;
  /** Parent families have seven modes; the others are sets of scales. */
  parent: boolean;
  scales: KeyScale[];
}

/** A label's letter degree (1-7) and semitones: 'b3' → 3, 3; '#4' → 4, 6; 'bb7' → 7, 9. */
export function parseLabel(label: string): { degree: number; semis: number } {
  const m = /^(bb|b|#|)([1-7])$/.exec(label);
  if (!m) throw new Error('Bad degree label ' + label);
  const degree = +m[2];
  const acc = { bb: -2, b: -1, '#': 1, '': 0 }[m[1] as 'bb' | 'b' | '#' | ''];
  return { degree, semis: mod(MAJOR[degree - 1] + acc, 12) };
}

/** A note's degree label from its letter degree (1-7) and semitones over the tonic: 3, 3 → 'b3'; 4, 6 → '#4'. */
export function labelOf(degree: number, semis: number): string {
  const acc = mod(semis - MAJOR[degree - 1] + 6, 12) - 6;
  return ({ '-2': 'bb', '-1': 'b', '0': '', '1': '#' } as Record<string, string>)[acc] + degree;
}

const isMinor = (labels: string[]) => labels.includes('b3') && !labels.includes('3');

function make(id: string, name: string, family: FamilyId, labels: string[], extra: Partial<KeyScale> = {}): KeyScale {
  const parsed = labels.map(parseLabel);
  return { id, name, family, labels, semis: parsed.map((p) => p.semis), degrees: parsed.map((p) => p.degree), minor: isMinor(labels), ...extra };
}

/** A parent's seven modes: each starts on the parent's next note. Names: [id, name, 7th chord, aka?]. */
function family(id: FamilyId, name: string, short: string, parent: string[], names: [string, string, string, string?][]): ScaleFamily {
  const base = parent.map((l) => parseLabel(l).semis);
  const scales = names.map(([sid, sname, chord, aka], i) => {
    const semis = base.map((_, j) => mod(base[(i + j) % 7] - base[i], 12));
    const labels = semis.map((s, j) => labelOf(j + 1, s));
    return make(sid, sname, id, labels, { mode: i + 1, ...(aka ? { aka } : {}), chord });
  });
  return { id, name, short, parent: true, scales };
}

function set(id: FamilyId, name: string, short: string, list: [string, string, string, string?][]): ScaleFamily {
  return { id, name, short, parent: false, scales: list.map(([sid, sname, labels, aka]) => make(sid, sname, id, labels.split(' '), aka ? { aka } : {})) };
}

export const SCALE_FAMILIES: ScaleFamily[] = [
  family('major', 'Major', 'Major', ['1', '2', '3', '4', '5', '6', '7'], [
    ['major', 'Ionian', 'maj7', 'Major'], ['dorian', 'Dorian', 'm7'], ['phrygian', 'Phrygian', 'm7'], ['lydian', 'Lydian', 'maj7'],
    ['mixolydian', 'Mixolydian', '7'], ['minor', 'Aeolian', 'm7', 'Natural minor'], ['locrian', 'Locrian', 'm7b5'],
  ]),
  family('melodic', 'Melodic minor', 'Mel. minor', ['1', '2', 'b3', '4', '5', '6', '7'], [
    ['melodic', 'Melodic minor', 'm(maj7)', 'Jazz minor'], ['dorian-b2', 'Dorian ♭2', 'm7', 'Phrygian ♮6'], ['lydian-aug', 'Lydian augmented', 'maj7#5', 'Lydian ♯5'],
    ['lydian-dom', 'Lydian dominant', '7#11', 'Overtone'], ['mixolydian-b6', 'Mixolydian ♭6', '7b13', 'Aeolian dominant'],
    ['locrian-n2', 'Locrian ♮2', 'm7b5', 'Half-diminished'], ['altered', 'Altered', '7alt', 'Super Locrian'],
  ]),
  family('harmonic', 'Harmonic minor', 'Harm. minor', ['1', '2', 'b3', '4', '5', 'b6', '7'], [
    ['harmonic', 'Harmonic minor', 'm(maj7)'], ['locrian-n6', 'Locrian ♮6', 'm7b5'], ['ionian-s5', 'Ionian ♯5', 'maj7#5', 'Ionian augmented'],
    ['dorian-s4', 'Dorian ♯4', 'm7#11', 'Ukrainian Dorian'], ['phrygian-dom', 'Phrygian dominant', '7b9'], ['lydian-s2', 'Lydian ♯2', 'maj7'],
    ['ultralocrian', 'Super Locrian 𝄫7', 'dim7', 'Ultralocrian'],
  ]),
  family('harmonicMajor', 'Harmonic major', 'Harm. major', ['1', '2', '3', '4', '5', 'b6', '7'], [
    ['harmonic-major', 'Harmonic major', 'maj7'], ['dorian-b5', 'Dorian ♭5', 'm7b5'], ['phrygian-b4', 'Phrygian ♭4', 'm7', 'Altered ♮5'],
    ['lydian-b3', 'Lydian ♭3', 'm(maj7)', 'Melodic minor ♯4'], ['mixolydian-b2', 'Mixolydian ♭2', '7b9'], ['lydian-aug-s2', 'Lydian augmented ♯2', 'maj7#5'],
    ['locrian-bb7', 'Locrian 𝄫7', 'dim7'],
  ]),
  set('pentatonic', 'Pentatonic', 'Pentatonic', [
    ['pent-major', 'Major pentatonic', '1 2 3 5 6'],
    ['pent-minor', 'Minor pentatonic', '1 b3 4 5 b7'],
    ['pent-m6', 'Minor 6 pentatonic', '1 b3 4 5 6', 'Dorian pentatonic'],
    ['pent-dom', 'Dominant pentatonic', '1 2 3 5 b7'],
    ['pent-b6', '♭6 pentatonic', '1 2 3 5 b6', 'Major ♭6 pentatonic'],
  ]),
  set('blues', 'Blues & gospel', 'Blues', [
    ['blues', 'Blues', '1 b3 4 b5 5 b7', 'Minor blues'],
    ['blues-3', 'Blues + ♮3', '1 b3 3 4 b5 5 b7'],
    ['blues-3-6', 'Blues + ♮3 ♮6', '1 b3 3 4 b5 5 6 b7'],
    ['gospel', 'Gospel · Sunday', '1 2 3 4 5 6', 'Major scale without the 7th'],
    ['blues-composite', 'Composite blues', '1 2 b3 3 4 b5 5 6 b7', 'Nine-note blues: major and minor blues together'],
  ]),
  set('bebop', 'Bebop', 'Bebop', [
    ['bebop-dom', 'Bebop dominant', '1 2 3 4 5 6 b7 7'],
    ['bebop-major', 'Bebop major', '1 2 3 4 5 #5 6 7', 'Barry Harris: major 6th diminished'],
    ['bebop-dorian', 'Bebop dorian', '1 2 b3 3 4 5 6 b7'],
    ['bebop-minor', 'Bebop minor', '1 2 b3 4 5 #5 6 7', 'Barry Harris: minor 6th diminished'],
  ]),
  set('symmetric', 'Symmetric', 'Symmetric', [
    ['half-whole', 'Half-whole diminished', '1 b2 #2 3 #4 5 6 b7', 'Dominant diminished'],
    ['whole-half', 'Whole-half diminished', '1 2 b3 4 b5 b6 6 7', 'Diminished'],
    ['whole-tone', 'Whole tone', '1 2 3 #4 #5 b7'],
    ['augmented', 'Augmented', '1 #2 3 5 #5 7', 'Hexatonic'],
  ]),
];
// bebop dorian holds a passing major 3rd: it's still a minor key
SCALE_FAMILIES.find((f) => f.id === 'bebop')!.scales.find((s) => s.id === 'bebop-dorian')!.minor = true;

export const KEY_SCALES: KeyScale[] = SCALE_FAMILIES.flatMap((f) => f.scales);
const BY_ID = new Map(KEY_SCALES.map((s) => [s.id, s]));

export const isKeyScale = (id: unknown): id is string => typeof id === 'string' && BY_ID.has(id);
export function keyScale(id: string): KeyScale {
  return BY_ID.get(id) ?? BY_ID.get('major')!;
}
export const familyOf = (id: string): ScaleFamily => SCALE_FAMILIES.find((f) => f.id === keyScale(id).family)!;

/**
 * A mode's parent: the family's first scale and its tonic (C Dorian ♭2: B♭ melodic minor, tonic 10); null for the
 * sets and for a parent's own first mode.
 */
export function parentOf(id: string, tonic: number): { scale: KeyScale; tonic: number } | null {
  const s = keyScale(id);
  if (!s.mode || s.mode === 1) return null;
  const f = familyOf(id);
  return { scale: f.scales[0], tonic: mod(tonic - f.scales[0].semis[s.mode - 1], 12) };
}
