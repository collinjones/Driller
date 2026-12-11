// Musical time (beats) <-> clock time (seconds).
// Everything musical is stored in beats; only a TempoMap knows about seconds.
// A constant tempo is one map; a chart aligned to a recording will be another (AnchoredTempoMap).

export interface TempoMap {
  /** Clock time (s) of a beat. Beat 0 = first beat of the chart; count-in beats are negative. */
  beatToTime(beat: number): number;
  timeToBeat(time: number): number;
  /** Local beat length (s) around a beat. */
  secondsPerBeatAt(beat: number): number;
}

export class ConstantTempoMap implements TempoMap {
  readonly spb: number;
  constructor(readonly startTime: number, readonly bpm: number) {
    if (!(bpm > 0)) throw new Error('bpm must be positive');
    this.spb = 60 / bpm;
  }
  beatToTime(beat: number): number { return this.startTime + beat * this.spb; }
  timeToBeat(time: number): number { return (time - this.startTime) / this.spb; }
  secondsPerBeatAt(): number { return this.spb; }
}

/**
 * A steady tempo that can be changed while it plays: from a beat on, the new tempo (the beats before keep their times).
 * Beats before the first change (the count-in too) run at the starting tempo.
 *
 * With a `shape` (each beat's length over the mean, from beat 0, round again after its last: a record's tempo curve,
 * core/wjdBeats), the tempo is the mean one and each beat as long as the shape has it; a change scales it all from
 * there. The count-in runs at the first beat's length.
 */
export class ChangeableTempoMap implements TempoMap {
  private segs: { beat: number; time: number; spb: number }[];
  /** The shape's running total at each beat (prefix sums), when it has one. */
  private readonly sum: number[] | null;
  constructor(startTime: number, bpm: number, private readonly shape?: readonly number[]) {
    if (!(bpm > 0)) throw new Error('bpm must be positive');
    if (shape && (!shape.length || shape.some((x) => !(x > 0)))) throw new Error('tempo shape must be positive');
    this.segs = [{ beat: 0, time: startTime, spb: 60 / bpm }];
    this.sum = shape ? shape.reduce<number[]>((a, x) => (a.push(a[a.length - 1] + x), a), [0]) : null;
  }
  /** Beats as the shape stretches them (beats without one). */
  private warp(beat: number): number {
    const P = this.sum, sh = this.shape;
    if (!P || !sh) return beat;
    if (beat < 0) return beat * sh[0];
    const T = sh.length, q = Math.floor(beat / T), r = beat - q * T, k = Math.min(T - 1, Math.floor(r));
    return q * P[T] + P[k] + (r - k) * sh[k];
  }
  private unwarp(w: number): number {
    const P = this.sum, sh = this.shape;
    if (!P || !sh) return w;
    if (w < 0) return w / sh[0];
    const T = sh.length, q = Math.floor(w / P[T]), r = w - q * P[T];
    let lo = 0, hi = T - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (P[mid] <= r) lo = mid; else hi = mid - 1; }
    return q * T + lo + (r - P[lo]) / sh[lo];
  }
  private segAtBeat(beat: number) {
    let s = this.segs[0];
    for (const x of this.segs) if (x.beat <= beat) s = x;
    return s;
  }
  beatToTime(beat: number): number { const s = this.segAtBeat(beat); return s.time + (this.warp(beat) - this.warp(s.beat)) * s.spb; }
  timeToBeat(time: number): number {
    let s = this.segs[0];
    for (const x of this.segs) if (x.time <= time) s = x;
    return this.unwarp(this.warp(s.beat) + (time - s.time) / s.spb);
  }
  secondsPerBeatAt(beat: number): number {
    const sh = this.shape, s = this.segAtBeat(beat);
    if (!sh) return s.spb;
    const b = beat < 0 ? 0 : Math.floor(beat) % sh.length;
    return s.spb * sh[b];
  }
  /** From `beat` on, `bpm` (a later change made before is dropped). */
  setTempo(beat: number, bpm: number): void {
    if (!(bpm > 0)) throw new Error('bpm must be positive');
    const time = this.beatToTime(beat);
    this.segs = this.segs.filter((s) => s.beat < beat);
    if (!this.segs.length) this.segs = [{ beat, time, spb: 60 / bpm }];
    else this.segs.push({ beat, time, spb: 60 / bpm });
  }
}

export interface TempoAnchor { beat: number; time: number }

/**
 * Piecewise-linear map through anchor points (e.g. bar lines tapped against a recording).
 * Outside the anchors it extends the first/last segment's tempo.
 */
export class AnchoredTempoMap implements TempoMap {
  readonly anchors: TempoAnchor[];
  constructor(anchors: TempoAnchor[]) {
    if (anchors.length < 2) throw new Error('Need at least two anchors');
    this.anchors = [...anchors].sort((a, b) => a.beat - b.beat);
    for (let i = 1; i < this.anchors.length; i++) {
      const a = this.anchors[i - 1], b = this.anchors[i];
      if (!(b.beat > a.beat && b.time > a.time)) throw new Error('Anchors must increase in both beat and time');
    }
  }
  private segIndex(key: 'beat' | 'time', v: number): number {
    const A = this.anchors;
    let lo = 0, hi = A.length - 2; // segment i spans anchors i..i+1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (A[mid][key] <= v) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
  beatToTime(beat: number): number {
    const i = this.segIndex('beat', beat);
    const a = this.anchors[i], b = this.anchors[i + 1];
    return a.time + ((beat - a.beat) * (b.time - a.time)) / (b.beat - a.beat);
  }
  timeToBeat(time: number): number {
    const i = this.segIndex('time', time);
    const a = this.anchors[i], b = this.anchors[i + 1];
    return a.beat + ((time - a.time) * (b.beat - a.beat)) / (b.time - a.time);
  }
  secondsPerBeatAt(beat: number): number {
    const i = this.segIndex('beat', beat);
    const a = this.anchors[i], b = this.anchors[i + 1];
    return (b.time - a.time) / (b.beat - a.beat);
  }
}

/**
 * Stop & go: a constant tempo that can stop on a beat and wait. `hold(beat)` arms a stop: once the clock reaches
 * that beat, time keeps passing but the beat stays put. `release()` goes on from there: the held beat sounds
 * `lead` seconds after the release (so the scheduler can still get it out), at the same tempo. Released before the
 * clock reaches it, a hold never happens at all.
 *
 * While a hold is waiting, beats after it are placed as if it were released now: provisional, but never in the past.
 */
export class StopGoTempoMap implements TempoMap {
  readonly spb: number;
  /** Where the clock started again: each run plays at tempo from its anchor until the next anchor's beat. */
  private anchors: TempoAnchor[];
  private holdAt: number | null = null;

  /** `now` is the clock the map's times are on; `lead` is how far ahead of a release the held beat sounds. */
  constructor(startTime: number, readonly bpm: number, private now: () => number, readonly lead = 0.12) {
    if (!(bpm > 0)) throw new Error('bpm must be positive');
    this.spb = 60 / bpm;
    this.anchors = [{ beat: 0, time: startTime }];
  }

  /** The beat a hold is armed at (whether or not the clock has reached it yet). */
  get holdBeat(): number | null { return this.holdAt; }

  /** Stop the clock when it reaches `beat` (no earlier than where it last started again). */
  hold(beat: number): void {
    const last = this.anchors[this.anchors.length - 1];
    if (beat < last.beat) throw new Error('Cannot hold in the past');
    this.holdAt = beat;
  }

  /** Time the armed hold starts (its beat, at tempo from the last anchor), or null. */
  private holdTime(): number | null {
    if (this.holdAt === null) return null;
    const last = this.anchors[this.anchors.length - 1];
    return last.time + (this.holdAt - last.beat) * this.spb;
  }

  /** Is the clock stopped (at the armed beat) at this time? */
  stoppedAt(time: number): boolean {
    const t = this.holdTime();
    return t !== null && time >= t;
  }

  /** Go on: from now (plus the lead) if the clock had reached the hold, else as if it never was armed. */
  release(): void {
    const t = this.holdTime();
    if (t === null) return;
    const go = this.now() + this.lead;
    if (go > t) this.anchors.push({ beat: this.holdAt!, time: go });
    this.holdAt = null;
  }

  private anchorIndex(key: 'beat' | 'time', v: number): number {
    const A = this.anchors;
    let i = A.length - 1;
    while (i > 0 && A[i][key] > v) i--;
    return i;
  }

  beatToTime(beat: number): number {
    const i = this.anchorIndex('beat', beat);
    const a = this.anchors[i];
    const last = i === this.anchors.length - 1;
    if (last && this.holdAt !== null && beat > this.holdAt) {
      // after a hold still waiting: as if released now
      const from = Math.max(this.holdTime()!, this.now() + this.lead);
      return from + (beat - this.holdAt) * this.spb;
    }
    return a.time + (beat - a.beat) * this.spb;
  }

  timeToBeat(time: number): number {
    const i = this.anchorIndex('time', time);
    const a = this.anchors[i];
    const end = i + 1 < this.anchors.length ? this.anchors[i + 1].beat : this.holdAt ?? Infinity;
    return Math.min(a.beat + (time - a.time) / this.spb, end);
  }

  secondsPerBeatAt(): number { return this.spb; }
}

/** A pause: from `from` the clock holds on `beat`; at `to` (null while still paused) `beat` sounds and time runs on. */
interface Gap { beat: number; from: number; to: number | null; prevShift: number; shift: number }

/**
 * Pause and resume over any map. `pause(time)` lets the clock run out the beat it is in and hold on the next whole
 * beat; `resume(delay)` has that beat sound `lead + delay` seconds from now (room for a count-in). Every beat from
 * the held one on moves later by the time paused; earlier beats keep their times.
 *
 * The inner map runs on its own clock, with the pauses taken out: `toInner()`. While paused, beats from the held one
 * on are placed as if resumed now: provisional, but never in the past.
 */
export class PausableTempoMap implements TempoMap {
  private gaps: Gap[] = [];

  /** `from`: the first beat played (a pause in the count-in holds there). */
  constructor(readonly inner: TempoMap, private now: () => number, readonly lead = 0.12, readonly from = 0) {}

  private get last(): Gap | undefined { return this.gaps[this.gaps.length - 1]; }
  get paused(): boolean { return this.last?.to === null; }
  /** The beat the clock holds on while paused (null when running). */
  get heldBeat(): number | null { return this.paused ? this.last!.beat : null; }

  /** Hold at the next whole beat from `time` (the first beat, `from`, if still counting in). Returns the held beat. */
  pause(time: number): number {
    const last = this.last;
    if (last && (last.to === null || time < last.to)) { last.to = null; return last.beat; } // paused again before it went on
    const prevShift = last?.shift ?? 0;
    const beat = Math.max(this.from, Math.ceil(this.timeToBeat(time) - 1e-9));
    this.gaps.push({ beat, from: this.inner.beatToTime(beat) + prevShift, to: null, prevShift, shift: prevShift });
    return beat;
  }

  /** Go on: the held beat sounds `lead + delay` seconds from now (no earlier than it would have). Returns that time. */
  resume(delay = 0): number {
    const g = this.last;
    if (!g || g.to !== null) throw new Error('Not paused');
    g.to = Math.max(g.from, this.now() + this.lead + delay);
    g.shift = g.to - this.inner.beatToTime(g.beat);
    return g.to;
  }

  /** Seconds until the held beat sounds, between a resume and that beat (null otherwise). */
  untilResumed(time: number): number | null {
    const g = this.last;
    return g && g.to !== null && time >= g.from && time < g.to ? g.to - time : null;
  }

  /** The inner map's time for a time on this map's clock: stands still through a pause. */
  toInner(time: number): number {
    for (let i = this.gaps.length - 1; i >= 0; i--) {
      const g = this.gaps[i];
      if (time < g.from) continue;
      return time < (g.to ?? Infinity) ? g.from - g.prevShift : time - g.shift;
    }
    return time;
  }

  beatToTime(beat: number): number {
    for (let i = this.gaps.length - 1; i >= 0; i--) {
      const g = this.gaps[i];
      if (beat < g.beat) continue;
      if (g.to !== null) return this.inner.beatToTime(beat) + g.shift;
      const go = Math.max(g.from, this.now() + this.lead); // still paused: as if resumed now
      return go + this.inner.beatToTime(beat) - this.inner.beatToTime(g.beat);
    }
    return this.inner.beatToTime(beat);
  }

  timeToBeat(time: number): number {
    for (let i = this.gaps.length - 1; i >= 0; i--) {
      const g = this.gaps[i];
      if (time < g.from) continue;
      return time < (g.to ?? Infinity) ? g.beat : this.inner.timeToBeat(time - g.shift);
    }
    return this.inner.timeToBeat(time);
  }

  secondsPerBeatAt(beat: number): number { return this.inner.secondsPerBeatAt(beat); }
}
