// The player's two-handed exercises (Comping · Exercises), kept as rules, not notes: a 7th chord in one inversion, the
// chord it moves to in the same hand position, and how each pair steps through the key until it comes round. Both hands
// hold the same four notes an octave apart; one plays the outside two while the other plays the inside two, and they
// swap on every hit. The chart, both hands' notes and the staff all come from the rules, in any major key. Pure; storage
// lives in ui/.
import { buildChart, type BarSpec, type Chart } from './chart';
import { MAJOR_KEYS, parseKey, transposeText } from './keys';
import { mod } from './notes';
import { cleanName } from './progressions';
import type { SoloNote } from './solo';

export interface EtudeRules {
  /** The first chord's inversion: 0 root position, 1 the 3rd at the bottom, 2 the 5th, 3 the 7th. */
  inversion: 0 | 1 | 2 | 3;
  /** Scale steps from a pair's first chord to its second (3: up a 4th); 0: one chord at a time. */
  second: 0 | 1 | 2 | 3 | 4 | 5;
  /** Which way each new pair steps through the key. */
  shift: -1 | 1;
  /** Which hand starts on the outside notes, on every chord. */
  outside: 'rh' | 'lh';
  /** Hits on each chord: the hands swap on every one. */
  hits: 2 | 4;
  /** Beats a hit lasts. */
  step: 0.5 | 1 | 2;
  /** Octaves the whole exercise is moved by. */
  octave: -1 | 0 | 1;
  /** A last bar holding the first hit: where the pattern arrives (`land`, an octave on from the start), back where it began (`start`), or none. */
  ending: 'land' | 'start' | 'none';
}
/** Beats the ending is held: a bar. */
const HOLD = 4;
export interface Etude extends EtudeRules { id: string; name: string; note: string }

export const ETUDE_DEFAULTS: EtudeRules = { inversion: 1, second: 3, shift: -1, outside: 'rh', hits: 2, step: 1, octave: 0, ending: 'land' };
export const STARTER_ETUDE: Etude = { ...ETUDE_DEFAULTS, id: 'inside-outside', name: 'Inside / outside in 4ths', note: '' };
const MAX_NOTE = 500;

/** The values each rule can take: the editor's choices, and what a stored exercise is checked against. */
export const ETUDE_CHOICES: { [K in keyof EtudeRules]: readonly EtudeRules[K][] } = {
  inversion: [0, 1, 2, 3], second: [0, 1, 2, 3, 4, 5], shift: [-1, 1], outside: ['rh', 'lh'], hits: [2, 4], step: [0.5, 1, 2], octave: [-1, 0, 1], ending: ['land', 'start', 'none'],
};

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const IN_C = ['Cmaj7', 'Dm7', 'Em7', 'Fmaj7', 'G7', 'Am7', 'Bm7b5'];
/** Scale step `n` of a major key (0 the tonic, 7 an octave up), in semitones over the tonic. */
const semis = (n: number) => MAJOR[mod(n, 7)] + 12 * Math.floor(n / 7);

/** The chords in order, each as four scale steps (lowest first) and its degree (0: I). */
export function etudeChords(r: EtudeRules): { degree: number; steps: number[] }[] {
  const out: { degree: number; steps: number[] }[] = [];
  for (let k = 0; k < 7; k++) {
    const root = k * r.shift;
    const first = [0, 2, 4, 6].map((x, i) => root + x + (i < r.inversion ? 7 : 0)).sort((a, b) => a - b);
    out.push({ degree: mod(root, 7), steps: first });
    if (r.second) out.push({ degree: mod(root + r.second, 7), steps: closest(first, root + r.second) });
  }
  return out;
}

/** The 7th chord on `root` in the inversion that moves the hand least from `from`. */
function closest(from: number[], root: number): number[] {
  let best: number[] = [], cost = Infinity;
  for (let inv = -4; inv <= 4; inv++) {
    const v = [0, 1, 2, 3].map((i) => root + 2 * mod(i + inv, 4) + 7 * Math.floor((i + inv) / 4));
    const c = v.reduce((a, x, i) => a + Math.abs(x - from[i]), 0);
    if (c < cost) { cost = c; best = v; }
  }
  return best;
}

/** One hit: what each hand plays together. */
export interface EtudeHit {
  /** Chart-local beat, straight. */
  beat: number;
  len: number;
  lh: number[];
  rh: number[];
  /** Is the right hand on the outside notes? */
  rhOutside: boolean;
}

export const etudeKey = (key: string): string => (MAJOR_KEYS.includes(key) ? key : 'C');

/** Once through the exercise in a key. */
export function etudeHits(r: EtudeRules, key: string): EtudeHit[] {
  const chords = etudeChords(r), tonic = 60 + parseKey(etudeKey(key))!.tonic.pc;
  const all = chords.flatMap((c) => c.steps.map((s) => tonic + semis(s)));
  // the right hand centred near B♭4 over the whole exercise, so the left, an octave under it, stays clear of the mud
  const up = 12 * (Math.round((70 - all.reduce((a, b) => a + b, 0) / all.length) / 12) + r.octave);
  const out: EtudeHit[] = chords.flatMap((c, i) => {
    const rh = c.steps.map((s) => tonic + semis(s) + up), lh = rh.map((m) => m - 12);
    const outer = (v: number[]) => [v[0], v[3]], inner = (v: number[]) => [v[1], v[2]];
    return Array.from({ length: r.hits }, (_, h) => {
      const rhOutside = (h % 2 === 0) === (r.outside === 'rh');
      return { beat: (i * r.hits + h) * r.step, len: r.step, rhOutside, rh: rhOutside ? outer(rh) : inner(rh), lh: rhOutside ? inner(lh) : outer(lh) };
    });
  });
  if (r.ending !== 'none') {
    const by = r.ending === 'land' ? 12 * r.shift : 0, at = (ns: number[]) => ns.map((m) => m + by);
    out.push({ ...out[0], beat: chords.length * r.hits * r.step, len: HOLD, lh: at(out[0].lh), rh: at(out[0].rh) });
  }
  return out;
}

/** Its chords as a chart, in bars of 4 (the last shorter if they don't fill it). */
export function etudeChart(r: EtudeRules, key: string): Chart {
  const beats = r.hits * r.step, k = etudeKey(key);
  const syms = etudeChords(r).map((c) => transposeText(IN_C[c.degree], 'C', k));
  const per = Math.max(1, Math.round(4 / beats)), specs: BarSpec[] = [];
  for (let i = 0; i < syms.length; i += per) {
    const chords = syms.slice(i, i + per);
    specs.push({ beats: beats * chords.length, chords, durations: chords.map(() => beats) });
  }
  if (r.ending !== 'none') specs.push({ beats: HOLD, chords: [syms[0]], durations: [HOLD] });
  return buildChart(specs);
}

/** One hand's notes as the staff takes them. */
export const etudeNotes = (hits: readonly EtudeHit[], hand: 'lh' | 'rh'): SoloNote[] =>
  hits.flatMap((h, group) => h[hand].map((midi): SoloNote => ({ beat: h.beat, len: h.len, midi, fig: 'target', group })));

// ---- the saved list

const pick = <K extends keyof EtudeRules>(k: K, v: unknown): EtudeRules[K] =>
  ((ETUDE_CHOICES[k] as readonly unknown[]).includes(v) ? v : ETUDE_DEFAULTS[k]) as EtudeRules[K];

/** Any object's rules, each one checked. */
export function cleanRules(r: Partial<Record<keyof EtudeRules, unknown>>): EtudeRules {
  return {
    inversion: pick('inversion', r.inversion), second: pick('second', r.second), shift: pick('shift', r.shift),
    outside: pick('outside', r.outside), hits: pick('hits', r.hits), step: pick('step', r.step), octave: pick('octave', r.octave), ending: pick('ending', r.ending),
  };
}

export function uniqueEtudeName(list: readonly Etude[], name: string, exceptId?: string): string {
  const base = cleanName(name), taken = new Set(list.filter((e) => e.id !== exceptId).map((e) => e.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base} (${i})`.toLowerCase())) return `${base} (${i})`;
}

/** Stored exercises, cleaned; nothing stored yet: the one it starts with. */
export function parseEtudes(raw: unknown): Etude[] {
  if (!Array.isArray(raw)) return [STARTER_ETUDE];
  const out: Etude[] = [];
  for (const e of raw) {
    if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !e.id || out.some((x) => x.id === e.id)) continue;
    // kept from before there were endings: the starter gains its own, the player's others stay as they were
    const ending = e.ending ?? (e.id === STARTER_ETUDE.id ? 'land' : 'none');
    out.push({ ...cleanRules({ ...e, ending }), id: e.id, name: uniqueEtudeName(out, typeof e.name === 'string' ? e.name : ''), note: typeof e.note === 'string' ? e.note.slice(0, MAX_NOTE) : '' });
  }
  return out;
}

/** Save an exercise: over the one with its id, else added at the end. */
export function putEtude(list: readonly Etude[], e: Etude): Etude[] {
  const x: Etude = { ...cleanRules(e), id: e.id, name: uniqueEtudeName(list, e.name, e.id), note: e.note.trim().slice(0, MAX_NOTE) };
  return list.some((y) => y.id === e.id) ? list.map((y) => (y.id === e.id ? x : y)) : [...list, x];
}
export const removeEtude = (list: readonly Etude[], id: string): Etude[] => list.filter((e) => e.id !== id);

const INVERSIONS = ['root position', '1st inversion', '2nd inversion', '3rd inversion'];
const MOVES = ['', 'up a step', 'up a 3rd', 'up a 4th', 'up a 5th', 'up a 6th'];
/** The rules in words. */
export function describeEtude(r: EtudeRules): string {
  const [a, b] = r.outside === 'rh' ? ['right', 'left'] : ['left', 'right'];
  return `Both hands hold the same chord, starting in ${INVERSIONS[r.inversion]}. The ${a} hand plays the outside notes while the ${b} plays the inside ones, then they swap. `
    + (r.second ? `The second chord is ${MOVES[r.second]}, in the same hand position; then ` : 'Then ')
    + `it all moves ${r.shift < 0 ? 'down' : 'up'} a step of the key, until it comes round`
    + (r.ending === 'none' ? '.' : ` to the first chord, held for a bar${r.ending === 'start' ? ' back where it started' : ''}.`);
}
