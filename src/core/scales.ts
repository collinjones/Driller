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
  S('melodic-minor', 'Melodic minor', [0, 2, 3, 5, 7, 9, 11]),
  S('harmonic-minor', 'Harmonic minor', [0, 2, 3, 5, 7, 8, 11]),
  S('locrian-2', 'Locrian ♮2', [0, 2, 3, 5, 6, 8, 10]),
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
  ionian: 'Ionian', aeolian: 'Aeolian', 'melodic-minor': 'Mel. minor', 'harmonic-minor': 'Harm. minor', 'lydian-aug': 'Lydian ♯5',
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
 * on a dominant with nothing written, where altering the 5th (altered, whole tone) is the player's choice.
 */
export function fits(scale: Scale, c: Chord): boolean {
  const has = (r: number) => scale.rels.includes(mod(r, 12));
  if (!has(c.third) || !has(c.seventh)) return false;
  const plainDom = c.type === '7' && c.third === 4 && c.fifths.length === 1 && c.fifths[0] === 7 && !Object.values(c.flags).some(Boolean);
  if (!plainDom && !c.fifths.every(has)) return false;
  const f = c.flags;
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
 * - m7: Dorian; Phrygian as iii and Aeolian as vi of a major key or as a minor tonic, unless it's the ii of a ii–V.
 * - maj7 / 6: Ionian; Lydian as IV of a major key or bVI of a minor one, or with a #11.
 * - dominant: Mixolydian; into a minor chord, Phrygian dominant; down a half step (a tritone sub), Lydian dominant;
 *   b9 with a natural 13 half-whole; alt / #9 altered; #11 Lydian dominant; #5 whole tone.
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
      if (key && key.minor && rel === 0) return 'aeolian';
      return 'dorian';
    }
    case 'm7b5': return 'locrian';
    case 'dim7': return 'whole-half';
    case 'aug': case '7#5': return 'whole-tone';
    case '7': {
      if (c.third === 5) return 'mixolydian'; // sus
      if (f.alt || (f.s9 && !f.b9)) return 'altered';
      if (f.s11) return 'lydian-dom';
      if (f.b9) return f.n13 ? 'half-whole' : 'phrygian-dom';
      if (f.b13) return 'mixolydian-b13';
      const to = resolvesTo(c, next);
      if (to && mod(next!.root.pc - c.root.pc, 12) === 5 && isMinorish(to)) return 'phrygian-dom';
      if (next && mod(next.root.pc - c.root.pc, 12) === 11) return 'lydian-dom'; // tritone sub, down a half step
      return 'mixolydian';
    }
  }
}

/**
 * The key a segment sits in: the next cadence, a dominant resolving down a fifth to a major or minor chord (looking
 * from this chord on, round the form). Failing that, the chart's last chord. Works for a chart in all 12 keys too.
 */
export function localKey(chart: Chart, i: number): KeyContext {
  const segs = chart.segments;
  const n = segs.length;
  for (let k = 0; k < Math.min(n, 24); k++) {
    const j = (i + k) % n;
    const c = segs[j].chord;
    const prev = segs[(j - 1 + n) % n].chord;
    const tonic = c.type === 'maj7' || c.type === '6' || MINOR.has(c.type);
    if (tonic && prev.dominant && mod(c.root.pc - prev.root.pc, 12) === 5) return { tonic: c.root.pc, minor: MINOR.has(c.type) };
  }
  const last = segs[n - 1].chord;
  return { tonic: last.root.pc, minor: MINOR.has(last.type) };
}

/** A segment's scale: the one in use, and the one suggested. */
export interface ScaleChoice {
  scale: Scale;
  suggested: string;
  /** The player picked it (it differs from the suggestion). */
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
function nextChord(chart: Chart, i: number): Chord | undefined {
  const segs = chart.segments;
  for (let k = 1; k < segs.length; k++) {
    const s = segs[(i + k) % segs.length];
    if (s.sym !== segs[i].sym) return s.chord;
  }
  return undefined;
}

/** Each segment's scale: suggested by where it sits, unless the player picked one that still fits its chord. */
export function chartScales(chart: Chart, picks: ScalePicks = {}): ScaleChoice[] {
  return chart.segments.map((seg: Segment, i) => {
    const suggested = recommendScale(seg.chord, { next: nextChord(chart, i), key: localKey(chart, i) });
    // with repeats, a pick is the written chord's: every time through plays it
    const pick = picks[chart.form ? chart.segAt(pageBeat(chart, seg.startBeat)).index : i];
    const own = pick && pick.q === quality(seg.sym) && isScale(pick.scale) && pick.scale !== suggested ? pick.scale : null;
    const scale = getScale(own ?? suggested);
    return { scale, suggested, overridden: !!own, pcs: scalePcs(scale, seg.chord) };
  });
}

/** Set (or clear, when it's the suggestion) the player's pick for a chart position. Returns new picks. */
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
