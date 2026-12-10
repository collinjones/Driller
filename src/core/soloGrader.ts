// Real-time grading of an invented solo (core/solo) played back note for note.
// Every note of the solo is a slot at its own (swung) time. A note played near a slot is graded against it: the
// solo's note is right, the same note in another octave is "octave" (counted apart), anything else is wrong. A slot
// whose window passes with nothing played is missed; notes far from any slot are off the beat (or in a rest), and
// a second note in a slot is extra. A note's grace note, played just before it, is welcome but not graded as a note:
// leaving it out costs nothing. Times are seconds on the TempoMap's clock.
import type { Chart, Segment } from './chart';
import { describe, type Chord, type PitchDescription } from './chords';
import type { Figure } from './licks';
import { mod } from './notes';
import { GRACE_LEAD, noteChordBeat, type Solo, type SoloNote } from './solo';
import type { TempoMap } from './tempoMap';

export interface SoloSlot {
  s: number;
  sn: SoloNote;
  /** Where it's played (swung), and the chart-local beat of the beat it falls in, for the chart's marks. */
  playBeat: number;
  chartBeat: number;
  chorus: number;
  seg: Segment;
  chord: Chord;
  note: number | null;
  dev: number;
  result: SoloEvent | null;
  finalized: boolean;
  /** Its grace note was played. */
  graced: boolean;
}

export type SoloVerdict = 'good' | 'octave' | 'wrong';

export type SoloEvent =
  | { kind: 'solo'; midi: number; dev: number; slot: SoloSlot; verdict: SoloVerdict; desc: PitchDescription }
  | { kind: 'soloMissed'; slot: SoloSlot }
  /** A note's grace note, played (not graded as a note). */
  | { kind: 'soloGrace'; midi: number; slot: SoloSlot }
  /** Nowhere near a note of the solo: `rest` when the solo is resting there. */
  | { kind: 'soloOffbeat'; midi: number; dev: number; slot: SoloSlot; rest: boolean }
  | { kind: 'soloExtra'; midi: number; dev: number; slot: SoloSlot };

export interface SoloStats {
  slots: number; played: number; correct: number; octave: number; wrong: number; missed: number; offbeat: number; extras: number;
  /** Grace notes played (of those the solo has, so far). */
  graces: number;
  timing: number[];
  byChord: Record<string, { attempts: number; errors: number }>;
  /** By the figure each note belongs to (enclosures, arpeggios…). */
  byFig: Partial<Record<Figure, { attempts: number; errors: number }>>;
}

export interface SoloSummary extends SoloStats {
  meanMs: number;
  sdMs: number;
  worst: { sym: string; attempts: number; errors: number }[];
  worstFigs: { fig: Figure; attempts: number; errors: number }[];
}

export interface SoloGraderOptions {
  chart: Chart;
  solo: Solo;
  tempoMap: TempoMap;
  /** Where an off-beat eighth falls in its beat: 0.5 straight, 2/3 swung. */
  swing: number;
  tolerance: number; // seconds
  choruses?: number;
  /** Chart-local beat the session starts at: nothing before it is graded. Default 0. */
  startBeat?: number;
}

export interface SoloHint {
  chord: Chord;
  /** The next note to play, and the rest of the phrase from it (a few notes). */
  next: SoloNote | null;
  ahead: SoloNote[];
}

export interface SoloGrader {
  noteOn(midi: number, time: number): SoloEvent | null;
  tick(now: number): SoloEvent[];
  done(): boolean;
  hintFor(time: number): SoloHint;
  summary(): SoloSummary;
  readonly stats: SoloStats;
  readonly endBeat: number;
}

/**
 * How far into the beat a line's swung "and" falls at a tempo: about 2/3 (a triplet) when slow, straighter as it gets
 * faster, as players do (the ride keeps its triplet; the line doesn't).
 */
export const swingFor = (bpm: number): number => Math.max(0.56, Math.min(0.68, 0.68 - (bpm - 60) * 0.0006));

/** Where a straight beat is played: an eighth's "and" swung, triplets and downbeats as they are. */
export const swungBeat = (b: number, swing: number): number => (Math.abs((b % 1) - 0.5) < 1e-6 ? Math.floor(b) + swing : b);
/**
 * Where a solo note is played: a real solo's note (core/stitch) in a swing feel where its player played it (`feel`),
 * so Auto-play sounds like the record and the player is heard against it; any other note on the swung grid.
 */
export const playedBeat = (n: Pick<SoloNote, 'beat' | 'feel'>, swing: number): number =>
  n.feel !== undefined && swing > 0.5 + 1e-9 ? n.beat + n.feel : swungBeat(n.beat, swing);

export function createSoloGrader(o: SoloGraderOptions): SoloGrader {
  const { chart, solo, tempoMap: map } = o;
  const choruses = o.choruses ?? 1;
  const endBeat = chart.totalBeats * choruses;
  const total = Number.isFinite(choruses) ? solo.firstOf(choruses) : Infinity;
  const first = Math.max(0, solo.indexAt((o.startBeat ?? 0) - 1e-6) + 1);

  const stats: SoloStats = { slots: 0, played: 0, correct: 0, octave: 0, wrong: 0, missed: 0, offbeat: 0, extras: 0, graces: 0, timing: [], byChord: {}, byFig: {} };
  const slots = new Map<number, SoloSlot>();
  let resolved = first;
  const pendingMisses: SoloEvent[] = [];

  const inRange = (s: number) => s >= first && s < total;
  const playBeat = (s: number) => playedBeat(solo.note(s), o.swing);
  const slotTime = (s: number) => map.beatToTime(playBeat(s));
  const tolAt = (s: number) => {
    const next = s + 1 < total ? slotTime(s + 1) - slotTime(s) : Infinity;
    const gap = Math.min(next, s > 0 ? slotTime(s) - slotTime(s - 1) : Infinity);
    return Math.min(o.tolerance, 0.45 * gap);
  };
  const tally = (sl: SoloSlot, error: boolean, sign = 1) => {
    const c = (stats.byChord[sl.chord.sym] ??= { attempts: 0, errors: 0 });
    const f = (stats.byFig[sl.sn.fig] ??= { attempts: 0, errors: 0 });
    for (const x of [c, f]) { x.attempts += sign; if (error) x.errors += sign; }
  };

  function getSlot(s: number): SoloSlot {
    let sl = slots.get(s);
    if (!sl) {
      const sn = solo.note(s);
      const seg = chart.segAt(noteChordBeat(sn));
      sl = {
        s, sn, playBeat: playedBeat(sn, o.swing), chartBeat: Math.floor(mod(sn.beat, chart.totalBeats)),
        chorus: Math.floor(sn.beat / chart.totalBeats), seg, chord: seg.chord, note: null, dev: 0, result: null, finalized: false, graced: false,
      };
      slots.set(s, sl);
    }
    return sl;
  }

  /**
   * The slot nearest a time (by its swung time): every note from half a beat before it to half a beat after, however
   * many (a fast run of a real solo puts eight or more in a beat).
   */
  function nearestSlot(time: number): number {
    const beat = map.timeToBeat(time);
    const i = solo.indexAt(beat + 0.5), i0 = Math.max(0, solo.indexAt(beat - 0.5) - 1);
    let best = Math.max(0, i), bestD = Infinity;
    for (let s = i0; s <= i + 1; s++) {
      if (s >= total) break;
      const d = Math.abs(time - slotTime(s));
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  function miss(sl: SoloSlot): SoloEvent {
    stats.missed++;
    tally(sl, true);
    sl.result = { kind: 'soloMissed', slot: sl };
    return sl.result;
  }

  function closeBefore(s: number, out: SoloEvent[] = []): SoloEvent[] {
    while (resolved < s && inRange(resolved)) {
      const sl = getSlot(resolved);
      if (!sl.result) out.push(miss(sl));
      resolved++;
    }
    return out;
  }

  function noteOn(midi: number, t: number): SoloEvent | null {
    const s = nearestSlot(t);
    if (!inRange(s)) return null;
    const sl = getSlot(s);
    const dev = t - slotTime(s);
    // its grace note: just before it (by up to the grace's lead and the timing window), before the note itself
    const lead = slotTime(s) - map.beatToTime(sl.playBeat - GRACE_LEAD);
    if (sl.sn.grace === midi && !sl.graced && sl.note === null && dev < 0.03 && dev > -(lead + tolAt(s))) {
      sl.graced = true;
      stats.graces++;
      return { kind: 'soloGrace', midi, slot: sl };
    }
    if (Math.abs(dev) > tolAt(s)) {
      stats.offbeat++;
      // the solo rests here: past a held note's end, or more than a beat from the nearest note
      const prev = s > 0 && slotTime(s) > t ? solo.note(s - 1) : sl.sn;
      const rest = map.beatToTime(playedBeat(prev, o.swing) + prev.len) < t && Math.abs(dev) > map.secondsPerBeatAt(sl.playBeat) * 0.75;
      return { kind: 'soloOffbeat', midi, dev, slot: sl, rest };
    }
    if (sl.note !== null) { stats.extras++; return { kind: 'soloExtra', midi, dev, slot: sl }; }
    if (s < resolved) {
      // closed as missed a moment before this note arrived: take the miss back, if nothing has been graded since
      if (s !== resolved - 1 || sl.result?.kind !== 'soloMissed') { stats.extras++; return { kind: 'soloExtra', midi, dev, slot: sl }; }
      stats.missed--;
      tally(sl, true, -1);
      if (sl.finalized) { sl.finalized = false; stats.slots--; }
      resolved = s;
    }
    pendingMisses.push(...closeBefore(s));
    const verdict: SoloVerdict = midi === sl.sn.midi ? 'good' : mod(midi - sl.sn.midi, 12) === 0 ? 'octave' : 'wrong';
    sl.note = midi;
    sl.dev = dev;
    stats.played++;
    stats.timing.push(dev);
    if (verdict === 'good') stats.correct++; else if (verdict === 'octave') stats.octave++; else stats.wrong++;
    tally(sl, verdict === 'wrong');
    sl.result = { kind: 'solo', midi, dev, slot: sl, verdict, desc: describe(midi, sl.chord) };
    resolved = s + 1;
    return sl.result;
  }

  function tick(now: number): SoloEvent[] {
    const out: SoloEvent[] = [];
    let s = resolved;
    while (inRange(s) && slotTime(s) + tolAt(s) + 0.03 < now) s++;
    closeBefore(s, out);
    for (const [k, sl] of slots) {
      if (k < resolved && !sl.finalized) { sl.finalized = true; stats.slots++; }
      if (k < resolved - 8) slots.delete(k);
    }
    return [...pendingMisses.splice(0), ...out];
  }

  function hintFor(t: number): SoloHint {
    let s = Math.max(resolved, first);
    // a slot whose window is open now counts from the nearest one
    const near = nearestSlot(t);
    if (near > s && inRange(near)) s = near;
    if (!inRange(s)) {
      const seg = chart.segAt(Math.max(0, map.timeToBeat(t)));
      return { chord: seg.chord, next: null, ahead: [] };
    }
    const next = solo.note(s);
    const ahead: SoloNote[] = [next];
    for (let k = s + 1; k < total && ahead.length < 8 && !ahead[ahead.length - 1].end; k++) ahead.push(solo.note(k));
    return { chord: chart.segAt(noteChordBeat(next)).chord, next, ahead };
  }

  function summary(): SoloSummary {
    const t = stats.timing;
    const mean = t.length ? t.reduce((a, b) => a + b, 0) / t.length : 0;
    const sd = t.length ? Math.sqrt(t.reduce((a, b) => a + (b - mean) ** 2, 0) / t.length) : 0;
    const rank = <K extends string>(rec: Partial<Record<K, { attempts: number; errors: number }>>) =>
      (Object.entries(rec) as [K, { attempts: number; errors: number }][])
        .filter(([, v]) => v.errors > 0)
        .sort((a, b) => b[1].errors / b[1].attempts - a[1].errors / a[1].attempts || b[1].errors - a[1].errors)
        .slice(0, 5);
    return {
      ...stats, timing: [...t], meanMs: mean * 1000, sdMs: sd * 1000,
      worst: rank(stats.byChord).map(([sym, v]) => ({ sym, ...v })),
      worstFigs: rank(stats.byFig).map(([fig, v]) => ({ fig, ...v })),
    };
  }

  return { noteOn, tick, hintFor, summary, done: () => resolved >= total, stats, endBeat };
}
