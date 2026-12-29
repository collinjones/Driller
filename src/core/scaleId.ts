// Which scale is this? The Monitor's Scale Finder: notes played one after another (a take) are read against every
// scale of core/keyScales from every root. A scale costs what it holds that wasn't played, more what was played
// outside it, and how little the take points to its root (where it started, its lowest note, where it ended). The
// same seven notes are seven modes, so the root is a judgement: the others are listed as the same notes. Pure.
import { mod } from './notes';
import { KEY_SCALES, type KeyScale } from './keyScales';

/** The notes of one run through a scale, in the order played (MIDI), and when the last one was (ms). */
export interface Take { notes: number[]; at: number }
/** A silence this long (ms), and the next note starts another scale. */
export const TAKE_GAP = 4000;
/** Fewer different notes than this say too little. */
export const MIN_PITCHES = 4;
const TAKE_MAX = 200;

/** The take with a note added: a new one after a long enough silence. */
export function addNote(t: Take, midi: number, at: number): Take {
  return { notes: at - t.at > TAKE_GAP ? [midi] : [...t.notes, midi].slice(-TAKE_MAX), at };
}

export interface ScaleMatch {
  tonic: number;
  scale: KeyScale;
  /** Its notes not played yet, as indexes into the scale. */
  missing: number[];
  /** Pitch classes played that it doesn't hold. */
  extra: number[];
  cost: number;
}

export interface ScaleReading {
  /** Pitch classes heard. */
  heard: Set<number>;
  best: ScaleMatch;
  /** Other scales it could be, likeliest first. */
  also: ScaleMatch[];
  /** The best one's notes from its other roots (its modes), once every note of it was played. */
  same: ScaleMatch[];
  /** What would settle it: per degree not played yet that the likely scales disagree on, their choices (semitones over the tonic). */
  open: { degree: number; semis: number[] }[];
}

const MISSING = 1.5, EXTRA = 6, ROOT = 8;
/** How far down the list (in cost) a scale still counts as "could be". */
const NEAR = 4.5, ALSO_MAX = 4;

/** Scales heard less often come after common ones that fit as well. */
const PRIOR: Record<string, number> = {
  major: 0, minor: 0, dorian: 0, mixolydian: 0, 'pent-major': 0, 'pent-minor': 0, blues: 0, lydian: 0.3, harmonic: 0.3, melodic: 0.3,
  phrygian: 0.4, locrian: 0.6, 'lydian-dom': 0.5, altered: 0.5, 'phrygian-dom': 0.5, 'half-whole': 0.5, 'whole-half': 0.5, 'whole-tone': 0.5, 'bebop-dom': 0.6, 'bebop-major': 0.6,
};
const prior = (s: KeyScale) => PRIOR[s.id] ?? 1;

/** How strongly the take points to each pitch class as the root, the strongest 1. */
function rootWeights(notes: number[]): number[] {
  const w = new Array<number>(12).fill(0);
  for (const n of notes) w[mod(n, 12)] += 2 / notes.length;
  w[mod(notes[0], 12)] += 3;
  w[mod(Math.min(...notes), 12)] += 2;
  w[mod(notes[notes.length - 1], 12)] += 2;
  const top = Math.max(...w);
  return w.map((x) => x / top);
}

/** What the notes played could be, or null while there are too few to say. */
export function identifyScale(notes: number[]): ScaleReading | null {
  const heard = new Set(notes.map((n) => mod(n, 12)));
  if (heard.size < MIN_PITCHES) return null;
  const root = rootWeights(notes), all: ScaleMatch[] = [];
  for (let tonic = 0; tonic < 12; tonic++) for (const scale of KEY_SCALES) {
    const pcs = scale.semis.map((s) => mod(tonic + s, 12));
    const missing = pcs.flatMap((p, i) => (heard.has(p) ? [] : [i])), extra = [...heard].filter((p) => !pcs.includes(p));
    all.push({ tonic, scale, missing, extra, cost: missing.length * MISSING + extra.length * EXTRA + (1 - root[tonic]) * ROOT + prior(scale) });
  }
  all.sort((a, b) => a.cost - b.cost);
  const best = all[0], setOf = (m: ScaleMatch) => m.scale.semis.map((s) => mod(m.tonic + s, 12)).sort((a, b) => a - b).join();
  const notesOf = setOf(best);
  const twins = all.filter((m) => m !== best && setOf(m) === notesOf);
  const also = all.filter((m) => m !== best && !twins.includes(m) && m.cost <= best.cost + NEAR && m.extra.length <= best.extra.length).slice(0, ALSO_MAX);
  const open: ScaleReading['open'] = [];
  if (best.missing.length) {
    const from = [best, ...also].filter((m) => m.tonic === best.tonic && !m.extra.length && m.scale.semis.length === 7);
    for (let d = 1; d <= 7; d++) {
      const semis = [...new Set(from.map((m) => m.scale.semis[m.scale.degrees.indexOf(d)]))].sort((a, b) => a - b);
      if (semis.length > 1 && !semis.some((s) => heard.has(mod(best.tonic + s, 12)))) open.push({ degree: d, semis });
    }
  }
  return { heard, best, also, same: best.missing.length ? [] : twins.sort((a, b) => mod(a.tonic - best.tonic, 12) - mod(b.tonic - best.tonic, 12)), open };
}
