// Right-hand runs through each chord's scale: the patterns, and the line they make over the changes.
// A run moves in groups (one note, a 3rd, a triad, a 7th chord) built on successive scale steps. It turns around
// when the next group would leave the right hand's range, or (if asked) at every new chord, in that chord's scale:
// whichever comes first (a run that already turned at the edge during a chord isn't turned back by the next one).
// A new chord always starts a new group, one scale step on from the last note.
import { mod } from './notes';

export interface RunDrill {
  id: string;
  name: string;
  description: string;
  /** Scale steps of each note of a group above its first (going up; mirrored going down). Negative: below it. */
  group: number[];
  /** Fewer notes than each chord's scale: a set picked out of it, or for the chord (core/scales `runScale`). */
  notes?: 'pentatonic' | 'minor6' | 'blues';
  /** Each group goes the other way from the last, starting a step on from its last note (up one mode, down the next). */
  alternate?: boolean;
}

export const RUN_DRILLS: RunDrill[] = [
  {
    id: 'run-scale', name: 'Scale runs', group: [0],
    description: 'Run each chord\'s scale, step by step. Turn around at the top or bottom of your range, or at the next chord if you turn at changes: then go on in the new chord\'s scale from the next step.',
  },
  {
    id: 'run-thirds', name: 'Scale in 3rds', group: [0, 2],
    description: 'Pairs of 3rds through each chord\'s scale (C E, D F, E G…), coming down the same way (C A, B G…).',
  },
  {
    id: 'run-triads', name: 'Broken triads', group: [0, 2, 4],
    description: 'A triad on every step of the chord\'s scale, broken upward (C E G, D F A…); coming down they break downward (G E C, F D B…). A new chord, or the edge of your range, starts the next triad a step on from the last note.',
  },
  {
    id: 'run-triads-top', name: 'Broken triads, from the top', group: [0, -2, -4],
    description: 'A triad on every step of the chord\'s scale, broken from the top down (G E C, A F D…); coming down they break upward (C E G, B D F…). A new chord, or the edge of your range, starts the next triad a step on from the last note.',
  },
  {
    id: 'run-sevenths', name: 'Broken 7th chords', group: [0, 2, 4, 6],
    description: 'A 7th chord on every step of the scale, broken (C E G B, D F A C…), mirrored coming down. A new chord or the edge of your range starts the next one a step on from the last note.',
  },
  {
    id: 'run-penta', name: 'Pentatonic', group: [0], notes: 'pentatonic',
    description: 'Five notes of each chord\'s scale: the major pentatonic on the 5th of the key (G A B D E over all of Dm7 G7 Cmaj7), or the one inside a melodic minor chord\'s scale. A chord whose scale holds no pentatonic, like a ♭9 dominant, takes its whole scale.',
  },
  {
    id: 'run-penta-fours', name: 'Pentatonic in fours', group: [0, 1, 2, 3], notes: 'pentatonic',
    description: 'Four notes up the pentatonic from each of its steps (G A B D, A B D E…), coming down the same way. A new chord, or the edge of your range, starts the next four a step on from the last note.',
  },
  {
    id: 'run-modes', name: 'Up one mode, down the next', group: [0, 1, 2, 3, 4, 5, 6, 7], alternate: true,
    description: 'An octave up from one note of the scale, then an octave down from the next note, up from the one after (C up to C, D down to D, E up to E…). A bar of eighths each. Every note of the scale gets its turn at the start, the turn and the end. Made for a chord that lasts.',
  },
  {
    id: 'run-fours', name: 'Scale in fours', group: [0, 1, 2, 3],
    description: 'Four notes up from every step of the scale (C D E F, D E F G…), coming down the same way (C B A G, B A G F…).',
  },
  {
    id: 'run-thirds-turn', name: 'Scale in 3rds, turning', group: [0, 2, 3, 1],
    description: '3rds that go up, then down (C E F D, E G A F…): the same pairs as scales in 3rds, but every other one turned over, so the line curls.',
  },
  {
    id: 'run-minor6', name: 'Minor 6th, four notes', group: [0], notes: 'minor6',
    description: 'Just four notes: a minor chord and its 6th, the one that fits each chord. Over Dm7 and G7, D F A B. Over G7alt, A♭ C♭ E♭ F. Over a half-diminished chord, the one a minor 3rd up; over a major 7th, the one on its 6th (A C E F♯ on Cmaj7, a lydian color).',
  },
  {
    id: 'run-blues', name: 'Blues scale', group: [0], notes: 'blues',
    description: 'One blues scale for the whole form, built on the first chord\'s root (F A♭ B♭ B C E♭ on an F blues), whatever chord goes by. Some notes rub against some chords: that is the sound.',
  },
];

const BY_ID: Record<string, RunDrill> = Object.fromEntries(RUN_DRILLS.map((d) => [d.id, d]));
export const isRunDrill = (id: string): boolean => id in BY_ID;
export function getRunDrill(id: string): RunDrill {
  const d = BY_ID[id];
  if (!d) throw new Error('Unknown run ' + id);
  return d;
}

/** Turn around only at the range's edges, or at every new chord too. */
export type Turn = 'edges' | 'change';
export type Dir = 1 | -1;

/** The next note in a scale (pitch classes) strictly above (dir 1) or below (-1) `note`. */
export function scaleStep(note: number, dir: Dir, pcs: readonly number[]): number {
  for (let k = 1; k <= 12; k++) if (pcs.includes(mod(note + k * dir, 12))) return note + k * dir;
  return note + dir; // an empty scale: just move
}

/** `steps` scale steps from `note` (negative = down). */
export function scaleOffset(note: number, steps: number, pcs: readonly number[]): number {
  let n = note;
  const dir: Dir = steps < 0 ? -1 : 1;
  for (let k = 0; k < Math.abs(steps); k++) n = scaleStep(n, dir, pcs);
  return n;
}

/** Where the run is: the note just played, the group it belongs to, and which way it's going. */
export interface RunState {
  note: number;
  base: number; // first note of the current group
  pos: number; // index of `note` in the group
  dir: Dir;
  /** The chord it was played over: a different chord next starts a new group. */
  sym: string;
  /** It turned at the range's edge during this chord: the next chord doesn't turn it back (no bounce). */
  turned: boolean;
  /** An alternating run: which way each new group starts from the last note (default up). */
  trend?: Dir;
}

export interface RunStep {
  /** The scale (pitch classes) of the chord the next note is played over. */
  pcs: readonly number[];
  sym: string;
  group: readonly number[];
  alternate?: boolean;
  turn: Turn;
  lo: number;
  hi: number;
}

/** The run's first note: a new group on it, going `dir`. */
export const startRun = (note: number, dir: Dir, sym: string): RunState => ({ note, base: note, pos: 0, dir, sym, turned: false });

/** The note after `st`, and where the run is then. */
export function nextRun(st: RunState, x: RunStep): RunState {
  const inRange = (n: number) => n >= x.lo && n <= x.hi;
  const fits = (base: number, dir: Dir) => x.group.every((k) => inRange(scaleOffset(base, k * dir, x.pcs)));
  /** A new group a step on from the last note: this way if it fits, else turned around at the edge. */
  const fresh = (dir: Dir, turned: boolean): RunState => {
    let base = scaleStep(st.note, dir, x.pcs);
    if (!fits(base, dir)) {
      const back = scaleStep(st.note, -dir as Dir, x.pcs);
      if (fits(back, -dir as Dir) || !inRange(base)) { dir = -dir as Dir; base = back; turned = true; }
    }
    return { note: base, base, pos: 0, dir, sym: x.sym, turned };
  };
  if (x.alternate) {
    if (st.pos + 1 < x.group.length) return { ...st, sym: x.sym, pos: st.pos + 1, note: scaleStep(st.note, st.dir, x.pcs) };
    const dir = -st.dir as Dir, trend = st.trend ?? 1;
    const from = (t: Dir) => scaleStep(st.note, t, x.pcs);
    // at the edge of the range the groups start working back the other way
    const t = fits(from(trend), dir) || !fits(from(-trend as Dir), dir) ? trend : -trend as Dir;
    return { ...st, sym: x.sym, dir, trend: t, pos: 0, note: from(t), base: from(t) };
  }
  if (x.sym !== st.sym) return fresh(x.turn === 'change' && !st.turned ? (-st.dir as Dir) : st.dir, false);
  if (st.pos + 1 < x.group.length) {
    const pos = st.pos + 1;
    return { ...st, pos, note: scaleOffset(st.base, x.group[pos] * st.dir, x.pcs) };
  }
  // the next group, a step on from this one's first note, unless it would leave the range
  const base = scaleOffset(st.base, st.dir, x.pcs);
  if (fits(base, st.dir)) return { ...st, note: base, base, pos: 0 };
  return { ...fresh(-st.dir as Dir, true), turned: true };
}

/** A starting note for a run going `dir` in [lo, hi]: the chord root nearest the bottom (going up) or the top (down). */
export function startNote(rootPc: number, dir: Dir, lo: number, hi: number): number {
  if (dir === 1) return lo + mod(rootPc - lo, 12);
  return hi - mod(hi - rootPc, 12);
}

/**
 * The suggested first note of a run: the chord root at the range's edge (`startNote`), moved inward when the group
 * reaches back past it (a triad from the top starts on the root triad's top note: G E C, not C A F).
 */
export function runStartNote(rootPc: number, dir: Dir, lo: number, hi: number, group: readonly number[], pcs: readonly number[]): number {
  let first = startNote(rootPc, dir, lo, hi);
  if (!pcs.includes(mod(first, 12))) first = scaleStep(first, dir, pcs); // a pentatonic without the root: its next note in
  return scaleOffset(first, -Math.min(0, ...group) * dir, pcs);
}
