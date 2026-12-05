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
