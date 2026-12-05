// A practice session: count-in, backing track, and live grading on one clock.
import { backingEvents } from '../core/backing';
import type { Chart } from '../core/chart';
import { createGrader, type GradeEvent, type Grader } from '../core/grader';
import { ConstantTempoMap, type TempoMap } from '../core/tempoMap';
import { createVoicingGrader, type VoicingEvent, type VoicingGrader } from '../core/voicingGrader';
import { isVoicingDrill, type Range } from '../core/voicings';
import type { AudioEngine, SessionOutput } from './audio';
import { playBackingEvents } from './backingPlayer';
import { Transport } from './transport';

export interface SessionConfig {
  chart: Chart;
  exerciseId: string;
  bpm: number;
  choruses: number; // Infinity = loop
  toleranceMs: number;
  /** Measured input latency: subtracted from every note time. */
  latencyOffsetMs: number;
  walking: boolean;
  /** Register for voicing drills. */
  voicingRange: Range;
  /** Supply a tempo map instead of a constant tempo (e.g. aligned to a recording). Receives the time of beat 0. */
  tempoMap?: (startTime: number) => TempoMap;
}

/** Line drills grade single notes on target beats; voicing drills grade one voicing per chord change. */
export type Grading =
  | { mode: 'line'; grader: Grader }
  | { mode: 'voicing'; grader: VoicingGrader };

export type SessionEvent = GradeEvent | VoicingEvent;

export class PracticeSession {
  readonly tempoMap: TempoMap;
  readonly grading: Grading;
  readonly countInBeats: number;
  readonly endBeat: number;
  private transport = new Transport();
  private out: SessionOutput;
  private stopped = false;

  constructor(private audio: AudioEngine, readonly cfg: SessionConfig) {
    const ctx = audio.ensure();
    this.countInBeats = cfg.chart.bars[0].beats;
    const spb = 60 / cfg.bpm;
    const startTime = ctx.currentTime + 0.2 + this.countInBeats * spb;
    this.tempoMap = cfg.tempoMap ? cfg.tempoMap(startTime) : new ConstantTempoMap(startTime, cfg.bpm);
    this.endBeat = cfg.chart.totalBeats * cfg.choruses;
    this.grading = isVoicingDrill(cfg.exerciseId)
      ? {
        mode: 'voicing',
        grader: createVoicingGrader({
          chart: cfg.chart, drillId: cfg.exerciseId, tempoMap: this.tempoMap, range: cfg.voicingRange, choruses: cfg.choruses,
        }),
      }
      : {
        mode: 'line',
        grader: createGrader({
          chart: cfg.chart, exerciseId: cfg.exerciseId, tempoMap: this.tempoMap,
          tolerance: cfg.toleranceMs / 1000, choruses: cfg.choruses,
        }),
      };
    this.out = audio.createSessionOutput();
  }

  start(): void {
    const { chart, walking } = this.cfg;
    const comp = this.grading.mode !== 'voicing'; // you are the comping
    this.transport.start({
      tempoMap: this.tempoMap,
      fromBeat: -this.countInBeats,
      toBeat: this.endBeat,
      now: () => this.audio.ctx.currentTime,
      onWindow: (from, to) => {
        const events = backingEvents(chart, from, to, { walking, comp, countInBeats: this.countInBeats, endBeat: this.endBeat });
        playBackingEvents(this.audio, this.out, this.tempoMap, events);
      },
    });
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.transport.stop();
    this.out.kill();
  }

  /** Grading clock: what the player is hearing now, corrected for input latency. */
  private gradeTime(heard: number): number { return heard - this.cfg.latencyOffsetMs / 1000; }

  noteOn(midi: number, perfTs: number): SessionEvent[] {
    if (this.stopped) return [];
    const t = this.gradeTime(this.audio.perfToHeard(perfTs));
    if (this.grading.mode === 'voicing') return this.grading.grader.noteOn(midi, t);
    const r = this.grading.grader.noteOn(midi, t);
    return r ? [r] : [];
  }

  noteOff(midi: number): void {
    if (this.grading.mode === 'voicing') this.grading.grader.noteOff(midi);
  }

  /** Call every frame: closes expired targets and reports misses (and, for voicings, finished chords). */
  tick(): SessionEvent[] { return this.grading.grader.tick(this.gradeTime(this.audio.heardNow())); }

  /** Beat position the player is hearing right now (negative during the count-in). */
  heardBeat(): number { return this.tempoMap.timeToBeat(this.audio.heardNow()); }

  /** Grading-clock time to ask for hints at: now, or the first beat during the count-in. */
  hintTime(): number { return Math.max(this.gradeTime(this.audio.heardNow()), this.tempoMap.beatToTime(0)); }

  get finished(): boolean { return this.grading.grader.done() && this.heardBeat() >= this.endBeat; }
}
