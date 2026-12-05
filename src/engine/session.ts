// A practice session: count-in, backing track, and live grading on one clock.
import { backingEvents, type Feel } from '../core/backing';
import type { Chart } from '../core/chart';
import { createGrader, type GradeEvent, type Grader } from '../core/grader';
import { ConstantTempoMap, StopGoTempoMap, type TempoMap } from '../core/tempoMap';
import { createVoicingGrader, type Change, type VoicingEvent, type VoicingGrader } from '../core/voicingGrader';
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
  feel?: Feel;
  /** Register for voicing drills. */
  voicingRange: Range;
  /** Comping only: stop at each new chord until it's voiced (overrides `tempoMap`). */
  stopGo?: boolean;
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
  /** Stop & go: the map that waits, and the change it waits at. */
  private stopGo: StopGoTempoMap | null = null;
  private waitFor: Change | null = null;

  constructor(private audio: AudioEngine, readonly cfg: SessionConfig) {
    const ctx = audio.ensure();
    this.countInBeats = cfg.chart.bars[0].beats;
    const spb = 60 / cfg.bpm;
    const startTime = ctx.currentTime + 0.2 + this.countInBeats * spb;
    const voicing = isVoicingDrill(cfg.exerciseId);
    // the map runs on the scheduling clock: what's scheduled at t is heard when heardNow() reaches t
    if (voicing && cfg.stopGo) this.stopGo = new StopGoTempoMap(startTime, cfg.bpm, () => audio.ctx.currentTime);
    this.tempoMap = this.stopGo ?? (cfg.tempoMap ? cfg.tempoMap(startTime) : new ConstantTempoMap(startTime, cfg.bpm));
    this.endBeat = cfg.chart.totalBeats * cfg.choruses;
    this.grading = voicing
      ? {
        mode: 'voicing',
        grader: createVoicingGrader({
          chart: cfg.chart, drillId: cfg.exerciseId, tempoMap: this.tempoMap, range: cfg.voicingRange, choruses: cfg.choruses,
          stopGo: !!this.stopGo,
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
    if (this.stopGo && this.grading.mode === 'voicing') this.waitAt(this.grading.grader.nextStop(null));
  }

  private waitAt(ch: Change | null): void {
    this.waitFor = ch;
    if (ch) this.stopGo!.hold(ch.startBeat);
  }

  /** Stop & go: a valid voicing of the chord the clock waits at lets it go on, to wait at the next new chord. */
  private watch(events: VoicingEvent[]): VoicingEvent[] {
    if (!this.stopGo || this.grading.mode !== 'voicing') return events;
    const g = this.grading.grader;
    for (const ev of events) {
      if (ev.kind === 'voicing' && ev.change.c === this.waitFor?.c && g.releases(ev)) {
        this.stopGo.release();
        this.waitAt(g.nextStop(ev.change.c));
      }
    }
    return events;
  }

  /** Stop & go: the change the clock is stopped at, waiting for a voicing (null while it's running). */
  waiting(): Change | null {
    return this.stopGo && this.waitFor && this.stopGo.stoppedAt(this.audio.heardNow()) ? this.waitFor : null;
  }

  start(): void {
    const { chart, walking, feel } = this.cfg;
    const comp = this.grading.mode !== 'voicing'; // you are the comping
    this.transport.start({
      tempoMap: this.tempoMap,
      fromBeat: -this.countInBeats,
      toBeat: this.endBeat,
      now: () => this.audio.ctx.currentTime,
      onWindow: (from, to) => {
        const events = backingEvents(chart, from, to, { walking, feel, comp, countInBeats: this.countInBeats, endBeat: this.endBeat });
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
    if (this.grading.mode === 'voicing') return this.watch(this.grading.grader.noteOn(midi, t));
    const r = this.grading.grader.noteOn(midi, t);
    return r ? [r] : [];
  }

  noteOff(midi: number): void {
    if (this.grading.mode === 'voicing') this.grading.grader.noteOff(midi);
  }

  /** Call every frame: closes expired targets and reports misses (and, for voicings, finished chords). */
  tick(): SessionEvent[] {
    const t = this.gradeTime(this.audio.heardNow());
    return this.grading.mode === 'voicing' ? this.watch(this.grading.grader.tick(t)) : this.grading.grader.tick(t);
  }

  /** Beat position the player is hearing right now (negative during the count-in). */
  heardBeat(): number { return this.tempoMap.timeToBeat(this.audio.heardNow()); }

  /** Grading-clock time to ask for hints at: now, or the first beat during the count-in. */
  hintTime(): number { return Math.max(this.gradeTime(this.audio.heardNow()), this.tempoMap.beatToTime(0)); }

  get finished(): boolean { return this.grading.grader.done() && this.heardBeat() >= this.endBeat; }
}
