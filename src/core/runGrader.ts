// Real-time grading of right-hand runs (core/runs) through each chord's scale (core/scales).
// One note per slot (every eighth or every beat; swung eighths land on the swung beat). The run starts on the first
// scale tone the player plays; from there each slot expects one note. A note of the scale off the pattern is
// marked and the run carries on from it (so a player who slips can keep going); a note outside the scale is wrong
// and the run carries on as if the expected note had been played. Times are seconds on the TempoMap's clock.
import type { Chart, Segment } from './chart';
import { describe, type Chord, type PitchDescription } from './chords';
import { mod } from './notes';
import { getRunDrill, nextRun, runStartNote, startRun, type Dir, type RunDrill, type RunState, type Turn } from './runs';
import type { ScaleChoice } from './scales';
import type { TempoMap } from './tempoMap';

export interface RunSlot {
  s: number;
  /** Global beat on the grid (2.5 = the "and" of 3), and where it is played (swung). */
  beat: number;
  playBeat: number;
  /** Chart-local beat of the beat it falls in, for the chart's marks. */
  chartBeat: number;
  chorus: number;
  seg: Segment;
  chord: Chord;
  scale: ScaleChoice;
  note: number | null;
  dev: number;
  result: RunEvent | null;
  finalized: boolean;
  /** The run before this slot (null: not started yet). */
  before: RunState | null;
}

export type RunVerdict = 'good' | 'off' | 'wrong';

export type RunEvent =
  | {
    kind: 'run'; midi: number; dev: number; slot: RunSlot; verdict: RunVerdict;
    /** The note the run expected (null: this note starts the run). */
    expected: number | null;
    desc: PitchDescription;
  }
  | { kind: 'runMissed'; slot: RunSlot; expected: number | null }
  | { kind: 'runOffbeat'; midi: number; dev: number; slot: RunSlot }
  | { kind: 'runExtra'; midi: number; dev: number; slot: RunSlot };

export interface RunStats {
  slots: number; played: number; correct: number; off: number; wrong: number; missed: number; offbeat: number; extras: number;
  timing: number[];
  byChord: Record<string, { attempts: number; errors: number }>;
}

export interface RunSummary extends RunStats {
  meanMs: number;
  sdMs: number;
  worst: { sym: string; attempts: number; errors: number }[];
}

export interface RunOptions {
  chart: Chart;
  drillId: string;
  tempoMap: TempoMap;
  /** Each segment's scale, by segment index (core/scales chartScales). */
  scales: ScaleChoice[];
  /** The right hand's range: the run turns around at its edges. */
  lo: number;
  hi: number;
  turn: Turn;
  start: Dir;
  /** Beats per note: 0.5 = eighths, 1 = quarters. */
  step: 0.5 | 1;
  /** Where an off-beat eighth falls in its beat: 0.5 straight, 2/3 swung. */
  swing: number;
  tolerance: number; // seconds
  choruses?: number;
  /** Chart-local beat the session starts at: nothing before it is graded. Default 0. */
  startBeat?: number;
}

export interface RunHint {
  chord: Chord;
  scale: ScaleChoice;
  /** The next note(s) to play: the run's next, or where to start it. */
  next: number[];
  started: boolean;
}

export interface RunGrader {
  noteOn(midi: number, time: number): RunEvent | null;
  tick(now: number): RunEvent[];
  done(): boolean;
  hintFor(time: number): RunHint;
  summary(): RunSummary;
  readonly drill: RunDrill;
  readonly stats: RunStats;
  readonly step: number;
  readonly endBeat: number;
}

export function createRunGrader(o: RunOptions): RunGrader {
  const { chart, tempoMap: map } = o;
  const drill = getRunDrill(o.drillId);
  const choruses = o.choruses ?? 1;
  const endBeat = chart.totalBeats * choruses;

  // chart-local grid beats: every `step` from each bar line
  const grid: number[] = [];
  for (const bar of chart.bars) for (let k = 0; k < bar.beats - 1e-9; k += o.step) grid.push(bar.startBeat + k);
  const perChorus = grid.length;
  const total = perChorus * choruses;
  const swung = (b: number) => (b % 1 ? Math.floor(b) + o.swing : b);

  const stats: RunStats = { slots: 0, played: 0, correct: 0, off: 0, wrong: 0, missed: 0, offbeat: 0, extras: 0, timing: [], byChord: {} };
  const slots = new Map<number, RunSlot>();
  /** The run after the last resolved slot, and the next slot to resolve. */
  let state: RunState | null = null;
  /** The first slot graded: the first at or after the start beat. */
  const first = Math.max(0, grid.findIndex((b) => b >= (o.startBeat ?? 0) - 1e-9));
  let resolved = first;

  const gridBeat = (s: number) => Math.floor(s / perChorus) * chart.totalBeats + grid[mod(s, perChorus)];
  const slotTime = (s: number) => map.beatToTime(swung(gridBeat(s)));
  const inRange = (s: number) => s >= first && s < total;
  const tolAt = (s: number) => {
    const gap = Math.min(slotTime(s + 1) - slotTime(s), s > 0 ? slotTime(s) - slotTime(s - 1) : Infinity);
    return Math.min(o.tolerance, 0.45 * gap);
  };
  const chordStat = (sym: string) => (stats.byChord[sym] ??= { attempts: 0, errors: 0 });

  function getSlot(s: number): RunSlot {
    let sl = slots.get(s);
    if (!sl) {
      const beat = gridBeat(s);
      const seg = chart.segAt(beat);
      sl = {
        s, beat, playBeat: swung(beat), chartBeat: Math.floor(mod(beat, chart.totalBeats)), chorus: Math.floor(beat / chart.totalBeats),
        seg, chord: seg.chord, scale: o.scales[seg.index], note: null, dev: 0, result: null, finalized: false, before: null,
      };
      slots.set(s, sl);
    }
    return sl;
  }

  /** The note the run expects at slot `sl`, coming from `st` (null before it has started). */
  const expectAt = (st: RunState | null, sl: RunSlot): RunState | null =>
    st && nextRun(st, { pcs: sl.scale.pcs, sym: sl.seg.sym, group: drill.group, alternate: drill.alternate, turn: o.turn, lo: o.lo, hi: o.hi });

  function nearestSlot(time: number): number {
    const beat = map.timeToBeat(time);
    const chorus = Math.floor(beat / chart.totalBeats);
    const local = beat - chorus * chart.totalBeats;
    let i = -1;
    while (i + 1 < perChorus && swung(grid[i + 1]) <= local) i++;
    const before = chorus * perChorus + i;
    return Math.abs(time - slotTime(before)) <= Math.abs(slotTime(before + 1) - time) ? before : before + 1;
  }

  /** Close slot `sl` with no note: the run goes on as expected. */
  function miss(sl: RunSlot): RunEvent {
    sl.before = state;
    const exp = expectAt(state, sl);
    state = exp;
    stats.missed++;
    const cs = chordStat(sl.chord.sym); cs.attempts++; cs.errors++;
    sl.result = { kind: 'runMissed', slot: sl, expected: exp?.note ?? null };
    return sl.result;
  }

  /** Grade a note in slot `sl` (the next to resolve). */
  function play(sl: RunSlot, midi: number, dev: number): RunEvent {
    sl.before = state;
    sl.note = midi;
    sl.dev = dev;
    const exp = expectAt(state, sl);
    const inScale = sl.scale.pcs.includes(mod(midi, 12));
    let verdict: RunVerdict;
    if (!exp) {
      verdict = inScale ? 'good' : 'wrong';
      if (inScale) state = startRun(midi, o.start, sl.seg.sym);
    } else if (midi === exp.note) {
      verdict = 'good';
      state = exp;
    } else if (inScale) {
      // off the pattern but in the scale: carry on from here, the way the player went
      verdict = 'off';
      const prev = state!.note;
      const dir: Dir = midi > prev ? 1 : midi < prev ? -1 : exp.dir;
      state = startRun(midi, dir, sl.seg.sym);
    } else {
      verdict = 'wrong';
      state = exp;
    }
    stats.played++;
    stats.timing.push(dev);
    if (verdict === 'good') stats.correct++;
    else if (verdict === 'off') stats.off++;
    else stats.wrong++;
    const cs = chordStat(sl.chord.sym);
    cs.attempts++;
    if (verdict !== 'good') cs.errors++;
    sl.result = { kind: 'run', midi, dev, slot: sl, verdict, expected: exp?.note ?? null, desc: describe(midi, sl.chord) };
    return sl.result;
  }

  /** Close every slot before `s` that's still open: its time has passed. */
  function closeBefore(s: number, out: RunEvent[] = []): RunEvent[] {
    while (resolved < s && inRange(resolved)) {
      const sl = getSlot(resolved);
      if (!sl.result) out.push(miss(sl));
      resolved++;
    }
    return out;
  }

  function noteOn(midi: number, t: number): RunEvent | null {
    const s = nearestSlot(t);
    if (!inRange(s)) return null;
    const dev = t - slotTime(s);
    const sl = getSlot(s);
    if (Math.abs(dev) > tolAt(s)) {
      stats.offbeat++;
      return { kind: 'runOffbeat', midi, dev, slot: sl };
    }
    if (sl.note !== null) {
      stats.extras++;
      return { kind: 'runExtra', midi, dev, slot: sl };
    }
    if (s < resolved) {
      // closed as missed a moment before this note arrived: take the miss back, if nothing has been graded since
      if (s !== resolved - 1 || sl.result?.kind !== 'runMissed') { stats.extras++; return { kind: 'runExtra', midi, dev, slot: sl }; }
      stats.missed--;
      const cs = chordStat(sl.chord.sym); cs.attempts--; cs.errors--;
      if (sl.finalized) { sl.finalized = false; stats.slots--; }
      state = sl.before;
      resolved = s;
    }
    pendingMisses.push(...closeBefore(s)); // reported by the next tick
    const r = play(sl, midi, dev);
    resolved = s + 1;
    return r;
  }

  function tick(now: number): RunEvent[] {
    const out: RunEvent[] = [];
    let s = resolved;
    // slots whose window has closed
    while (inRange(s) && slotTime(s) + tolAt(s) + 0.03 < now) s++;
    closeBefore(s, out);
    // count and forget the slots that are over
    for (const [k, sl] of slots) {
      if (k < resolved && !sl.finalized) { sl.finalized = true; stats.slots++; }
      if (k < resolved - 8) slots.delete(k);
    }
    return [...pendingMisses.splice(0), ...out];
  }
  /** Misses found while grading a note: reported by the next tick. */
  const pendingMisses: RunEvent[] = [];

  function hintFor(t: number): RunHint {
    let s = Math.max(first, nearestSlot(t));
    if (s < resolved) s = resolved;
    if (!inRange(s)) s = Math.max(first, total - 1);
    const sl = getSlot(s);
    // walk the expected run forward from the last resolved slot to this one
    let st = state;
    for (let k = resolved; k < s && st; k++) st = expectAt(st, getSlot(k));
    const exp = expectAt(st, sl);
    if (exp) return { chord: sl.chord, scale: sl.scale, next: [exp.note], started: true };
    return { chord: sl.chord, scale: sl.scale, next: [runStartNote(sl.chord.root.pc, o.start, o.lo, o.hi, drill.group, sl.scale.pcs)], started: false };
  }

  function summary(): RunSummary {
    const t = stats.timing;
    const mean = t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0;
    const sd = t.length ? Math.sqrt(t.reduce((a, b) => a + (b - mean) ** 2, 0) / t.length) : 0;
    const worst = Object.entries(stats.byChord)
      .filter(([, v]) => v.errors > 0)
      .sort((a, b) => b[1].errors / b[1].attempts - a[1].errors / a[1].attempts || b[1].errors - a[1].errors)
      .slice(0, 5)
      .map(([sym, v]) => ({ sym, ...v }));
    return { ...stats, timing: [...t], meanMs: mean * 1000, sdMs: sd * 1000, worst };
  }

  return { noteOn, tick, hintFor, summary, done: () => resolved >= total, drill, stats, step: o.step, endBeat };
}
