// Auto-play for single-note lines: the line the app plays for the player to hear, one note per graded slot.
// Lines drills: guide tones take the nearest guide tone at each change (as graded) and alternate 3rd and 7th within a
// chord; chord tones arpeggiate up and down. Hands together: the right hand's run, exactly as the run grader expects
// it from its suggested starting note. An invented solo (core/solo): its notes as written, swung, with a bebop
// player's accents (the off-beats and each phrase's high point a little louder).
import type { Chart, Segment } from './chart';
import { bassPc } from './chords';
import { getExercise, nearestTargets } from './exercises';
import { mod } from './notes';
import { getRunDrill, nextRun, runStartNote, startNote, startRun, type Dir, type RunState, type Turn } from './runs';
import type { ScaleChoice } from './scales';
import { GRACE_LEAD, soloFromChoruses, type Solo, type SoloNote } from './solo';
import { playedBeat, swungBeat } from './soloGrader';
import { checkMove, getWalkDrill, walkSlots, walkTargetAt } from './walking';

/** One note: slot `i` (global), struck at `beat` (global, swung) and held `dur` beats. */
export interface AutoNote {
  i: number;
  beat: number;
  dur: number;
  vel: number;
  midi: number;
}

export interface AutoLine {
  /** The notes struck in [from, to) (global beats), in order. */
  between(from: number, to: number): AutoNote[];
  /** The note sounding at a beat (struck at or before it), if any. */
  at(beat: number): AutoNote | null;
}

/** Chart-local grid beats: every `step` beats from each bar line (as the graders lay out their slots). */
export function slotGrid(chart: Chart, step: number): number[] {
  const out: number[] = [];
  for (const bar of chart.bars) for (let k = 0; k < bar.beats - 1e-9; k += step) out.push(bar.startBeat + k);
  return out;
}

/** The next note of a line, given the one before (null at the start), the chord it falls in and its (global) beat. */
type NextNote = (prev: number | null, seg: Segment, prevSeg: Segment | null, beat: number, prev2: number | null) => number;

/** A line computed note by note as it's asked for (each note leads from the one before). */
function lazyLine(chart: Chart, step: number, choruses: number, swing: number, next: NextNote, slots?: number[]): AutoLine {
  const grid = slots ?? slotGrid(chart, step);
  const per = grid.length;
  const total = per * choruses;
  const notes: number[] = [];
  const gridBeat = (i: number) => Math.floor(i / per) * chart.totalBeats + grid[mod(i, per)];
  // an eighth on the "and" swings; anything else (a triplet, a swung pickup already written as one) as written
  const playBeat = (i: number) => { const b = gridBeat(i); return Math.abs(mod(b, 1) - 0.5) < 1e-9 ? Math.floor(b) + swing : b; };
  const noteAt = (i: number) => {
    for (let k = notes.length; k <= i; k++) {
      notes.push(next(k > 0 ? notes[k - 1] : null, chart.segAt(gridBeat(k)), k > 0 ? chart.segAt(gridBeat(k - 1)) : null, gridBeat(k), k > 1 ? notes[k - 2] : null));
    }
    return notes[i];
  };
  const strike = (i: number): AutoNote => {
    const beat = playBeat(i);
    const dur = Math.max(0.1, (playBeat(i + 1) - beat) * 0.85); // a little air before the next
    const first = chart.barAt(gridBeat(i)).beatInBar === 0 && gridBeat(i) % 1 === 0;
    return { i, beat, dur, vel: first ? 0.8 : gridBeat(i) % 1 ? 0.62 : 0.72, midi: noteAt(i) };
  };
  /** First slot struck at or after `beat`. */
  const firstFrom = (beat: number) => {
    const chorus = Math.floor(beat / chart.totalBeats);
    let i = Math.max(0, chorus * per);
    while (i < total && playBeat(i) < beat) i++;
    return i;
  };
  return {
    between(from, to) {
      const out: AutoNote[] = [];
      for (let i = firstFrom(from); i < total && playBeat(i) < to; i++) out.push(strike(i));
      return out;
    },
    at(beat) {
      const i = firstFrom(beat + 1e-9) - 1;
      if (i < 0 || i >= total) return null;
      const s = strike(i);
      return beat < s.beat + s.dur ? s : null;
    },
  };
}

/** Of several notes, the one nearest `centre` (the register the line keeps to). */
const nearestTo = (notes: number[], centre: number) => notes.reduce((a, b) => (Math.abs(b - centre) < Math.abs(a - centre) ? b : a));
/** A pitch class placed nearest `centre`. */
const placeNear = (pc: number, centre: number) => centre - 6 + mod(pc - (centre - 6), 12);

export interface AutoLinesOptions {
  chart: Chart;
  exerciseId: string;
  choruses: number;
  /** Lines' split: the line keeps above it (0 = no split). */
  floor?: number;
}

/**
 * Lines drills played for the player: what the hints point to. Guide tones: the 3rd to start, then at each change the
 * nearest guide tone (a common tone if there is one), and within a chord the other guide tone, in the line's register.
 * Chord tones: up and down the chord's tones, a step on into each new chord.
 */
export function createAutoLines(o: AutoLinesOptions): AutoLine {
  const ex = getExercise(o.exerciseId);
  const centre = Math.max(67, (o.floor ?? 0) + 7);
  if (ex.voiceLead) {
    return lazyLine(o.chart, ex.step, o.choruses, 0.5, (prev, seg, prevSeg) => {
      const c = seg.chord;
      const targets = ex.targetPcs(c);
      if (prev === null) return placeNear(c.guidePcs[0], centre);
      const floor = o.floor ?? 0;
      let n: number;
      if (prevSeg && prevSeg.sym !== seg.sym) {
        n = nearestTo(nearestTargets(prev, targets).notes, centre); // graded: the nearest move
      } else {
        // within a chord any guide tone counts: the other one, wherever keeps the line in its register
        const pool = targets.filter((pc) => pc !== mod(prev, 12));
        n = pool.length ? nearestTo(pool.map((pc) => placeNear(pc, centre)), centre) : prev;
      }
      while (n < floor) n += 12; // keep above the split
      return n;
    });
  }
  let st: RunState | null = null;
  const lo = centre - 7, hi = centre + 12;
  return lazyLine(o.chart, ex.step, o.choruses, 0.5, (prev, seg) => {
    const c = seg.chord;
    const pcs = ex.targetPcs(c);
    st = !st || prev === null ? startRun(startNote(c.root.pc, 1, lo, hi), 1, seg.sym)
      : nextRun(st, { pcs, sym: seg.sym, group: [0], turn: 'edges', lo, hi });
    return st.note;
  });
}

/** The walking register the auto-played bass keeps to (G1–D3), and where it starts (C2). */
export const WALK_LO = 31, WALK_HI = 50, WALK_START = 36;

/**
 * A walking drill played for the player: a note per slot that keeps the drill's rules, as the grader checks them.
 * Among the notes that count it takes the nearest, carrying on the way it was going and turning near the edges of
 * the register; a repeated note only where nothing else counts (roots on every beat).
 */
export function createAutoWalk(o: { chart: Chart; drillId: string; choruses: number }): AutoLine {
  const d = getWalkDrill(o.drillId);
  let dir = 1;
  return lazyLine(o.chart, d.step, o.choruses, 0.5, (prev, _seg, _prevSeg, beat, prev2) => {
    const t = walkTargetAt(d, o.chart, mod(beat, o.chart.totalBeats));
    const cands: number[] = [];
    for (const pc of t.pcs) for (let m = 28 + mod(pc - 28, 12); m <= 55; m += 12) cands.push(m);
    if (prev === null) return nearestTo(cands, WALK_START);
    let pool = cands;
    if (t.move) {
      const ok = cands.filter((m) => checkMove(t.move!, prev, m, t.pcs, prev2).ok && (m !== prev || t.move === 'same'));
      if (ok.length) pool = ok;
    }
    // a note an octave drop follows sits high enough to fall from; the root of a descending pattern, high enough to walk down from
    // a chord tone between a note and its octave: on the side the octave fits
    if (t.role === 'between') {
      const up = prev + 12 <= WALK_HI + 3 ? 1 : -1;
      const inside = cands.filter((m) => (m - prev) * up > 0 && Math.abs(m - prev) < 12);
      if (inside.length) pool = inside;
    }
    const floor = t.then === 'drop' ? WALK_LO + 12 : t.then === '7' ? WALK_LO + 10 : WALK_LO;
    // an approach note goes where its resolution fits on the instrument (not a half step above its lowest note's root)
    const into = t.next && bassPc(t.next);
    const resolves = (m: number) => {
      if (into === undefined) return true;
      for (let x = 28 + mod(into - 28, 12); x <= 55; x += 12) if (checkMove('resolve', m, x, [into]).ok) return true;
      return false;
    };
    const cost = (m: number) => Math.abs(m - prev) + (m === prev ? 5 : 0) + (m !== prev && Math.sign(m - prev) !== dir ? 1.5 : 0)
      + Math.max(0, floor - m) * 2 + Math.max(0, m - WALK_HI) * 2 + (resolves(m) ? 0 : 50);
    const n = pool.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    if (t.move === 'drop') return n; // a drop and back: the way the line was going stays
    if (n !== prev) dir = Math.sign(n - prev);
    if (n >= WALK_HI - 2) dir = -1;
    if (n <= WALK_LO + 2) dir = 1;
    return n;
  }, walkSlots(o.chart, d));
}

/**
 * A walking drill's line written out, as a Solo for the score: the notes `createAutoWalk` plays, each lasting to the
 * next (quarter notes; half notes in a two-feel), `shift` semitones up (a bass is written an octave above how it
 * sounds). Note `s` is slot `s`, as the grader counts them.
 */
export function walkSolo(chart: Chart, drillId: string, choruses: number, shift = 0): Solo {
  const line = createAutoWalk({ chart, drillId, choruses });
  const d = getWalkDrill(drillId);
  const T = chart.totalBeats;
  const made: SoloNote[][] = [];
  for (let k = 0; k < choruses; k++) {
    const notes = line.between(k * T, (k + 1) * T);
    made.push(notes.map((n, j) => ({
      beat: n.beat - k * T, len: (notes[j + 1]?.beat ?? (k + 1) * T) - n.beat, midi: n.midi + shift, fig: 'target', group: n.i,
      // an approach note spelled from the chord it leads into (A♭ into G7, not G♯)
      ...(walkTargetAt(d, chart, n.beat - k * T).next && { spell: (notes[j + 1]?.beat ?? (k + 1) * T) - k * T }),
    })));
  }
  return soloFromChoruses(made, T);
}

export interface AutoRunOptions {
  chart: Chart;
  drillId: string;
  scales: ScaleChoice[];
  lo: number;
  hi: number;
  turn: Turn;
  start: Dir;
  step: 0.5 | 1;
  swing: number;
  choruses: number;
}

/** Hands together's right hand: the run from its suggested start (the chord root at the range's edge), as graded. */
export function createAutoRun(o: AutoRunOptions): AutoLine {
  const { group, alternate } = getRunDrill(o.drillId);
  let st: RunState | null = null;
  return lazyLine(o.chart, o.step, o.choruses, o.swing, (prev, seg) => {
    st = !st || prev === null ? startRun(runStartNote(seg.chord.root.pc, o.start, o.lo, o.hi, group, o.scales[seg.index].pcs), o.start, seg.sym)
      : nextRun(st, { pcs: o.scales[seg.index].pcs, sym: seg.sym, group, alternate, turn: o.turn, lo: o.lo, hi: o.hi });
    return st.note;
  });
}

/** A steady pseudo-random number in [0, 1) for note `i`: the same solo is played the same way every time. */
const hash = (i: number): number => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

/**
 * An invented solo as written, played like a horn player would: eighths swung, grace notes crushed in, and bebop
 * articulation. The "and"s accented, the top of each line louder, notes on the beat inside a falling run ghosted, each
 * phrase rising and falling in loudness, a short last note popped ("doo-BOP"); eighths legato, an accented "and" before
 * a longer note clipped; on-beat notes a hair behind (laid back). The grader still hears every note within its window.
 * A real solo's notes (core/stitch) are played as their player played them: their velocity, and in a swing feel their
 * timing (`SoloNote.feel`, where the grader hears them too: `playedBeat`). A straight feel plays them on the grid.
 */
export function createAutoSolo(solo: Solo, chart: Chart, choruses: number, swing: number): AutoLine {
  const total = Number.isFinite(choruses) ? solo.firstOf(choruses) : Infinity;
  const swung = (b: number) => swungBeat(b, swing);
  /** Where note i is played (the swung grid, or a real solo's own timing). */
  const played = (i: number) => playedBeat(solo.note(i), swing);
  const frac = (b: number) => b - Math.floor(b);
  const isAnd = (b: number) => Math.abs(frac(b) - 0.5) < 1e-6;
  const isTrip = (b: number) => frac(b) > 1e-6 && !isAnd(b);
  /** Where note `i` is in its phrase, 0 (first) to 1 (last). */
  const inPhrase = (i: number) => {
    let a = i, b = i;
    while (a > 0 && i - a < 64 && !solo.note(a - 1).end) a--;
    while (b + 1 < total && b - i < 64 && !solo.note(b).end) b++;
    return b > a ? (i - a) / (b - a) : 1;
  };
  /** Note `i`, and (i - 0.5) its grace note. */
  const strikes = (i: number): AutoNote[] => {
    const n = solo.note(i);
    const prev = i > 0 ? solo.note(i - 1) : null;
    const next = i + 1 < total ? solo.note(i + 1) : null;
    const and = isAnd(n.beat), trip = isTrip(n.beat);
    const ghost = !and && !trip && n.fig !== 'target' && !n.end && !!prev && !!next && !prev.end
      && prev.midi > n.midi && next.midi < n.midi && hash(i) < 0.6;
    let vel = 0.6 + 0.07 * Math.sin(Math.PI * inPhrase(i)); // the phrase's arc
    if (and) vel += 0.08;
    if (prev && next && !prev.end && n.midi > prev.midi && n.midi >= next.midi) vel += 0.1; // the top of a line
    if (n.fig === 'target' && chart.barAt(n.beat).beatInBar === 0) vel += 0.04;
    if (n.end) vel += n.len <= 0.5 ? 0.12 : 0.02;
    vel += (hash(i + 7) - 0.5) * 0.06;
    if (ghost) vel = 0.4;
    if (n.vel !== undefined) vel = n.vel / 127; // a real solo: as the player played it
    vel = Math.max(0.25, Math.min(1, vel));
    const gap = next ? next.beat - (n.beat + n.len) : 1; // a rest after it
    const art = ghost ? 0.7 : n.end && n.len <= 0.5 ? 0.55 : n.len > 0.5 ? 0.93 : trip ? 0.9 : and && (gap > 1e-6 || (next?.len ?? 0) > 0.5) ? 0.75 : 0.92;
    const slot = swung(n.beat);
    let main: AutoNote;
    if (n.feel !== undefined) {
      // as the player played it: their own timing and length (`held`, to the next note as played), legato
      const beat = played(i), held = n.held ?? n.len * 0.95;
      main = { i, beat, dur: Math.max(0.06, next ? Math.min(held, played(i + 1) - beat - 0.01) : held), vel, midi: n.midi };
    } else {
      const laid = (!and && !trip ? 0.015 : 0) + (hash(i + 13) - 0.5) * 0.02; // a hair behind the beat
      main = { i, beat: slot + laid, dur: Math.max(0.06, (swung(n.beat + n.len) - slot) * art), vel, midi: n.midi };
    }
    const beat = main.beat;
    if (n.grace === undefined) return [main];
    return [{ i: i - 0.5, beat: beat - GRACE_LEAD, dur: GRACE_LEAD, vel: Math.max(0.25, vel - 0.15), midi: n.grace }, main];
  };
  /** First note whose strikes (grace included) may fall at or after `beat`. */
  const firstFrom = (beat: number) => {
    let i = Math.max(0, solo.indexAt(beat - 1));
    while (i < total && played(i) + 0.03 < beat) i++;
    return i;
  };
  const between = (from: number, to: number): AutoNote[] => {
    const out: AutoNote[] = [];
    // a grace note may fall just before `from`, its note just after: start a note early and keep only what's in range
    for (let i = firstFrom(from - GRACE_LEAD); i < total && played(i) - GRACE_LEAD - 0.03 < to; i++) {
      for (const s of strikes(i)) if (s.beat >= from && s.beat < to) out.push(s);
    }
    return out;
  };
  return {
    between,
    at(beat) {
      // the last note struck at or before the beat (a played-early or -late note may be out of the written order's way)
      let hit: AutoNote | null = null;
      for (let i = Math.max(0, firstFrom(beat + 1e-9) - 1); i < total && played(i) - 0.03 <= beat; i++) {
        const st = strikes(i), s = st[st.length - 1];
        if (s.beat <= beat + 1e-9 && (!hit || s.beat >= hit.beat)) hit = s;
      }
      return hit && beat < hit.beat + hit.dur ? hit : null;
    },
  };
}
