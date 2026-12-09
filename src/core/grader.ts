// Real-time grading. Targets ("slots") live in beats; a TempoMap turns them into clock times.
// All times passed in are seconds on the same clock as the TempoMap (the audio clock, as heard).
import type { Chart, Segment } from './chart';
import { describe, type Chord, type ChordMember, type PitchDescription } from './chords';
import { getExercise, nearestTargets } from './exercises';
import { mod } from './notes';
import type { TempoMap } from './tempoMap';
import { checkMove, type Move, type Role } from './walking';

export interface Slot {
  s: number; // global slot index
  beat: number; // global beat
  chartBeat: number; // beat within the chart
  chorus: number;
  seg: Segment;
  chord: Chord;
  note: number | null;
  dev: number; // seconds early (-) / late (+)
  result: GradeEvent | null;
  finalized: boolean;
}

export interface VoiceLeading {
  ok: boolean;
  prev: number;
  nearest: number[];
  distance: number;
  moved: number;
  /** Walking: the move asked for (a step within a chord, an approach resolving); unset, the nearest guide tone. */
  why?: Move;
}

export type Verdict = 'good' | 'wrong' | 'vl';

export type GradeEvent =
  | { kind: 'note'; midi: number; dev: number; slot: Slot; verdict: Verdict; okPitch: boolean; vl: VoiceLeading | null; desc: PitchDescription; expected: ChordMember[]; walk?: { role: Role; want: string; next?: Chord } }
  | { kind: 'missed'; slot: Slot }
  | { kind: 'offbeat'; midi: number; dev: number; slot: Slot }
  | { kind: 'extra'; midi: number; dev: number; slot: Slot };

export interface GraderStats {
  slots: number; played: number; correct: number; wrongPitch: number;
  vlChecked: number; vlOk: number; missed: number; extras: number; offbeat: number;
  timing: number[];
  byChord: Record<string, { attempts: number; errors: number }>;
}

export interface Summary extends GraderStats {
  meanMs: number;
  sdMs: number;
  worst: { sym: string; attempts: number; errors: number }[];
  tolMs: number;
}

export interface GraderOptions {
  chart: Chart;
  exerciseId: string;
  tempoMap: TempoMap;
  /** Timing window, seconds either side of the target. */
  tolerance: number;
  /** Number of passes through the chart; Infinity loops forever. */
  choruses?: number;
  /** Chart-local beat the session starts at: nothing before it is graded. Default 0. */
  startBeat?: number;
  /**
   * Stop & go: the clock waits at each note until it is played right (stopping once its timing window has passed).
   * A note after the beat counts for it (past the window, on time: it was waited for); a wrong one is graded and the beat stays open for another try; it is never
   * missed. `waitBeat()` says where the clock should wait.
   */
  stopGo?: boolean;
}

export interface Hint {
  chord: Chord; targets: number[]; nearest: number[];
  /** Walking: what the beat asks for, and (an approach) the chord it leads into. */
  want?: string; next?: Chord;
}

export interface Grader {
  noteOn(midi: number, time: number): GradeEvent | null;
  /** Close every slot whose timing window has passed; returns the misses. */
  tick(now: number): GradeEvent[];
  done(): boolean;
  hintFor(time: number): Hint;
  summary(): Summary;
  readonly stats: GraderStats;
  readonly step: number;
  readonly endBeat: number;
  /** Stop & go: the global beat of the first note not yet played right (where the clock waits), null when none is left. */
  waitBeat(): number | null;
}

export function createGrader(opts: GraderOptions): Grader {
  const { chart, tempoMap: map } = opts;
  const ex = getExercise(opts.exerciseId);
  const choruses = opts.choruses ?? 1;
  const endBeat = chart.totalBeats * choruses;

  // Chart-local beats that carry a target: every `step` beats from each bar line.
  let slotBeats: number[] = [];
  if (ex.slotBeats) slotBeats = ex.slotBeats(chart);
  else for (const bar of chart.bars) for (let k = 0; k < bar.beats; k += ex.step) slotBeats.push(bar.startBeat + k);
  const perChorus = slotBeats.length;
  const totalSlots = perChorus * choruses;

  const slots = new Map<number, Slot>();
  /** The first slot graded: the first at or after the start beat. */
  const first = Math.max(0, slotBeats.findIndex((b) => b >= (opts.startBeat ?? 0) - 1e-9));
  let nextToFinalize = first;
  /** Stop & go: the slot the clock waits at (the first not yet played right). */
  let waitS = first;
  const stats: GraderStats = {
    slots: 0, played: 0, correct: 0, wrongPitch: 0, vlChecked: 0, vlOk: 0,
    missed: 0, extras: 0, offbeat: 0, timing: [], byChord: {},
  };

  const slotBeat = (s: number) => Math.floor(s / perChorus) * chart.totalBeats + slotBeats[mod(s, perChorus)];
  const slotTime = (s: number) => map.beatToTime(slotBeat(s));
  const inRange = (s: number) => s >= first && s < totalSlots;
  // A slot's timing window, capped so neighbouring windows never overlap.
  const tolAt = (s: number) => {
    const gap = Math.min(slotTime(s + 1) - slotTime(s), s > 0 ? slotTime(s) - slotTime(s - 1) : Infinity);
    return Math.min(opts.tolerance, 0.45 * gap);
  };

  function getSlot(s: number): Slot {
    let sl = slots.get(s);
    if (!sl) {
      const beat = slotBeat(s);
      const seg = chart.segAt(beat);
      sl = {
        s, beat, chartBeat: mod(beat, chart.totalBeats), chorus: Math.floor(beat / chart.totalBeats),
        seg, chord: seg.chord, note: null, dev: 0, result: null, finalized: false,
      };
      slots.set(s, sl);
    }
    return sl;
  }

  /** Index of the slot nearest in time to `time`. */
  function nearestSlot(time: number): number {
    const beat = map.timeToBeat(time);
    const chorus = Math.floor(beat / chart.totalBeats);
    const local = beat - chorus * chart.totalBeats;
    let i = -1;
    while (i + 1 < perChorus && slotBeats[i + 1] <= local) i++;
    const before = chorus * perChorus + i;
    return Math.abs(time - slotTime(before)) <= Math.abs(slotTime(before + 1) - time) ? before : before + 1;
  }

  const chordStat = (sym: string) => (stats.byChord[sym] ??= { attempts: 0, errors: 0 });

  /** Stop & go: the clock has reached the slot it waits at (by time `t`): what's played now is for it. */
  const waitedAt = (t: number) => !!opts.stopGo && inRange(waitS) && t >= slotTime(waitS);

  function noteOn(midi: number, t: number): GradeEvent | null {
    const waited = waitedAt(t);
    const s = waited ? waitS : nearestSlot(t);
    if (!inRange(s)) return null;
    // waited for (past its window: the clock stopped there): on time
    const dev = waited && t - slotTime(s) > tolAt(s) ? 0 : t - slotTime(s);
    const sl = getSlot(s);
    if (Math.abs(dev) > tolAt(s)) {
      stats.offbeat++;
      return { kind: 'offbeat', midi, dev, slot: sl };
    }
    if (sl.finalized && sl.note === null && sl.result) {
      // the note arrived just after we had already marked this slot missed: undo the miss
      stats.missed--;
      const cs = chordStat(sl.chord.sym); cs.attempts--; cs.errors--;
      sl.result = null;
    }
    if (sl.note !== null) {
      stats.extras++;
      return { kind: 'extra', midi, dev, slot: sl };
    }
    sl.note = midi;
    sl.dev = dev;
    const chord = sl.chord;
    const walk = ex.targetsAt?.(chart, sl.chartBeat);
    const targets = walk ? walk.pcs : ex.targetPcs(chord);
    const okPitch = targets.includes(mod(midi, 12));

    const prevSl = slots.get(s - 1);
    const prev = prevSl && prevSl.note !== null ? prevSl.note : null;
    const change = !!prevSl && prevSl.seg.sym !== sl.seg.sym;
    let vl: VoiceLeading | null = null;
    if (walk?.move && okPitch && prev !== null) {
      const m = checkMove(walk.move, prev, midi, targets, slots.get(s - 2)?.note);
      if (m.nearest.length) vl = m; // nothing to move to (no scale tone a step away, no approach before): not checked
    } else if (!walk && ex.voiceLead && okPitch && prev !== null && change) {
      const near = nearestTargets(prev, targets);
      const moved = Math.abs(midi - prev);
      vl = { ok: moved === near.distance, prev, nearest: near.notes, distance: near.distance, moved };
    }
    const verdict: Verdict = !okPitch ? 'wrong' : vl && !vl.ok ? 'vl' : 'good';
    // Stop & go: only the right note fills the beat (and lets the clock go on); a wrong one leaves it open to try again
    const fills = !opts.stopGo || verdict === 'good';
    if (!fills) sl.note = null;
    else if (opts.stopGo && s === waitS) waitS++;

    stats.played++;
    stats.timing.push(dev);
    if (verdict === 'good') stats.correct++;
    if (!okPitch) stats.wrongPitch++;
    if (vl) { stats.vlChecked++; if (vl.ok) stats.vlOk++; }
    const cs = chordStat(chord.sym);
    cs.attempts++;
    if (verdict !== 'good') cs.errors++;

    const res: GradeEvent = {
      kind: 'note', midi, dev, slot: sl, verdict, okPitch, vl, desc: describe(midi, chord),
      expected: chord.members.filter((mb) => targets.includes(mod(chord.root.pc + mb.semis, 12))),
      ...(walk && { walk: { role: walk.role, want: walk.want, next: walk.next } }),
    };
    sl.result = res;
    return res;
  }

  function tick(now: number): GradeEvent[] {
    const out: GradeEvent[] = [];
    while (inRange(nextToFinalize) && !(opts.stopGo && nextToFinalize >= waitS) && slotTime(nextToFinalize) + tolAt(nextToFinalize) + 0.03 < now) {
      const sl = getSlot(nextToFinalize);
      sl.finalized = true;
      stats.slots++;
      if (sl.note === null) {
        stats.missed++;
        const cs = chordStat(sl.chord.sym); cs.attempts++; cs.errors++;
        sl.result = { kind: 'missed', slot: sl };
        out.push(sl.result);
      }
      slots.delete(nextToFinalize - 4); // keep memory bounded; recent slots are still needed for voice leading
      nextToFinalize++;
    }
    return out;
  }

  function hintFor(t: number): Hint {
    let s = waitedAt(t) ? waitS : Math.max(first, nearestSlot(t));
    if (getSlot(s).note !== null) s++;
    const sl = getSlot(s);
    const walk = ex.targetsAt?.(chart, sl.chartBeat);
    const targets = walk ? walk.pcs : ex.targetPcs(sl.chord);
    let prev: number | null = null;
    for (let k = s - 1; k >= s - 2; k--) {
      const p = slots.get(k);
      if (p && p.note !== null) { prev = p.note; break; }
    }
    if (walk) {
      // a step: the scale tones a step away; resolving: the nearest root; else the targets as they are
      const near = prev === null || !walk.move ? [] : walk.move !== 'resolve' ? checkMove(walk.move, prev, prev, targets, slots.get(s - 2)?.note).nearest : nearestTargets(prev, targets).notes;
      return { chord: sl.chord, targets, nearest: near, want: walk.want, next: walk.next };
    }
    const nearest = ex.voiceLead && prev !== null ? nearestTargets(prev, targets).notes : [];
    return { chord: sl.chord, targets, nearest };
  }

  function summary(): Summary {
    const t = stats.timing;
    const mean = t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0;
    const sd = t.length ? Math.sqrt(t.reduce((a, b) => a + (b - mean) ** 2, 0) / t.length) : 0;
    const worst = Object.entries(stats.byChord)
      .filter(([, v]) => v.errors > 0)
      .sort((a, b) => b[1].errors / b[1].attempts - a[1].errors / a[1].attempts || b[1].errors - a[1].errors)
      .slice(0, 5)
      .map(([sym, v]) => ({ sym, ...v }));
    return { ...stats, timing: [...t], meanMs: mean * 1000, sdMs: sd * 1000, worst, tolMs: opts.tolerance * 1000 };
  }

  return {
    noteOn, tick, hintFor, summary,
    done: () => nextToFinalize >= totalSlots,
    stats, step: ex.step, endBeat,
    waitBeat: () => (opts.stopGo && inRange(waitS) ? slotBeat(waitS) : null),
  };
}
