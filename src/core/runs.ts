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
}

export interface RunStep {
  /** The scale (pitch classes) of the chord the next note is played over. */
  pcs: readonly number[];
  sym: string;
  group: readonly number[];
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
  return scaleOffset(startNote(rootPc, dir, lo, hi), -Math.min(0, ...group) * dir, pcs);
}
