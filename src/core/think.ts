// Think: a chord renamed as a shape already known. Drop the root (the bass has it) and see what is left: over Dm7, F
// major, which starts on the chord's b3; over G7, B diminished, on its 3rd; over G7alt, F half-diminished, on its b7. The chord's scale goes back to the parent it is
// a mode of (Dm7, G7 and Cmaj7: the II, V and I of C major). Each comes with how it was reached: where it starts over the chord, what each of its notes
// is there, which of the notes between the chord tones can be held (open) and which want to move (tense), and where
// the shape's notes go in the next chord. Pure data; `ui/think` draws it.
import { parseChartText, type Chart } from './chart';
import { describe, parseChord, type Chord } from './chords';
import { APPROACH_CELLS } from './licks';
import { darken, respell } from './reharm';
import { mod, parseNote, simpleName, spell } from './notes';
import { cadenceKey, chartScales, fits, getScale, localKey, scaleLabels, shortName, type KeyContext, type Scale, type ScaleChoice } from './scales';

type ShapeKind = 'major' | 'minor' | 'dim' | 'dim7' | 'aug' | 'm7b5' | '7b9';
/** Steps over the shape's own root (semitones, letter degree), what it's called, and its chord symbol's ending. */
const SHAPES: Record<ShapeKind, { steps: [number, number][]; name: string; suffix: string }> = {
  major: { steps: [[0, 1], [4, 3], [7, 5]], name: 'major triad', suffix: '' },
  minor: { steps: [[0, 1], [3, 3], [7, 5]], name: 'minor triad', suffix: 'm' },
  dim: { steps: [[0, 1], [3, 3], [6, 5]], name: 'diminished triad', suffix: '°' },
  dim7: { steps: [[0, 1], [3, 3], [6, 5], [9, 7]], name: 'diminished 7th', suffix: '°7' },
  aug: { steps: [[0, 1], [4, 3], [8, 5]], name: 'augmented triad', suffix: '+' },
  m7b5: { steps: [[0, 1], [3, 3], [6, 5], [10, 7]], name: 'half-diminished', suffix: 'm7b5' },
  '7b9': { steps: [[0, 1], [4, 3], [7, 5], [10, 7], [1, 2]], name: '7b9', suffix: '7b9' },
};

type Family = 'major' | 'melodic' | 'harmonic' | 'harmonicMajor' | 'natural';
const FAMILIES: Record<Family, { scale: string; name: string; short: string }> = {
  major: { scale: 'ionian', name: 'major', short: 'major' },
  natural: { scale: 'aeolian', name: 'natural minor', short: 'nat. min' }, // a major family's name in its relative minor key
  melodic: { scale: 'melodic-minor', name: 'melodic minor', short: 'mel. min' },
  harmonic: { scale: 'harmonic-minor', name: 'harmonic minor', short: 'harm. min' },
  harmonicMajor: { scale: 'harmonic-major', name: 'harmonic major', short: 'harm. maj' },
};
/** Each mode's parent: the family, and how far up from the chord's root its tonic is. Not here (diminished, whole tone): no parent. */
const PARENT: Record<string, [number, Family]> = {
  ionian: [0, 'major'], dorian: [10, 'major'], phrygian: [8, 'major'], lydian: [7, 'major'], mixolydian: [5, 'major'], aeolian: [3, 'major'], locrian: [1, 'major'],
  'melodic-minor': [0, 'melodic'], 'lydian-aug': [9, 'melodic'], 'lydian-dom': [7, 'melodic'], 'mixolydian-b13': [5, 'melodic'], 'locrian-2': [3, 'melodic'], altered: [1, 'melodic'], 'super-locrian': [1, 'melodic'],
  'harmonic-minor': [0, 'harmonic'], 'locrian-6': [10, 'harmonic'], 'phrygian-dom': [5, 'harmonic'], 'harmonic-major': [0, 'harmonicMajor'],
};
/** Modes that are also a familiar scale from the shape's own root, so shape and scale start on one note. */
const FROM_SHAPE: Record<string, [number, string]> = { lydian: [4, 'natural minor'], locrian: [3, 'Dorian'] };
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Dominant scales with no note to avoid (Levine, The Jazz Piano Book ch. 9): every note can be leaned on. */
const NO_AVOID = new Set(['altered', 'half-whole', 'whole-tone', 'lydian-aug']);

export interface ThinkNote { pc: number; name: string; /** What it is over the chord: b3, 5, b9. */ label: string }
/** Where a shape starts over the chord. */
export interface Start { root: string; label: string; interval: string }
export interface ThinkShape extends Start { kind: ShapeKind; sym: string; name: string; notes: ThinkNote[] }
/** The parent the chord's scale is a mode of, and which step of it the chord is on (G7: V of C major). `own`: no parent, the scale itself. */
export interface ThinkScale { root: string; step: string; name: string; short: string; notes: ThinkNote[]; own: boolean; /** The same notes from the shape's root (Am7b5: C Dorian). */ also?: string }
/** A scale note between the chord tones: open (hold it) or tense (pass through it, or resolve it). */
export interface GapNote extends ThinkNote { tense: boolean }
/** One of the shape's notes going to the nearest chord tone of the next chord (`by`: semitones, 0 stays). */
export interface Move { from: ThinkNote; to: ThinkNote; by: number }
export interface Think { shape: ThinkShape; /** A second shape, for colour: it holds a #11 the first leaves out, or an altered dominant's #9 and b13. */ colour?: ThinkShape; scale: ThinkScale; /** The chord's own scale from its root, by what each note is over the chord (9, 11, 13). */ mode: { name: string; notes: GapNote[] }; gaps: GapNote[]; moves: Move[] }

const INTERVALS = ['on the root itself', 'a half step up', 'a whole step up', 'a minor 3rd up', 'a major 3rd up', 'a 4th up',
  'a tritone up', 'a 5th up', 'a minor 6th up', 'a major 6th up', 'a whole step down', 'a half step down'];

/** The shape left over a chord, in the scale played on it: its kind, and semitones from the chord's root to its own. */
function shapeOf(c: Chord, scale: Scale): [number, ShapeKind] {
  const has = (r: number) => scale.rels.includes(r);
  if (c.type === 'dim7') return has(11) ? [11, '7b9'] : [0, 'dim7'];
  if (c.type === 'aug') return [0, 'aug'];
  if (c.dominant) {
    if (c.third === 5) return [10, has(1) ? 'minor' : 'major']; // sus: b7 9 11
    if (scale.id === 'altered') return [10, 'm7b5']; // b7 b9 3 b13: the minor triad on the b9 with the b7 under it, as without it there's no tritone and it sounds like that minor chord
    if (has(1)) return [1, 'dim7']; // b9 3 5 b7
    if (c.fifths.includes(8) || !has(7)) return [0, 'aug'];
    return [4, 'dim']; // 3 5 b7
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
function buildShape(c: Chord, at: number, kind: ShapeKind, ownNames = false): ThinkShape {
  const { respelled, ...start } = startOf(at, c, kind !== 'major');
  const def = SHAPES[kind], own = parseNote(start.root);
  // spelled as the chord spells them, so each note reads as what it is there; from its own root if that was respelled, or asked for (Db F Ab over F7, not G#)
  const notes = def.steps.map(([semis, deg]) => {
    const n = noteOver(mod(at + semis, 12), c);
    return respelled || ownNames ? { ...n, name: spell(own, deg, semis) } : n;
  });
  // over an altered chord, no Fb, Cb or Bbb among them: Gb A C E over Ab7alt
  if (kind === 'm7b5' && c.dominant) for (const n of notes) n.name = everyday(n.name, true);
  return { ...start, kind, sym: start.root + def.suffix, name: `${start.root}${kind === '7b9' ? '' : ' '}${def.name}`, notes };
}

/** How far out Think goes (after Russell's ladder of scales), from `mine`, the key's own scales (a chord's written colours aside), to the darkest, which also swaps chords (`reharm.darken`: the app does it to the chart). */
export type Dial = 'mine' | 'colour' | 'dark' | 'darkest';
export const DIALS: { id: Dial; name: string }[] = [
  { id: 'mine', name: 'Inside' }, { id: 'colour', name: 'Colourful' }, { id: 'dark', name: 'Dark' }, { id: 'darkest', name: 'Darkest' },
];

/** Whether a dominant's symbol alters it: a b9, #9 or b13, an altered 5th, alt. */
const writtenAltered = (c: Chord): boolean => c.flags.alt || c.flags.b9 || c.flags.s9 || c.flags.b13 || !c.fifths.includes(7);

/** Whether a dominant goes to a minor chord a 4th up, held over bars or on another bass first (Eb7/G Eb7 Abm7), round the form. */
function toMinor(chart: Chart, i: number): boolean {
  const segs = chart.segments, root = segs[i]!.chord.root.pc;
  for (let k = 1; k < segs.length; k++) {
    const c = segs[(i + k) % segs.length]!.chord;
    if (c.dominant && c.root.pc === root) continue;
    return !c.nc && mod(c.root.pc - root, 12) === 5 && (c.third === 3 || c.type === 'dim7');
  }
  return false;
}

/**
 * For `dialScale`: whether a dominant goes to a minor chord (`toMinor`), and
 * whether a major chord takes its #4 on Colourful: only where that note is in the key it sits in (C major: F's B, Ab's D),
 * never on the song's home chord, or one just arrived at by its own V. A chord held over bars is one chord.
 */
export function raises(chart: Chart, i: number, home?: KeyContext): boolean {
  const segs = chart.segments;
  if (segs[i]!.chord.dominant) return toMinor(chart, i);
  while (i > 0 && segs[i - 1]!.sym === segs[i]!.sym) i--;
  const root = segs[i]!.chord.root.pc;
  if (home?.tonic === root) return false;
  const key = cadenceKey(chart, i, home);
  return key.tonic !== root && getScale(key.minor ? 'aeolian' : 'ionian').rels.includes(mod(root + 6 - key.tonic, 12));
}

/**
 * Whether a chord is in a vamp of a minor 7th and the plain dominant a 4th up, there and back (Bbm7 Eb7 Bbm7 Eb7, the end of
 * Triste): that V never resolves, so past Inside both take one scale, the minor's melodic minor. A last V that does resolve
 * (Dm7 G7 Dm7 G7 Cmaj7) is out of it.
 */
export function vamps(chart: Chart, i: number): boolean {
  const segs = chart.segments, at = segs[i]!.chord;
  const minor = (c: Chord) => !c.nc && c.type === 'm7', dom = (c: Chord) => !c.nc && c.type === '7' && c.third === 4 && !writtenAltered(c);
  if (!minor(at) && !dom(at)) return false;
  const ii = minor(at) ? at.root.pc : mod(at.root.pc + 7, 12);
  const isIn = (k: number) => { const c = segs[k]?.chord; return !!c && ((minor(c) && c.root.pc === ii) || (dom(c) && c.root.pc === mod(ii + 5, 12))); };
  let a = i, b = i;
  while (isIn(a - 1)) a--;
  while (isIn(b + 1)) b++;
  const after = segs[(b + 1) % segs.length]!.chord;
  if (!after.nc && after.root.pc === mod(ii + 10, 12)) while (b >= a && dom(segs[b]!.chord)) b--;
  let changes = 0;
  for (let k = a + 1; k <= b; k++) if (segs[k]!.chord.root.pc !== segs[k - 1]!.chord.root.pc) changes++;
  return i <= b && changes >= 2;
}

/** The most bars a ii is held and still heard as leading into its V: longer, it's a place of its own, and keeps the key's scale. */
const II_BARS = 2;
/**
 * A chord that shares one scale with its neighbours, and which: a `vamps` past Inside; on Colourful the ii of any plain ii-V
 * (Cm7 F7: C melodic minor, the V's Lydian dominant); on Inside and Colourful a minor ii-V with nothing altered written
 * (Bm7b5 E7 Am7: A harmonic minor). Null: none.
 */
export function oneScale(chart: Chart, i: number, dial: Dial): string | null {
  const segs = chart.segments, c = segs[i]!.chord;
  if (dial !== 'mine' && vamps(chart, i)) return c.type === 'm7' ? 'melodic-minor' : 'lydian-dom';
  if (c.nc || dial === 'dark' || dial === 'darkest') return null;
  // the stretch of one chord (over any bass) from k, either way
  const held = (k: number, by: 1 | -1) => { const at = segs[k]!.chord; while (segs[k + by] && segs[k + by]!.chord.root.pc === at.root.pc && segs[k + by]!.chord.type === at.type) k += by; return k; };
  const v = (x: Chord, ii: Chord) => !x.nc && x.type === '7' && x.third === 4 && !writtenAltered(x) && mod(x.root.pc - ii.root.pc, 12) === 5;
  const inMinor = (k: number) => fits(getScale('phrygian-dom'), segs[k]!.chord) && toMinor(chart, k);
  const last = held(i, 1), after = (last + 1) % segs.length, first = held(i, -1);
  if (c.type === 'm7b5') return v(segs[after]!.chord, c) && inMinor(after) ? 'locrian-6' : null;
  if (c.type === '7') { const before = segs[(first - 1 + segs.length) % segs.length]!.chord; return before.type === 'm7b5' && v(c, before) && inMinor(i) ? 'phrygian-dom' : null; }
  return dial === 'colour' && c.type === 'm7' && v(segs[after]!.chord, c) && segs[last]!.bar - segs[first]!.bar < II_BARS ? 'melodic-minor' : null;
}

/** The scale to think of over a chord at a dial setting (`raise`, from `raises`: a major chord may take its #4 on Colourful; a dominant goes to a minor chord, for Inside; `one`, from `oneScale`). The player's own pick stands, and so does a chord's written colour. */
export function dialScale(c: Chord, choice: ScaleChoice, dial: Dial, raise: boolean, one: string | null = null): Scale {
  if (choice.overridden) return choice.scale;
  // shared with its neighbours (a melodic minor's major 7th isn't the m7's own: a note to pass through there)
  if (one && (!c.bass || getScale(one).rels.includes(mod(c.bass.pc - c.root.pc, 12)))) return getScale(one);
  // Inside: a plain V into a minor chord, held or not, takes that chord's harmonic minor (Eb7 into Abm7: Ab
  // natural minor with the G raised), never its major; one with a written 9 or 13, which that lacks, stays Mixolydian
  if (dial === 'mine') {
    if (writtenAltered(c) || (choice.scale.id !== 'altered' && !(raise && c.type === '7' && c.third === 4))) return choice.scale;
    const holds = (s: Scale) => fits(s, c) && (!c.bass || s.rels.includes(mod(c.bass.pc - c.root.pc, 12)));
    return [getScale('phrygian-dom'), getScale('mixolydian')].find(holds) ?? choice.scale;
  }
  const major = c.type === 'maj7' || c.type === '6', altered = Object.values(c.flags).some(Boolean) || !c.fifths.includes(7);
  const dark = dial === 'dark' || dial === 'darkest';
  let id: string | undefined;
  if (major) id = !dark && !altered && !raise ? undefined : !dark || altered ? 'lydian' : dial === 'darkest' && c.type === 'maj7' ? 'harmonic-major' : 'lydian-aug';
  else if (c.type === 'm7b5') id = dial !== 'darkest' ? 'locrian-2' : c.flags.n11 ? 'locrian' : 'super-locrian'; // a written 11 isn't in it
  // a minor 7th keeps the chart's scale, its key's own (Dorian on a ii or at home, Aeolian on a vi, Phrygian on a iii): Dorian on each broke up long stretches of one key
  else if (c.type === '7' && c.third === 4) id = dark ? 'altered' : 'lydian-dom'; // Colourful into a minor chord too; one written altered doesn't fit it, and stays
  const scale = id ? getScale(id) : null;
  if (!scale || (c.bass && !scale.rels.includes(mod(c.bass.pc - c.root.pc, 12)))) return choice.scale;
  return fits(scale, c) || id === 'lydian-aug' ? scale : choice.scale; // Lydian augmented raises a plain major chord's 5th
}

/**
 * A plain chord with the dial's scale written into it, for the band's piano to voice: G7 on Lydian dominant is G7#11, on
 * altered G7alt, on Phrygian dominant (Inside, into a minor chord) G7b9b13; Cmaj7 on Lydian Cmaj7#11, on Lydian augmented Cmaj7#5. One with colours of its own stays, and so does one
 * whose plain voicing already keeps to the scale (minor 7ths, harmonic major). A half-diminished chord on Super Locrian
 * loses its 11, a half step over the scale's 4: Bm7b5(no11).
 */
export function dialChord(c: Chord, scale: Scale): Chord {
  if (scale.id === 'super-locrian' && c.type === 'm7b5' && !c.no11) return { ...parseChord(c.sym.replace(/(\/.*)?$/, '(no11)$1')), ...(c.form && { form: c.form }) };
  const { n9: _n9, ...colours } = c.flags;
  if (c.nc || c.fifths.length !== 1 || c.fifths[0] !== 7 || Object.values(colours).some(Boolean)) return c;
  const q = c.type === '7' && c.third === 4 ? ({ 'lydian-dom': '7#11', altered: '7alt', 'phrygian-dom': '7b9b13' } as Record<string, string>)[scale.id]
    : c.type === 'maj7' ? ({ lydian: 'maj7#11', 'lydian-aug': 'maj7#5' } as Record<string, string>)[scale.id] : undefined;
  if (!q) return c;
  return { ...parseChord(`${c.root.name}${q}${c.bass ? `/${c.bass.name}` : ''}`), ...(c.form && { form: c.form }) };
}

/** The chord to voice at a setting: `dialChord` on its scale; on Inside a scale the player picked leaves the chord as written. */
export const voicedChord = (c: Chord, choice: ScaleChoice, dial: Dial, raise: boolean, one: string | null = null): Chord =>
  (dial === 'mine' && choice.overridden ? c : dialChord(c, dialScale(c, choice, dial, raise, one)));

/**
 * The chart to voice on the dial (Comping, and Together's left hand under Targets): every plain chord in its colours, so what
 * is suggested, shown and graded is the scale named under it. One chord for one (positions still fit). 13 → alt's halves stay
 * as Reharm made them: Dark would alter the natural one. `choices`: the chart's scales, the player's picks in them.
 */
export function dialChart(chart: Chart, choices: ScaleChoice[], dial: Dial, home?: KeyContext): Chart {
  return respell(chart, chart.segments.map((s, i) => (s.added === 'tension' ? s.sym : voicedChord(s.chord, choices[i]!, dial, raises(chart, i, home), oneScale(chart, i, dial)).sym)), 'dial');
}

/** The dial's rules by example: a kind of chord, one in a cadence, and its scale at each setting (worked out, never written down here). */
export interface DialRow { kind: string; sym: string; to: string; cells: { dial: Dial; mode: string; parent: string; same: boolean; /** The chord it turns into there. */ swap?: string }[] }
const DIAL_EXAMPLES: [kind: string, text: string, at: number][] = [
  ['Major, at home', '| Dm7 | G7 | Cmaj7 |', 2],
  ['Major, the IV', '| Cmaj7 | Fmaj7 | Dm7 | G7 |', 1],
  ['Minor 7th, the II', '| Dm7 | G7 | Cmaj7 |', 0],
  ['Minor 7th, the VI', '| Am7 | Dm7 | G7 | Cmaj7 |', 0],
  ['Dominant, to major', '| Dm7 | G7 | Cmaj7 |', 1],
  ['Dominant, to minor', '| Am7 | E7 | Am7 |', 1],
  ['Half-diminished, minor II–V', '| Bm7b5 | E7 | Am7 |', 0],
];
export function dialRows(): DialRow[] {
  return DIAL_EXAMPLES.map(([kind, text, at]) => {
    const written = parseChartText(text), was = written.segments[at]!.chord, inside = dialScale(was, chartScales(written)[at]!, 'mine', false, oneScale(written, at, 'mine'));
    const next = written.segments[at + 1]?.chord;
    return { kind, sym: was.sym, to: (was.dominant || at === 0 && was.type === 'm7') && next ? next.sym : '', cells: DIALS.map(({ id }) => {
      const chart = id === 'darkest' ? darken(written, { loop: false }) : written, c = chart.segments[at]!.chord;
      const sc = dialScale(c, chartScales(chart)[at]!, id, raises(chart, at), oneScale(chart, at, id));
      return { dial: id, mode: `${c.root.name} ${shortName(sc.id)}`, parent: thinkOf(c, sc, next, localKey(chart, at), id).scale.short, same: sc === inside, ...(c.sym !== was.sym && { swap: c.sym }) };
    }) };
  });
}

/** A stretch of chords with one parent scale (one chord alone too): a segment's part in it. */
export interface KeyRun { label: string; /** the scale's notes, from its tonic */ notes: string[]; /** over two different chords or more */ many: boolean; first: boolean; last: boolean; /** How far its root is from the stretch before's. */ move?: Way }

/** How far a stretch's root is from the one before it, the shorter way; none on the same root. */
function runMove(a: KeyRun, b: KeyRun): Way | undefined {
  const up = mod(parseNote(b.notes[0]!).pc - parseNote(a.notes[0]!).pc, 12);
  return up ? wayTo(up) : undefined;
}

/** For each segment, the stretch it's in (one scale over it all), named as its last chord names it; null on N.C. */
export function keyRuns(chart: Chart, thinks: Think[]): (KeyRun | null)[] {
  const segs = chart.segments;
  const id = segs.map((s, i) => (s.chord.nc ? '' : thinks[i]!.scale.notes.map((n) => n.pc).sort((a, b) => a - b).join()));
  const out: (KeyRun | null)[] = segs.map(() => null);
  let before: KeyRun | null = null; // across N.C. too
  for (let a = 0; a < segs.length;) {
    let b = a;
    while (b + 1 < segs.length && id[b + 1] === id[a]) b++;
    if (id[a]) {
      const many = new Set(segs.slice(a, b + 1).map((s) => s.sym)).size > 1;
      for (let i = a; i <= b; i++) out[i] = { label: thinks[b]!.scale.short, notes: thinks[b]!.scale.notes.map((n) => n.name), many, first: i === a, last: i === b };
      const move = before && runMove(before, out[a]!);
      if (move) for (let i = a; i <= b; i++) out[i]!.move = move;
      before = out[a]!;
    }
    a = b + 1;
  }
  return out;
}

/** An interval and its direction, never more than a tritone. */
export interface Way { by: string; down: boolean }
const wayTo = (up: number): Way => ({ by: STEPS[up > 6 ? 12 - up : up]!, down: up > 6 });
const STEPS = ['R', 'b2', '2', 'b3', '3', '4', 'b5', '5', 'b6', '6', 'b7', '7'];
/** `Start` of the band's scale, and why it's that one: the chord is its `step` (ii). `scale`: its name, as the band has it. */
export interface ScaleStart extends Start { step: string; scale: string; /** The shorter way there: a 2nd down, not a b7th up. */ way: Way }
/** The parent scale from the chord: Dm7 is the ii of C major, whose root is its b7, a whole step down. Null where the scale is the chord's own. */
export function scaleStart(c: Chord, t: Think, run?: KeyRun | null): ScaleStart | null {
  if (t.scale.own) return null;
  const root = run?.notes[0] ?? t.scale.root, up = mod(parseNote(root).pc - c.root.pc, 12);
  const at = (run?.notes ?? t.scale.notes.map((n) => n.name)).findIndex((n) => parseNote(n).pc === c.root.pc), roman = ROMAN[at] ?? '';
  const step = (c.third === 3 ? roman.toLowerCase() : roman) + (c.type === 'm7b5' ? 'ø' : c.type === 'dim7' ? '°' : '');
  return { root, label: STEPS[up]!, interval: INTERVALS[up]!, step, scale: run?.label ?? t.scale.short, way: wayTo(up) };
}

/** One blues scale over a stretch, as it sits on one of its chords. */
export interface OneBlues { /** Ab blues */ name: string; notes: GapNote[]; /** The chord's 3rd, to end a phrase on: what tells the chords apart. */ aim: ThinkNote; /** The 3rd is one of the scale's notes. */ aimIn: boolean; /** The two chords, home first. */ home: string; upper: string; /** Why one scale: the upper is a tritone sub (a half step up), or both are chords of one blues (I7 IV7, or V7). */ why: 'sub' | 'blues' }
const BLUES: [number, number][] = [[0, 1], [3, 3], [5, 4], [6, 4], [7, 5], [10, 7]];

/**
 * Two dominants a half step apart, there and back (Ab7 A7 Ab7, Windows): the upper is the tritone sub of the lower's V, so the
 * lower is home and its blues scale covers both: on the upper 9 3 11 #11 13, and its major 7th, the one real clash. For each
 * segment, that scale, or null. The same for the I7 and IV7 (or V7) of the key (`tonicAt` a segment; else the first chord's) there and back: a
 * blues, its scale over both. Not on Dark or Darkest, nor a chord with a b9 or b13: the upper's 9 and 13 would clash.
 */
export function bluesOver(chart: Chart, dial: Dial, tonicAt?: (seg: number) => number | undefined): (OneBlues | null)[] {
  const segs = chart.segments, out: (OneBlues | null)[] = segs.map(() => null);
  if (dial === 'dark' || dial === 'darkest') return out;
  const plain = (c: Chord) => !c.nc && c.type === '7' && c.third === 4 && !c.flags.alt && !c.flags.b9 && !c.flags.b13;
  for (let a = 0; a < segs.length;) {
    // the longest stretch from here on two roots a half step or a 4th apart, and how often it changes between them
    const first = segs[a]!.chord;
    let b = a, changes = 0, other: Chord | undefined;
    while (plain(first) && b + 1 < segs.length) {
      const c = segs[b + 1]!.chord, pc = c.root.pc;
      if (!plain(c)) break;
      if (pc !== first.root.pc) {
        if (other ? pc !== other.root.pc : ![1, 5, 7, 11].includes(mod(pc - first.root.pc, 12))) break;
        other ??= c;
      }
      if (pc !== segs[b]!.chord.root.pc) changes++;
      b++;
    }
    const apart = other ? mod(other.root.pc - first.root.pc, 12) : 0, sub = apart === 1 || apart === 11, tonic = tonicAt?.(a) ?? segs[0]!.chord.root.pc;
    const firstHome = sub ? apart === 1 : first.root.pc === tonic;
    if (!other || changes < 2 || (!sub && !firstHome && other.root.pc !== tonic)) { a++; continue; }
    const [home, upper] = firstHome ? [first, other] : [other, first];
    // over the other chord, the notes a half step over its 3rd or root, or its major 7th
    const rub = !sub && mod(upper.root.pc - home.root.pc, 12) === 5 ? [6, 10] : [0, 6];
    for (let i = a; i <= b; i++) {
      const c = segs[i]!.chord, over = c.root.pc === upper.root.pc;
      const notes = BLUES.map(([r, deg]): GapNote => {
        const n = noteOver(mod(home.root.pc + r - c.root.pc, 12), c);
        return { ...n, name: spell(home.root, deg, r), tense: over && rub.includes(r) };
      });
      const third = c.members.find((m) => m.role === 'third')!, pc = mod(c.root.pc + third.semis, 12);
      out[i] = { name: `${home.root.name} blues`, notes, aim: { pc, name: third.name, label: third.label }, aimIn: notes.some((n) => n.pc === pc), home: home.sym, upper: upper.sym, why: sub ? 'sub' : 'blues' };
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
  const s11 = c.flags.s11 || (dial !== 'mine' && (scale.id === 'lydian' || scale.id === 'lydian-dom'));
  // an altered dominant: the major triad on its b13 (b13 R #9), in the same melodic minor. Over a shell it leaves the 3rd to the left hand
  // on Inside only where the symbol is altered: a plain G7 played altered (a run, a scale picked) keeps to its one triad
  const altered = scale.id === 'altered' && (dial !== 'mine' || writtenAltered(c));
  const colour = altered ? buildShape(c, 8, 'major', true) : s11 && !c.flags.b9 && !c.flags.s9 && !c.flags.b13 && [2, 6, 9].every((r) => scale.rels.includes(r)) ? buildShape(c, 2, 'major') : undefined;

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
    ...(scale.id === 'super-locrian' && r === 4 && { name: spell(c.root, 4, 4), label: 'b11' }), // not a major 3rd: the chord has its b3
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
