// Chord scales (modes): what each scale is, which ones fit a chord, and the one to suggest for a chord where it
// sits in the changes (as iReal Pro suggests one). The player may override the suggestion chord by chord.
import { pageBeat, type Chart, type Segment } from './chart';
import type { Chord } from './chords';
import { resolvesTo } from './voicingShapes';
import { mod, spell } from './notes';
import { labelOf } from './keyScales';

export interface Scale {
  id: string;
  name: string;
  /** Semitones above the root, ascending, from 0. */
  rels: number[];
  /** Letter degree (1-based) of each step, for spelling (Db Dorian has a Cb, not a B). */
  degrees: number[];
  /** Its whole name, when it isn't built on the chord's root (a pentatonic: "G major pentatonic" over Dm7). */
  title?: string;
}

const S = (id: string, name: string, rels: number[], degrees = [1, 2, 3, 4, 5, 6, 7]): Scale => ({ id, name, rels, degrees });

export const SCALES: Scale[] = [
  S('ionian', 'Ionian (major)', [0, 2, 4, 5, 7, 9, 11]),
  S('dorian', 'Dorian', [0, 2, 3, 5, 7, 9, 10]),
  S('phrygian', 'Phrygian', [0, 1, 3, 5, 7, 8, 10]),
  S('lydian', 'Lydian', [0, 2, 4, 6, 7, 9, 11]),
  S('mixolydian', 'Mixolydian', [0, 2, 4, 5, 7, 9, 10]),
  S('aeolian', 'Aeolian (natural minor)', [0, 2, 3, 5, 7, 8, 10]),
  S('locrian', 'Locrian', [0, 1, 3, 5, 6, 8, 10]),
  S('super-locrian', 'Super Locrian', [0, 1, 3, 4, 6, 8, 10]), // altered's notes, spelled over a half-diminished chord
  S('melodic-minor', 'Melodic minor', [0, 2, 3, 5, 7, 9, 11]),
  S('harmonic-minor', 'Harmonic minor', [0, 2, 3, 5, 7, 8, 11]),
  S('harmonic-major', 'Harmonic major', [0, 2, 4, 5, 7, 8, 11]),
  S('locrian-2', 'Locrian ♮2', [0, 2, 3, 5, 6, 8, 10]),
  S('locrian-6', 'Locrian ♮6', [0, 1, 3, 5, 6, 9, 10]),
  S('lydian-aug', 'Lydian augmented', [0, 2, 4, 6, 8, 9, 11]),
  S('lydian-dom', 'Lydian dominant', [0, 2, 4, 6, 7, 9, 10]),
  S('phrygian-dom', 'Phrygian dominant (♭9 ♭13)', [0, 1, 4, 5, 7, 8, 10]),
  S('mixolydian-b13', 'Mixolydian ♭13', [0, 2, 4, 5, 7, 8, 10]),
  S('altered', 'Altered', [0, 1, 3, 4, 6, 8, 10], [1, 2, 2, 3, 4, 6, 7]),
  S('half-whole', 'Half-whole diminished', [0, 1, 3, 4, 6, 7, 9, 10], [1, 2, 2, 3, 4, 5, 6, 7]),
  S('whole-half', 'Whole-half diminished', [0, 2, 3, 5, 6, 8, 9, 11], [1, 2, 3, 4, 5, 6, 7, 7]),
  S('whole-tone', 'Whole tone', [0, 2, 4, 6, 8, 10], [1, 2, 3, 4, 6, 7]),
];

const BY_ID: Record<string, Scale> = Object.fromEntries(SCALES.map((s) => [s.id, s]));
export const isScale = (id: unknown): id is string => typeof id === 'string' && id in BY_ID;
export function getScale(id: string): Scale {
  const s = BY_ID[id];
  if (!s) throw new Error('Unknown scale ' + id);
  return s;
}

/** Short names for the chart, under each chord. */
const SHORT: Record<string, string> = {
  ionian: 'Ionian', aeolian: 'Aeolian', 'melodic-minor': 'Mel. minor', 'harmonic-minor': 'Harm. minor', 'harmonic-major': 'Harm. major', 'lydian-aug': 'Lydian ♯5',
  'lydian-dom': 'Lydian ♭7', 'phrygian-dom': 'Phryg. dom.', 'mixolydian-b13': 'Mixo ♭13', 'half-whole': 'H–W dim', 'whole-half': 'W–H dim',
};
export const shortName = (id: string): string => SHORT[id] ?? getScale(id).name;

/** The scale's notes over a chord's root, spelled: ['D', 'E', 'F', 'G', 'A', 'B', 'C']. */
export function scaleNames(scale: Scale, chord: Chord): string[] {
  return scale.rels.map((r, i) => spell(chord.root, scale.degrees[i], r));
}

/** The scale's degree labels against the major scale: Dorian 1 2 b3 4 5 6 b7, altered 1 b2 #2 3 #4 b6 b7. */
export const scaleLabels = (scale: Scale): string[] => scale.rels.map((r, i) => labelOf(scale.degrees[i], r));

/** Pitch classes of a scale built on a chord's root. */
export const scalePcs = (scale: Scale, chord: Chord): number[] => scale.rels.map((r) => mod(chord.root.pc + r, 12));

/**
 * Does the scale hold the chord? Its 3rd and 7th always, every tension written in the symbol, and its 5th, except
 * on a dominant with nothing written, or an altered 9 or 13, where altering the 5th (altered, whole tone) is the player's choice.
 */
export function fits(scale: Scale, c: Chord): boolean {
  const has = (r: number) => scale.rels.includes(mod(r, 12));
  if (scale.id === (c.type === 'm7b5' ? 'altered' : 'super-locrian')) return false; // the same notes: one name for each kind of chord
  if (!has(c.third) || !has(c.seventh)) return false;
  const plainDom = c.type === '7' && c.third === 4 && c.fifths.length === 1 && c.fifths[0] === 7 && !Object.values(c.flags).some(Boolean);
  const f = c.flags;
  // nor on one with a written b9, #9 or b13: melodic minor a half step up (altered) goes over all of them
  const alteredDom = c.type === '7' && c.third === 4 && c.fifths[0] === 7 && (f.b9 || f.s9 || f.b13) && !f.n13;
  if (!plainDom && !alteredDom && !c.fifths.every(has)) return false;
  if ((f.b9 && !has(1)) || (f.s9 && !has(3)) || (f.s11 && !has(6)) || (f.b13 && !has(8)) || (f.n13 && !has(9))) return false;
  // a natural 9 wanted unless the symbol says otherwise (a 9 or 13 chord without b9/#9)
  if (/(^|[^b#])(9|13)/.test(c.sym.replace(/^[A-G][b#]?/, '')) && !f.b9 && !f.s9 && !f.alt && !has(2)) return false;
  return true;
}

/** Scales that fit a chord, the suggested one first. */
export function scalesFor(c: Chord, suggested?: string): Scale[] {
  const ok = SCALES.filter((s) => fits(s, c));
  if (suggested && isScale(suggested)) ok.sort((a, b) => Number(b.id === suggested) - Number(a.id === suggested));
  return ok;
}

export interface KeyContext { tonic: number; minor: boolean }
const MINOR = new Set(['m7', 'm6', 'mMaj7']);
const isMinorish = (c: Chord) => MINOR.has(c.type) || c.type === 'm7b5' || c.type === 'dim7';

/**
 * The scale to suggest for a chord: by its quality and tensions, where it resolves (`next`), and the key it's in.
 * - m7: Dorian; a minor key's home chord too (Aeolian's b6 is a half step over the 5th); Phrygian as iii and Aeolian as vi of a major key, unless it's the ii of a ii–V.
 * - maj7 / 6: Ionian; Lydian as IV of a major key or bVI of a minor one, or with a #11.
 * - dominant: Mixolydian; into a minor chord, altered (melodic minor a half step up: one scale for every altered V, and without the 4th, the note it resolves to); down a half step (a tritone sub), Lydian dominant;
 *   b9 altered too, with a natural 13 half-whole; alt / #9 altered; #11 Lydian dominant; #5 whole tone.
 * - a slash chord whose bass the scale lacks: the first scale that fits the chord and holds it (seven notes first).
 */
export function recommendScale(c: Chord, ctx: { next?: Chord; key?: KeyContext } = {}): string {
  const id = qualityScale(c, ctx);
  // a slash chord's bass is in its scale: Emaj7/D# keeps Ionian, D/C turns Mixolydian, C/F# Lydian
  if (!c.bass) return id;
  const b = mod(c.bass.pc - c.root.pc, 12);
  if (getScale(id).rels.includes(b)) return id;
  return scalesFor(c, id).find((s) => s.rels.length === 7 && s.rels.includes(b))?.id
    ?? scalesFor(c, id).find((s) => s.rels.includes(b))?.id ?? id;
}

function qualityScale(c: Chord, ctx: { next?: Chord; key?: KeyContext }): string {
  const { next, key } = ctx;
  const rel = key ? mod(c.root.pc - key.tonic, 12) : -1;
  const f = c.flags;
  switch (c.type) {
    case 'maj7':
      if (c.fifths.includes(8)) return 'lydian-aug';
      if (f.s11) return 'lydian';
      return key && ((!key.minor && rel === 5) || (key.minor && rel === 8)) ? 'lydian' : 'ionian';
    case '6':
      return key && ((!key.minor && rel === 5) || (key.minor && rel === 8)) ? 'lydian' : 'ionian';
    case 'm6': case 'mMaj7': return 'melodic-minor';
    case 'm7': {
      // the ii of a ii–V: Dorian, whatever the key
      if (next?.dominant && mod(next.root.pc - c.root.pc, 12) === 5) return 'dorian';
      if (key && !key.minor && rel === 4) return 'phrygian';
      if (key && !key.minor && rel === 9) return 'aeolian';
      return 'dorian';
    }
    case 'm7b5': return c.no11 ? 'super-locrian' : 'locrian';
    case 'dim7': return 'whole-half';
    case 'aug': case '7#5': return 'whole-tone';
    case '7': {
      if (c.third === 5) return f.b9 ? 'phrygian' : 'mixolydian'; // sus, or a Phrygian chord
      if (f.alt || (f.s9 && !f.b9)) return 'altered';
      if (c.fifths.includes(8) && !f.b9) return 'whole-tone'; // 7#5
      if (f.s11 && !f.b9) return 'lydian-dom';
      if (f.b9) return f.n13 ? 'half-whole' : 'altered';
      if (f.b13) return 'mixolydian-b13';
      const to = resolvesTo(c, next);
      if (to && mod(next!.root.pc - c.root.pc, 12) === 5 && isMinorish(to)) return 'altered';
      if (next && mod(next.root.pc - c.root.pc, 12) === 11) return 'lydian-dom'; // tritone sub, down a half step
      return 'mixolydian';
    }
  }
}

/** How many bars ahead a cadence still says what key a chord is in, when the song's own key is known. */
const CADENCE_NEAR = 8;

/**
 * The key the cadences say a segment sits in: the next one, a dominant resolving down a fifth to a major or minor chord (looking
 * from this chord on, round the form). `home`, the song's key, stands where no cadence comes within `CADENCE_NEAR` bars,
 * and where the cadence is only to its own ii or vi (G7 to Cm7 in Eb: a secondary dominant, still Eb);
 * with no key to go by (a chart in all 12 keys), the next cadence however far, else the chart's last chord.
 */
export function cadenceKey(chart: Chart, i: number, home?: KeyContext): KeyContext {
  const segs = chart.segments;
  const n = segs.length;
  // a minor 7th held over bars is one chord: its last bar isn't already in the key that comes next
  while (i > 0 && segs[i]!.chord.type === 'm7' && segs[i - 1]!.sym === segs[i]!.sym) i--;
  for (let k = 0; k < Math.min(n, 24); k++) {
    const j = (i + k) % n;
    if (home && mod(segs[j].bar - segs[i].bar, chart.bars.length) > CADENCE_NEAR) return home;
    const c = segs[j].chord;
    const prev = segs[(j - 1 + n) % n].chord;
    const tonic = c.type === 'maj7' || c.type === '6' || MINOR.has(c.type);
    if (tonic && prev.dominant && mod(c.root.pc - prev.root.pc, 12) === 5) {
      const minor = MINOR.has(c.type);
      return home && !home.minor && c.type === 'm7' && [2, 9].includes(mod(c.root.pc - home.tonic, 12)) ? home : { tonic: c.root.pc, minor };
    }
  }
  if (home) return home;
  const last = segs[n - 1].chord;
  return { tonic: last.root.pc, minor: MINOR.has(last.type) };
}

/** Whether a chord is made of a key's own notes (natural minor's in a minor key). */
const inKey = (c: Chord, key: KeyContext): boolean => c.tonePcs.every((pc) => getScale(key.minor ? 'aeolian' : 'ionian').rels.includes(mod(pc - key.tonic, 12)));

/**
 * The key a segment sits in: `cadenceKey`, but its parallel major or minor where the chord is foreign to the one and at
 * home in the other, and so is a chord beside it. Windows ends Emaj7 D#m7 C#m7, IV iii ii of B major, though the next
 * cadence, back at the top, is to Bm. Major and minor 7ths (and 6ths) only: a dominant is foreign to its key as often as not.
 */
export function localKey(chart: Chart, i: number, home?: KeyContext): KeyContext {
  const key = cadenceKey(chart, i, home), segs = chart.segments, c = segs[i]!.chord;
  if (c.nc || !['maj7', '6', 'm7'].includes(c.type)) return key;
  const other = { tonic: key.tonic, minor: !key.minor }, moved = (x?: Chord) => !!x && !x.nc && inKey(x, other) && !inKey(x, key);
  if (!moved(c)) return key;
  const beside = (step: 1 | -1) => { let j = i + step; while (segs[j]?.sym === segs[i]!.sym) j += step; return segs[j]?.chord; };
  return moved(beside(-1)) || moved(beside(1)) ? other : key;
}

/** A segment's scale: the one in use, and the one suggested. */
export interface ScaleChoice {
  scale: Scale;
  suggested: string;
  /** The player picked it (the suggestion itself too, where Think's dial says another). */
  overridden: boolean;
  /** Pitch classes over the chord's root. */
  pcs: number[];
}

/** The player's pick for a chart position, kept with the chord's quality so it's dropped if that chord is rewritten. */
export interface ScalePick { q: string; scale: string }
export type ScalePicks = Record<number, ScalePick>;

/** A chord symbol's quality: everything after the root ("m7b5", "7alt"). The same in every key. */
export const quality = (sym: string): string => sym.trim().replace(/^[A-G](b|#)?/, '');

/** The next segment with a different chord (round the form), if any. */
export function nextChord(chart: Chart, i: number): Chord | undefined {
  const segs = chart.segments;
  for (let k = 1; k < segs.length; k++) {
    const s = segs[(i + k) % segs.length];
    if (s.sym !== segs[i].sym) return s.chord;
  }
  return undefined;
}

/** Each segment's scale: suggested by where it sits (`home`: the song's key), unless the player picked one that still fits its chord. */
export function chartScales(chart: Chart, picks: ScalePicks = {}, home?: KeyContext): ScaleChoice[] {
  return chart.segments.map((seg: Segment, i) => {
    const suggested = recommendScale(seg.chord, { next: nextChord(chart, i), key: localKey(chart, i, home) });
    // with repeats, a pick is the written chord's: every time through plays it
    const pick = picks[chart.form ? chart.segAt(pageBeat(chart, seg.startBeat)).index : i];
    const own = pick && pick.q === quality(seg.sym) && isScale(pick.scale) ? pick.scale : null;
    const scale = getScale(own ?? suggested);
    return { scale, suggested, overridden: !!own, pcs: scalePcs(scale, seg.chord) };
  });
}

/**
 * Where a chord scale's pentatonic starts, in semitones over the chord's root: the one on the 5th of its major key (G
 * over all of Dm7 G7 Cmaj7), or on the 4th of its melodic minor key (the only one there). Scales not here (diminished,
 * whole tone, harmonic minor's) hold no pentatonic.
 */
const PENTATONIC_AT: Record<string, number> = {
  ionian: 7, dorian: 5, phrygian: 3, lydian: 2, mixolydian: 0, aeolian: 10, locrian: 8,
  'melodic-minor': 5, 'lydian-aug': 2, 'lydian-dom': 0, 'mixolydian-b13': 10, 'locrian-2': 8, altered: 6, 'super-locrian': 6,
};

/** A pentatonic's everyday name, for one the chord would spell oddly (C# over G7alt: Db). */
const PLAIN = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** A chord's scale cut down to its pentatonic, from that pentatonic's own root; the whole scale when it holds none. */
export function pentatonicOf(sc: ScaleChoice, chord: Chord): ScaleChoice {
  const at = PENTATONIC_AT[sc.scale.id];
  if (at === undefined) return sc;
  const rels = [0, 2, 4, 7, 9].map((k) => mod(at + k, 12));
  const degrees = rels.map((r) => sc.scale.degrees[sc.scale.rels.indexOf(r)]);
  const scale: Scale = { id: 'pentatonic', name: 'pentatonic', rels, degrees };
  const pc = mod(chord.root.pc + at, 12), name = scaleNames(scale, chord)[0]!;
  scale.title = `${/^([A-G]|[DEGAB]b|F#)$/.test(name) ? name : PLAIN[pc]} major pentatonic`;
  return { ...sc, scale, pcs: scalePcs(scale, chord) };
}

/**
 * Where a chord scale's minor 6th chord sits (its root, in semitones over the chord's): the melodic minor key the chord is
 * from (A♭ over G7alt, F over Dm7♭5); in a major key the one on its 2nd (D over Dm7 and G7), and on a major 7th the one
 * on its 6th, for the ♯11. Whole tone holds none.
 */
const MINOR6_AT: Record<string, number> = {
  ionian: 9, lydian: 9, dorian: 0, phrygian: 10, mixolydian: 7, aeolian: 5, locrian: 3,
  'melodic-minor': 0, 'lydian-aug': 9, 'lydian-dom': 7, 'mixolydian-b13': 5, 'locrian-2': 3, altered: 1,
  'harmonic-minor': 5, 'locrian-6': 3, 'phrygian-dom': 1, 'half-whole': 0, 'whole-half': 2,
};
const DEGREE_OF = [1, 2, 2, 3, 3, 4, 4, 5, 6, 6, 7, 7]; // a letter for each half step over the root

/** A few notes `at` semitones over the chord's root, as a scale choice named by its own root. */
function notesOver(sc: ScaleChoice, chord: Chord, id: string, name: string, at: number, steps: number[], title: string): ScaleChoice {
  const rels = steps.map((k) => mod(at + k, 12));
  const scale: Scale = { id, name, rels, degrees: rels.map((r) => chord.members.find((m) => m.semis === r)?.deg ?? DEGREE_OF[r]!), title: `${PLAIN[mod(chord.root.pc + at, 12)]} ${title}` };
  return { ...sc, scale, pcs: scalePcs(scale, chord) };
}

/** The notes a run plays over a chord: its whole scale, or the smaller set the drill asks for. `tonic`: the first chord's root (the blues scale's). */
export function runScale(kind: 'pentatonic' | 'minor6' | 'blues' | undefined, sc: ScaleChoice, chord: Chord, tonic: number): ScaleChoice {
  if (kind === 'pentatonic') return pentatonicOf(sc, chord);
  if (kind === 'blues') return notesOver(sc, chord, 'blues', 'blues', mod(tonic - chord.root.pc, 12), [0, 3, 5, 6, 7, 10], 'blues scale');
  const at = MINOR6_AT[sc.scale.id];
  return kind === 'minor6' && at !== undefined ? notesOver(sc, chord, 'minor6', 'minor 6th', at, [0, 3, 7, 9], 'minor 6th') : sc;
}

/** Set the player's pick for a chart position, or clear it when it's what they'd get anyway (the suggestion, or Think's dial's). Returns new picks. */
export function pickScale(picks: ScalePicks, i: number, seg: Segment, scale: string, suggested: string): ScalePicks {
  const out = { ...picks };
  if (scale === suggested || !isScale(scale)) delete out[i];
  else out[i] = { q: quality(seg.sym), scale };
  return out;
}

/** Stored picks, cleaned up: anything malformed is dropped. */
export function parsePicks(raw: unknown): Record<string, ScalePicks> {
  const out: Record<string, ScalePicks> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [chart, picks] of Object.entries(raw as Record<string, unknown>)) {
    if (!picks || typeof picks !== 'object') continue;
    const clean: ScalePicks = {};
    for (const [k, v] of Object.entries(picks as Record<string, unknown>)) {
      const p = v as Partial<ScalePick>;
      if (/^\d+$/.test(k) && typeof p?.q === 'string' && isScale(p.scale)) clean[+k] = { q: p.q, scale: p.scale };
    }
    if (Object.keys(clean).length) out[chart] = clean;
  }
  return out;
}
