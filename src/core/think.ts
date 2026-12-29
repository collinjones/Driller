// Think: a chord renamed as a shape already known. Drop the root (the bass has it) and see what is left: over Dm7, F
// major, which starts on the chord's b3; over G7alt, A flat minor, on its b9. The chord's scale goes back to the parent it is
// a mode of (Dm7, G7 and Cmaj7: the II, V and I of C major). Each comes with how it was reached: where it starts over the chord, what each of its notes
// is there, which of the notes between the chord tones can be held (open) and which want to move (tense), and where
// the shape's notes go in the next chord. Pure data; `ui/think` draws it.
import type { Chart } from './chart';
import { describe, type Chord } from './chords';
import { APPROACH_CELLS } from './licks';
import { mod, parseNote, simpleName, spell } from './notes';
import { fits, getScale, scaleLabels, shortName, type KeyContext, type Scale, type ScaleChoice } from './scales';

type ShapeKind = 'major' | 'minor' | 'dim7' | 'aug' | 'm7b5' | '7b9';
/** Steps over the shape's own root (semitones, letter degree), what it's called, and its chord symbol's ending. */
const SHAPES: Record<ShapeKind, { steps: [number, number][]; name: string; suffix: string }> = {
  major: { steps: [[0, 1], [4, 3], [7, 5]], name: 'major triad', suffix: '' },
  minor: { steps: [[0, 1], [3, 3], [7, 5]], name: 'minor triad', suffix: 'm' },
  dim7: { steps: [[0, 1], [3, 3], [6, 5], [9, 7]], name: 'diminished 7th', suffix: 'dim7' },
  aug: { steps: [[0, 1], [4, 3], [8, 5]], name: 'augmented triad', suffix: '+' },
  m7b5: { steps: [[0, 1], [3, 3], [6, 5], [10, 7]], name: 'half-diminished', suffix: 'm7b5' },
  '7b9': { steps: [[0, 1], [4, 3], [7, 5], [10, 7], [1, 2]], name: '7b9', suffix: '7b9' },
};

type Family = 'major' | 'melodic' | 'harmonic' | 'natural';
const FAMILIES: Record<Family, { scale: string; name: string; short: string }> = {
  major: { scale: 'ionian', name: 'major', short: 'major' },
  natural: { scale: 'aeolian', name: 'natural minor', short: 'nat. min' }, // a major family's name in its relative minor key
  melodic: { scale: 'melodic-minor', name: 'melodic minor', short: 'mel. min' },
  harmonic: { scale: 'harmonic-minor', name: 'harmonic minor', short: 'harm. min' },
};
/** Each mode's parent: the family, and how far up from the chord's root its tonic is. Not here (diminished, whole tone): no parent. */
const PARENT: Record<string, [number, Family]> = {
  ionian: [0, 'major'], dorian: [10, 'major'], phrygian: [8, 'major'], lydian: [7, 'major'], mixolydian: [5, 'major'], aeolian: [3, 'major'], locrian: [1, 'major'],
  'melodic-minor': [0, 'melodic'], 'lydian-aug': [9, 'melodic'], 'lydian-dom': [7, 'melodic'], 'mixolydian-b13': [5, 'melodic'], 'locrian-2': [3, 'melodic'], altered: [1, 'melodic'],
  'harmonic-minor': [0, 'harmonic'], 'phrygian-dom': [5, 'harmonic'],
};
/** Modes that are also a familiar scale from the shape's own root, so shape and scale start on one note. */
const FROM_SHAPE: Record<string, [number, string]> = { lydian: [4, 'natural minor'], mixolydian: [7, 'Dorian'], locrian: [3, 'Dorian'] };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Dominant scales with no note to avoid (Levine, The Jazz Piano Book ch. 9): every note can be leaned on. */
const NO_AVOID = new Set(['altered', 'half-whole', 'whole-tone', 'lydian-aug']);

export interface ThinkNote { pc: number; name: string; /** What it is over the chord: b3, 5, b9. */ label: string }
/** Where a shape starts over the chord. */
export interface Start { root: string; label: string; interval: string }
export interface ThinkShape extends Start { kind: ShapeKind; sym: string; name: string; notes: ThinkNote[] }
/** The parent the chord's scale is a mode of, and which step of it the chord is on (G7: V of C major). `own`: no parent, the scale itself. */
export interface ThinkScale { root: string; step: string; name: string; short: string; notes: ThinkNote[]; own: boolean; /** The same notes from the shape's root (G7: D Dorian). */ also?: string }
/** A scale note between the chord tones: open (hold it) or tense (pass through it, or resolve it). */
export interface GapNote extends ThinkNote { tense: boolean }
/** One of the shape's notes going to the nearest chord tone of the next chord (`by`: semitones, 0 stays). */
export interface Move { from: ThinkNote; to: ThinkNote; by: number }
export interface Think { shape: ThinkShape; /** A second shape, holding a written colour the first leaves out (#11). */ colour?: ThinkShape; scale: ThinkScale; /** The chord's own scale from its root, by what each note is over the chord (9, 11, 13). */ mode: { name: string; notes: GapNote[] }; gaps: GapNote[]; moves: Move[] }

const INTERVALS = ['on the root itself', 'a half step up', 'a whole step up', 'a minor 3rd up', 'a major 3rd up', 'a 4th up',
  'a tritone up', 'a 5th up', 'a minor 6th up', 'a major 6th up', 'a whole step down', 'a half step down'];

/** The shape left over a chord, in the scale played on it: its kind, and semitones from the chord's root to its own. */
function shapeOf(c: Chord, scale: Scale): [number, ShapeKind] {
  const has = (r: number) => scale.rels.includes(r);
  if (c.type === 'dim7') return has(11) ? [11, '7b9'] : [0, 'dim7'];
  if (c.type === 'aug') return [0, 'aug'];
  if (c.dominant) {
    if (c.third === 5) return [10, has(1) ? 'minor' : 'major']; // sus: b7 9 11
    if (scale.id === 'altered') return [1, 'minor']; // b9 3 b13
    if (has(1)) return [1, 'dim7']; // b9 3 5 b7
    if (c.fifths.includes(8) || !has(7)) return [0, 'aug'];
    return [7, 'minor']; // 5 b7 9
  }
  if (c.type === 'm6') return [9, 'm7b5']; // the same four notes
  if (c.type === 'mMaj7') return [3, 'aug'];
  if (c.third === 3) return [3, c.fifths.includes(6) ? 'minor' : 'major'];
  if (c.isSixth && !has(11)) return [9, 'minor']; // a plain major chord over a scale with a b7: 6 R 3
  return [4, c.fifths.includes(8) || !has(7) ? 'major' : 'minor']; // major: 3 5 7
}

/** A root's everyday name: the chord's spelling of it, unless nobody thinks in that key (Bbb minor: A; Cb major: B). */
function everyday(name: string, minorish: boolean): string {
  const odd = name.length > 2 || /^(Cb|Fb|E#|B#)$/.test(name) || (!minorish && /^[DGA]#$/.test(name));
  return odd ? simpleName(parseNote(name).pc) : name;
}

const noteOver = (rel: number, c: Chord): ThinkNote => {
  const d = describe(c.root.pc + rel, c);
  return { pc: mod(c.root.pc + rel, 12), name: d.name, label: d.label };
};

function startOf(at: number, c: Chord, minorish: boolean): Start & { respelled: boolean } {
  const n = noteOver(at, c), root = everyday(n.name, minorish);
  return { root, label: n.label, interval: INTERVALS[at]!, respelled: root !== n.name };
}

/** A shape over a chord, from `at` semitones up. */
function buildShape(c: Chord, at: number, kind: ShapeKind): ThinkShape {
  const { respelled, ...start } = startOf(at, c, kind !== 'major');
  const def = SHAPES[kind], own = parseNote(start.root);
  // spelled as the chord spells them, so each note reads as what it is there; from its own root if that was respelled
  const notes = def.steps.map(([semis, deg]) => {
    const n = noteOver(mod(at + semis, 12), c);
    return respelled ? { ...n, name: spell(own, deg, semis) } : n;
  });
  return { ...start, kind, sym: start.root + def.suffix, name: `${start.root}${kind === '7b9' ? '' : ' '}${def.name}`, notes };
}

/** How far out Think goes, from the key's own notes to the darkest (after Russell's ladder of scales); `mine`: the player's own system, the scales the chart suggests. */
export type Dial = 'mine' | 'inside' | 'colour' | 'dark';
export const DIALS: { id: Dial; name: string }[] = [
  { id: 'mine', name: 'My system' }, { id: 'inside', name: 'Inside' }, { id: 'colour', name: 'Colourful' }, { id: 'dark', name: 'Dark' },
];

/** The scale to think of over a chord at a dial setting. The player's own pick stands, and so does a chord's written colour. */
export function dialScale(c: Chord, choice: ScaleChoice, dial: Dial, key?: KeyContext): Scale {
  if (dial === 'mine' || choice.overridden) return choice.scale;
  const major = c.type === 'maj7' || c.type === '6', altered = Object.values(c.flags).some(Boolean) || !c.fifths.includes(7);
  let id: string | undefined;
  if (dial === 'inside') {
    if (choice.suggested === 'altered') id = 'phrygian-dom'; // V of a minor key: that key's harmonic minor
    else if (c.type === 'm7' && choice.suggested === 'dorian' && key?.minor && !key.modal && key.tonic === c.root.pc) id = 'aeolian'; // its home chord: natural minor
  }
  else if (major) id = dial === 'dark' && !altered ? 'lydian-aug' : 'lydian';
  else if (c.type === 'm7b5') id = 'locrian-2';
  else if (c.type === 'm7') id = 'dorian';
  else if (c.type === '7' && c.third === 4) id = dial === 'dark' ? 'altered' : choice.suggested === 'altered' ? undefined : 'lydian-dom';
  const scale = id ? getScale(id) : null;
  if (!scale || (c.bass && !scale.rels.includes(mod(c.bass.pc - c.root.pc, 12)))) return choice.scale;
  return fits(scale, c) || id === 'lydian-aug' ? scale : choice.scale; // Lydian augmented raises a plain major chord's 5th
}

/** A stretch of different chords with one parent scale: a segment's part in it. */
export interface KeyRun { label: string; first: boolean; last: boolean }

/** For each segment, the stretch it's in (two different chords or more, one scale over them all), named as its last chord names it. */
export function keyRuns(chart: Chart, thinks: Think[]): (KeyRun | null)[] {
  const segs = chart.segments;
  const id = segs.map((s, i) => (s.chord.nc || thinks[i]!.scale.own ? '' : thinks[i]!.scale.notes.map((n) => n.pc).sort((a, b) => a - b).join()));
  const out: (KeyRun | null)[] = segs.map(() => null);
  for (let a = 0; a < segs.length;) {
    let b = a;
    while (b + 1 < segs.length && id[b + 1] === id[a]) b++;
    if (id[a] && new Set(segs.slice(a, b + 1).map((s) => s.sym)).size > 1) {
      for (let i = a; i <= b; i++) out[i] = { label: thinks[b]!.scale.short, first: i === a, last: i === b };
    }
    a = b + 1;
  }
  return out;
}

export function thinkOf(c: Chord, scale: Scale, next?: Chord, key?: KeyContext, dial: Dial = 'mine'): Think {
  const [at, kind] = shapeOf(c, scale);
  const shape = buildShape(c, at, kind);
  // a written #11 isn't in the shape: the major triad a whole step up holds it (9 #11 13; Levine's upper structure II)
  // (or one the dial brings)
  const s11 = c.flags.s11 || (dial === 'colour' && (scale.id === 'lydian' || scale.id === 'lydian-dom'));
  const colour = s11 && !c.flags.b9 && !c.flags.s9 && !c.flags.b13 && [2, 6, 9].every((r) => scale.rels.includes(r)) ? buildShape(c, 2, 'major') : undefined;

  const labels = scaleLabels(scale);
  const over = (rel: number) => labels[scale.rels.indexOf(rel)]!;
  let known: ThinkScale;
  const parent = PARENT[scale.id];
  if (parent) {
    let [up, family] = parent;
    // in a minor key, its relative major is that key's natural minor: Dm7b5, G7b9 and Cm7 are all C minor
    if (family === 'major' && key?.minor && mod(c.root.pc + up + 9, 12) === key.tonic) { up = mod(up + 9, 12); family = 'natural'; }
    const fam = FAMILIES[family], sc = getScale(fam.scale);
    const tonic = startOf(up, c, family !== 'major').root, root = parseNote(tonic);
    known = {
      root: tonic, step: ROMAN[sc.rels.indexOf(mod(-up, 12))]!, name: `${tonic} ${fam.name}`, short: `${tonic} ${fam.short}`, own: false,
      notes: sc.rels.map((r, i) => ({ pc: mod(root.pc + r, 12), name: spell(root, sc.degrees[i]!, r), label: over(mod(up + r, 12)) })),
    };
  } else {
    known = {
      root: c.root.name, step: '', name: `${c.root.name} ${scale.name}`, short: `${c.root.name} ${shortName(scale.id)}`, own: true,
      notes: scale.rels.map((r, i) => ({ pc: mod(c.root.pc + r, 12), name: spell(c.root, scale.degrees[i]!, r), label: labels[i]! })),
    };
  }

  const alt = FROM_SHAPE[scale.id];
  if (alt && mod(at - alt[0], 12) === 0 && `${shape.root} ${alt[1]}` !== known.name) known.also = `${shape.root} ${alt[1]}`;

  const tones = new Set(c.members.map((m) => mod(m.semis, 12)));
  const all = scale.rels.map((r): GapNote => ({
    ...noteOver(r, c),
    // a half step over a chord tone; a dominant's altered notes; the 3rd of a sus chord, which undoes it
    tense: !tones.has(r) && !NO_AVOID.has(scale.id) && (tones.has(mod(r - 1, 12)) || (c.dominant && [1, 3, 8].includes(r)) || (c.third === 5 && r === 4)),
  }));
  const gaps = all.filter((_, i) => !tones.has(scale.rels[i]!));
  const mode = { name: `${c.root.name} ${scale.name.replace(/ \(.*\)$/, '')}`, notes: all };

  return { shape, ...(colour && { colour }), scale: known, mode, gaps, moves: next && !next.nc ? movesInto(shape.notes, c, next) : [] };
}

/** One way into the next chord: eighth notes, the last of them its 3rd, on beat 1. */
export interface WayIn { name: string; /** When it starts, in the bar before. */ from: string; notes: { midi: number; name: string }[] }
export interface WaysIn { target: ThinkNote; ways: WayIn[] }

/** Approaches to a chord's 3rd (a sus chord's 4th), in E4-Eb5: round it, up to it, and a longer one from a whole step over it. */
export function waysInto(next: Chord, scale: Scale): WaysIn {
  const third = next.members.find((m) => m.role === 'third')!, root = parseNote(third.name);
  const pcs = scale.rels.map((r) => mod(next.root.pc + r, 12)), t = 64 + mod(root.pc - 64, 12);
  const cell = (fig: string) => APPROACH_CELLS.find((c) => c.fig === fig)!.notes(t, pcs);
  // spelled from the target, a letter over or under it: D# into E, D into Eb
  const name = (m: number) => (m === t ? third.name : everyday(m > t ? spell(root, 2, m - t) : spell(root, 7, 12 + m - t), true));
  const way = (label: string, lead: number[]): WayIn => ({
    name: label, from: lead.length === 2 ? 'from beat 4' : 'from the “and” of 3', notes: [...lead, t].map((midi) => ({ midi, name: name(midi) })),
  });
  return {
    target: { pc: root.pc, name: third.name, label: third.label },
    ways: [way('Above, then below', cell('enc-above-below')), way('Up by half steps', cell('dbl-chr-below')), way('Down, then below', [t + 2, t + 1, t - 1])],
  };
}

/** Each note to the nearest tone of the next chord; a tie falls, but the 3rd of a dominant (the leading tone) rises. */
function movesInto(notes: ThinkNote[], c: Chord, next: Chord): Move[] {
  return notes.map((from) => {
    const up = c.dominant && from.label === '3' ? 1 : -1;
    const all = next.members.map((m) => {
      const d = mod(next.root.pc + m.semis - from.pc, 12);
      return { from, to: { pc: mod(from.pc + d, 12), name: m.name, label: m.label }, by: d === 6 ? 6 * up : d > 6 ? d - 12 : d };
    });
    return all.sort((a, b) => Math.abs(a.by) - Math.abs(b.by) || (b.by - a.by) * up)[0]!;
  });
}
