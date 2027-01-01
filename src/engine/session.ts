// A practice session: count-in, backing track, and live grading on one clock.
import { normalizeVel, velSpan } from '../core/dynamics';
import { createAutoComper } from '../core/autoComp';
import { createAutoLines, createAutoRun, createAutoSolo, createAutoWalk } from '../core/autoLine';
import { backingEvents, SWING, type Feel } from '../core/backing';
import type { DrumStyle } from '../core/drums';
import { BAND_COMP_DRILL, BAND_COMP_RANGE, BAND_WALK, bandRhythm } from '../core/band';
import type { Rhythm } from '../core/compRhythms';
import type { Chart, Segment } from '../core/chart';
import type { Chord } from '../core/chords';
import { createGrader, type GradeEvent, type Grader } from '../core/grader';
import { createRunGrader, type RunEvent, type RunGrader } from '../core/runGrader';
import { createEtudeGrader, swungAt, type EtudeEvent, type EtudeGrader } from '../core/etudeGrader';
import type { EtudeHit } from '../core/etudes';
import type { Dir, Turn } from '../core/runs';
import type { Mix } from '../core/licks';
import type { ScaleChoice } from '../core/scales';
import { createSolo, soloFromChoruses, type Solo, type SoloNote } from '../core/solo';
import type { SoloStyle } from '../core/soloStyles';
import { createSoloGrader, swingFor, type SoloEvent, type SoloGrader } from '../core/soloGrader';
import { ChangeableTempoMap, ConstantTempoMap, PausableTempoMap, StopGoTempoMap, type TempoMap } from '../core/tempoMap';
import { mod } from '../core/notes';
import { createVoicingGrader, type Change, type Suggest, type VoicingEvent, type VoicingGrader } from '../core/voicingGrader';
import { getVoicingDrill, isVoicingDrill, type Range } from '../core/voicings';
import { isWalkDrill } from '../core/walking';
import type { AudioEngine, LeadVoice, SessionOutput } from './audio';
import { playBackingEvents } from './backingPlayer';
import type { PianoOut } from './midiOut';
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
  /** Comping: stop at each new chord until it's voiced; Walking: at each note until it's played right (overrides `tempoMap`). */
  stopGo?: boolean;
  /**
   * The app plays the drill itself (the player listens): Comping's suggested voicings, Lines' line, or Hands
   * together's run and voicings. Graded like the player's own notes, so the hints and messages carry on; the player's
   * keys are not graded. Stop & go is off.
   */
  autoPlay?: boolean;
  /** Auto-play switched on or off while playing: asked as it goes (default: `autoPlay`). Not with Stop & go. */
  autoLive?: () => boolean;
  /** Walking bass switched on or off while playing: asked as it goes (default: `walking`). */
  walkingLive?: () => boolean;
  /** The drummer's style and swing (the swung eighth's place in the beat), read per scheduled window: live while playing. */
  drumsLive?: () => { style?: DrumStyle; swing?: number };
  /** Lines' split: an auto-played line keeps above it. */
  lineFloor?: number;
  /** Which suggestion auto-play plays (as the hints show it). Default 'plan'. */
  suggest?: Suggest;
  /** Auto-play's comping rhythm, asked as it goes (it may change while playing). Default: one held chord per change. */
  autoRhythm?: () => Rhythm;
  /** The band's piano's rhythm, asked as it goes. Default: Mixed (bossa in a Brazilian feel). */
  bandRhythm?: () => Rhythm;
  /** The chord the band's piano voices for a segment, asked as it goes (Think's dial). Default: the chart's. */
  bandChord?: (seg: Segment) => Chord;
  /** The band's piano comps (rootless voicings, `bandRhythm`) in place of the backing's plain comping (Lines). */
  bandPiano?: boolean;
  /** Auto-play: semitones to sound it up (12 = an octave), asked as it goes; the graders still hear it as written. */
  autoShift?: () => number;
  /** Auto-play: each hand's strength, a multiple of its strikes' own dynamics, asked as it goes. Default 1. */
  autoGain?: (hand: Hand) => number;
  /** Auto-play: a hand's velocities normalized into this range (0-1), keeping their shape; null as played. Asked as it goes. */
  autoRange?: (hand: Hand) => readonly [number, number] | null;
  /** Auto-play: a key goes down or up, as it is heard, in the left hand (voicings) or the right (a line). */
  onAutoNote?: (midi: number, on: boolean, hand: Hand) => void;
  /** Auto-play: play the voicings here (MIDI out) instead of on the built-in piano. */
  pianoOut?: PianoOut;
  /** The melody's sound (Auto-play's line, a solo), read as it's played: the piano, or a horn. */
  leadVoice?: () => LeadVoice;
  /**
   * Hands together: the right hand runs through the chord scales (`exerciseId` is the run), the left hand voices the
   * chords (`lhDrill`, graded in `voicingRange`). Notes below `split` are the left hand's.
   */
  together?: RunConfig & { lhDrill: string };
  /**
   * Hands together · Targets and · Solo: the left hand voices the chords (`drill`, graded in `voicingRange`)
   * under the right hand's line or solo. Notes below `split` are the left hand's.
   */
  lh?: { drill: string; split: number };
  /** Lines · Runs: the right hand's run alone (`exerciseId` is the run). Notes below `split` are the left hand's, not graded. */
  run?: RunConfig;
  /**
   * Lines' invented solo (`exerciseId` a solo drill): made from this mix of devices and seed, in `lo`–`hi`, over each
   * chord's scale, phrased in `style`'s way; the same chorus every time unless `fresh`. Graded note for note, its
   * eighths swung as players swing at this tempo (straighter when fast).
   */
  solo?: { mix: Mix; seed: number; fresh: boolean; lo: number; hi: number; scales: ScaleChoice[]; style?: SoloStyle; made?: SoloNote[][] };
  /** Each beat's length over the mean (a record's tempo curve, core/wjdBeats), round again each chorus: the tempo follows it. */
  tempoShape?: readonly number[];
  /** Supply a tempo map instead of a constant tempo (e.g. aligned to a recording). Receives the time of beat 0. */
  tempoMap?: (startTime: number) => TempoMap;
  /** Chart-local beat to start at (a chord clicked on the chart), after a bar's count-in. Default 0. */
  startBeat?: number;
  /** Play: the full band (bass, piano, drums) plays the changes and nothing is graded; `exerciseId` is ignored. */
  free?: boolean;
  /** Comping · Exercises: a two-handed exercise's hits, once through the chart, graded in place of `exerciseId`. */
  etude?: readonly EtudeHit[];
}

/** A right-hand run: from `split` up to `top`, through each chord's scale, turning (`turn`), setting off `start`, a note each `step` beats. */
export interface RunConfig { split: number; top: number; scales: ScaleChoice[]; turn: Turn; start: Dir; step: 0.5 | 1 }

/** Line drills grade single notes on target beats; voicing drills grade one voicing per chord change. */
export type Grading =
  | { mode: 'line'; grader: Grader; lh?: VoicingGrader }
  | { mode: 'voicing'; grader: VoicingGrader }
  | { mode: 'together'; run: RunGrader; voicing: VoicingGrader }
  | { mode: 'run'; grader: RunGrader }
  | { mode: 'solo'; grader: SoloGrader; solo: Solo; swing: number; lh?: VoicingGrader }
  | { mode: 'etude'; grader: EtudeGrader; hits: readonly EtudeHit[]; swing: number }
  | { mode: 'free' };

/** The left hand's voicing grader, wherever there is one: Comping's, or Hands together's under a run, line or solo. */
export function voicingGraderOf(g: Grading): VoicingGrader | null {
  return g.mode === 'voicing' ? g.grader : g.mode === 'together' ? g.voicing : g.mode === 'line' || g.mode === 'solo' ? g.lh ?? null : null;
}

export type SessionEvent = GradeEvent | VoicingEvent | RunEvent | SoloEvent | EtudeEvent;

export type Hand = 'lh' | 'rh';

/** Something auto-play strikes: one note of a line, or a voicing. `key` tells strikes apart. */
interface Strike { key: string; beat: number; dur: number; vel: number; notes: number[] }

/** One hand of auto-play: what it plays, and the grader it is fed to as it is heard. */
interface AutoLane {
  hand: Hand;
  /** The span its velocities really use (`velSpan`), for normalizing. */
  span?: [number, number];
  between(from: number, to: number): Strike[];
  at(beat: number): Strike | null;
  feed(midi: number, time: number): SessionEvent[];
  off(midi: number): void;
  /** Scheduled, not yet fed to the grader (or let go). */
  queue: (Strike & { down: boolean; shift: number })[];
  /** Sounded on the band's bass (Walking), not the piano. */
  bass?: boolean;
  /** An exercise: both hands on the piano, as written (never the melody's sound, a horn being one note at a time, nor Up an octave). */
  written?: boolean;
  /** The band's own part (Play): on the built-in sounds as written, never lit, graded or sent out. */
  band?: boolean;
}

/** Stop & go: what the clock is stopped for: a chord to voice (Comping), or a note to play (Walking). */
export interface Waiting {
  /** Which stop: a change (Comping) or a beat (Walking). */
  key: number;
  chord: Chord;
  /** Walking: what the beat asks for (e.g. "the 3rd"). */
  want?: string;
}

/** An exercise's Auto-play: beats each hit is held over the next one. */
const LEGATO = 0.08;

export class PracticeSession {
  /** The clock: the chosen map (constant, aligned, Stop & go) with any pauses in it. */
  readonly tempoMap: PausableTempoMap;
  readonly grading: Grading;
  readonly countInBeats: number;
  readonly endBeat: number;
  /** The beat the band comes in on, after the count-in (0, or a chord clicked on the chart). */
  readonly startBeat: number;
  private transport = new Transport();
  private out: SessionOutput;
  private stopped = false;
  /** Stop & go: the map that waits, and the change it waits at. */
  private stopGo: StopGoTempoMap | null = null;
  private waitFor: Change | null = null;
  /** Stop & go on Walking: the beat the clock waits at for the line's next note. */
  private lineWait: number | null = null;
  /** After a resume: the beat the band comes back in on, until it has been scheduled. */
  private resumeFrom: number | null = null;
  private recountSpb = 0.5;
  /** Auto-play: each hand the app plays. */
  private lanes: AutoLane[] = [];

  constructor(private audio: AudioEngine, readonly cfg: SessionConfig) {
    const ctx = audio.ensure();
    this.startBeat = Math.max(0, Math.min(cfg.startBeat ?? 0, cfg.chart.totalBeats - 1));
    this.countInBeats = cfg.chart.barAt(this.startBeat).bar.beats;
    const spb = 60 / cfg.bpm;
    const startTime = ctx.currentTime + 0.2 + this.countInBeats * spb;
    const voicing = !cfg.free && !cfg.etude && isVoicingDrill(cfg.exerciseId);
    const stops = !cfg.free && (voicing || isWalkDrill(cfg.exerciseId)) && cfg.stopGo && !cfg.autoPlay;
    // the map runs on the scheduling clock: what's scheduled at t is heard when heardNow() reaches t
    // Stop & go's own clock stands still while paused
    const makeMap = (t0: number): TempoMap =>
      stops ? (this.stopGo = new StopGoTempoMap(t0, cfg.bpm, () => this.tempoMap.toInner(audio.ctx.currentTime)))
      : cfg.tempoMap ? cfg.tempoMap(t0) : new ChangeableTempoMap(t0, cfg.bpm, cfg.tempoShape); // the tempo can change while it plays
    let inner = makeMap(startTime);
    // starting mid-chart: shift the map so the start beat (not beat 0) sounds after the count-in
    if (this.startBeat > 0) inner = makeMap(startTime + startTime - inner.beatToTime(this.startBeat));
    this.tempoMap = new PausableTempoMap(inner, () => audio.ctx.currentTime, undefined, this.startBeat);
    this.endBeat = cfg.chart.totalBeats * cfg.choruses;
    const tg = cfg.together;
    const rc = tg ?? cfg.run;
    const swing = cfg.feel === 'brazilian' ? 0.5 : SWING;
    const so = cfg.solo;
    const soloSwing = cfg.feel === 'brazilian' ? 0.5 : swingFor(cfg.bpm);
    const solo = so && (so.made ? soloFromChoruses(so.made, cfg.chart.totalBeats) : createSolo({ chart: cfg.chart, scales: so.scales, mix: so.mix, seed: so.seed, fresh: so.fresh, lo: so.lo, hi: so.hi, style: so.style }));
    const runGrader = (r: RunConfig) => createRunGrader({
      chart: cfg.chart, drillId: cfg.exerciseId, tempoMap: this.tempoMap, scales: r.scales, lo: r.split, hi: r.top,
      turn: r.turn, start: r.start, step: r.step, swing,
      tolerance: cfg.toleranceMs / 1000, choruses: cfg.choruses, startBeat: this.startBeat,
    });
    // Hands together · Targets / · Solo: the left hand's voicings under the line
    const lh = cfg.lh && !tg
      ? createVoicingGrader({ chart: cfg.chart, drillId: cfg.lh.drill, tempoMap: this.tempoMap, range: cfg.voicingRange, choruses: cfg.choruses, startBeat: this.startBeat })
      : undefined;
    this.grading = cfg.free
      ? { mode: 'free' }
      : cfg.etude
      ? {
        mode: 'etude', hits: cfg.etude, swing,
        grader: createEtudeGrader({ chart: cfg.chart, hits: cfg.etude, tempoMap: this.tempoMap, swing, tolerance: cfg.toleranceMs / 1000, choruses: cfg.choruses, startBeat: this.startBeat }),
      }
      : solo
      ? {
        mode: 'solo', solo, swing: soloSwing, lh,
        grader: createSoloGrader({
          chart: cfg.chart, solo, tempoMap: this.tempoMap, swing: soloSwing, tolerance: cfg.toleranceMs / 1000, choruses: cfg.choruses, startBeat: this.startBeat,
        }),
      }
      : tg
      ? {
        mode: 'together',
        run: runGrader(tg),
        voicing: createVoicingGrader({ chart: cfg.chart, drillId: tg.lhDrill, tempoMap: this.tempoMap, range: cfg.voicingRange, choruses: cfg.choruses, startBeat: this.startBeat }),
      }
      : rc
      ? { mode: 'run', grader: runGrader(rc) }
      : voicing
      ? {
        mode: 'voicing',
        grader: createVoicingGrader({
          chart: cfg.chart, drillId: cfg.exerciseId, tempoMap: this.tempoMap, range: cfg.voicingRange, choruses: cfg.choruses,
          stopGo: !!this.stopGo, startBeat: this.startBeat,
        }),
      }
      : {
        mode: 'line', lh,
        grader: createGrader({
          chart: cfg.chart, exerciseId: cfg.exerciseId, tempoMap: this.tempoMap,
          tolerance: cfg.toleranceMs / 1000, choruses: cfg.choruses, startBeat: this.startBeat, stopGo: !!this.stopGo,
        }),
      };
    this.out = audio.createSessionOutput();
    // Auto-play's hands: made the first time it's on (at the start, or switched on while playing; not with Stop & go)
    // the band: Play's own piano; and in every mode the band's bass walks Walking's vocabulary (not in Walking: you're the bass)
    if (cfg.free) this.lanes = this.bandLanes();
    else if (!isWalkDrill(cfg.exerciseId)) this.lanes = [...(cfg.bandPiano ? this.bandPianoLane() : []), ...this.bandWalkLane()];
    this.makeAuto();
    if (this.stopGo && this.grading.mode === 'voicing') this.waitAt(this.grading.grader.nextStop(null));
    if (this.stopGo && this.grading.mode === 'line') this.lineWait = this.holdLine(this.grading.grader);
  }

  private autoMade = false;
  /** Auto-play's hands, once it's on: they keep their place in the queue from then on, on or off. */
  private makeAuto(): void {
    if (!this.autoNow) return;
    this.autoUsed = true;
    if (this.autoMade) return;
    this.autoMade = true;
    this.lanes.push(...this.autoLanes());
  }

  /** Auto-play on now (it can be switched while playing). */
  get autoNow(): boolean { return !this.cfg.free && !this.stopGo && (this.cfg.autoLive?.() ?? !!this.cfg.autoPlay); }
  /** Auto-play was on at some point: the run isn't the player's own to sum up. */
  autoUsed = false;
  /** Stop & go is on: the clock waits for the player (Auto-play can't be switched then). */
  get stopsOn(): boolean { return this.stopGo !== null; }
  private walkingNow(): boolean { return this.cfg.walkingLive?.() ?? this.cfg.walking; }

  /** A new tempo while playing: from the first beat not yet scheduled (or the beat a pause holds on). */
  setTempo(bpm: number): void {
    const inner = this.tempoMap.inner;
    if (this.stopped || !(inner instanceof ChangeableTempoMap)) return;
    const from = this.paused ? this.tempoMap.heldBeat! : Math.max(this.transport.scheduledBeat, Math.ceil(this.heardBeat()));
    inner.setTempo(from, bpm);
  }

  /** Auto-play's hands: voicings in the left, a line in the right, each fed to the grader that grades it. */
  private autoLanes(): AutoLane[] {
    const cfg = this.cfg;
    const g = this.grading;
    const lanes: AutoLane[] = [];
    const comper = (drillId: string, feed: (m: number, t: number) => SessionEvent[], off: (m: number) => void) => {
      const auto = createAutoComper({
        chart: cfg.chart, drill: getVoicingDrill(drillId), range: cfg.voicingRange, choruses: cfg.choruses, suggest: cfg.suggest ?? 'plan',
        rhythm: cfg.autoRhythm, feel: cfg.feel,
      });
      const strike = (v: { c: number; hit: number; beat: number; dur: number; vel: number; notes: number[] }): Strike => ({ ...v, key: `${v.c}:${v.hit}` });
      lanes.push({
        hand: 'lh', feed, off, queue: [],
        between: (a, b) => auto.between(a, b).map(strike),
        at: (b) => { const v = auto.at(b); return v && strike(v); },
      });
    };
    const line = (auto: ReturnType<typeof createAutoLines>, feed: (m: number, t: number) => SessionEvent[], bass = false) => {
      const strike = (n: { i: number; beat: number; dur: number; vel: number; midi: number }): Strike => ({ key: String(n.i), beat: n.beat, dur: n.dur, vel: n.vel, notes: [n.midi] });
      lanes.push({
        hand: 'rh', feed, off: () => {}, queue: [], bass, span: bass ? undefined : velSpan(auto.between(-1e9, Number.isFinite(cfg.choruses) ? 1e9 : cfg.chart.totalBeats * 4).map((n) => n.vel)), // ∞: the first four choruses
        between: (a, b) => auto.between(a, b).map(strike),
        at: (b) => { const n = auto.at(b); return n && strike(n); },
      });
    };
    if (g.mode === 'etude') {
      const per = g.hits.length, T = cfg.chart.totalBeats;
      const feed = (m: number, t: number) => { const r = g.grader.noteOn(m, t); return r ? [r] : []; };
      for (const hand of ['lh', 'rh'] as const) {
        const strike = (s: number): Strike => {
          const on = (k: number) => swungAt(Math.floor(k / per) * T + g.hits[mod(k, per)].beat, g.swing);
          const notes = g.hits[mod(s, per)][hand], next = g.hits[mod(s + 1, per)], beat = on(s), len = on(s + 1) - beat;
          // legato: held into the next hit, just over it; a key struck again there (either hand) is let go first, to speak
          const again = notes.some((m) => next.lh.includes(m) || next.rh.includes(m)), last = on(s + 1) >= this.endBeat;
          return { key: String(s), beat, dur: again ? len - 0.06 : last ? len : len + LEGATO, vel: 0.7, notes };
        };
        const between = (a: number, b: number) => {
          const out: Strike[] = [];
          for (let s = Math.max(0, Math.floor(a / T) * per); s < (Math.floor(b / T) + 1) * per; s++) {
            const v = strike(s);
            if (v.beat >= a && v.beat < b && v.beat < this.endBeat) out.push(v);
          }
          return out;
        };
        lanes.push({ hand, written: true, feed, off: () => {}, queue: [], between, at: (b) => between(b - 5, b + 1e-6).filter((v) => v.beat + v.dur > b).pop() ?? null });
      }
    }
    if (g.mode === 'voicing') comper(cfg.exerciseId, (m, t) => g.grader.noteOn(m, t), (m) => g.grader.noteOff(m));
    if (g.mode === 'line') {
      const walk = isWalkDrill(cfg.exerciseId);
      line(walk ? createAutoWalk({ chart: cfg.chart, drillId: cfg.exerciseId, choruses: cfg.choruses })
        : createAutoLines({ chart: cfg.chart, exerciseId: cfg.exerciseId, choruses: cfg.choruses, floor: cfg.lineFloor }), (m, t) => {
        const r = g.grader.noteOn(m, t);
        return r ? [r] : [];
      }, walk);
    }
    if (g.mode === 'solo') {
      line(createAutoSolo(g.solo, cfg.chart, cfg.choruses, g.swing), (m, t) => {
        const r = g.grader.noteOn(m, t);
        return r ? [r] : [];
      });
    }
    if ((g.mode === 'line' || g.mode === 'solo') && g.lh) {
      const lh = g.lh;
      comper(cfg.lh!.drill, (m, t) => lh.noteOn(m, t), (m) => lh.noteOff(m));
    }
    if (g.mode === 'together' || g.mode === 'run') {
      const rc = (cfg.together ?? cfg.run)!;
      const run = g.mode === 'together' ? g.run : g.grader;
      line(createAutoRun({
        chart: cfg.chart, drillId: cfg.exerciseId, scales: rc.scales, lo: rc.split, hi: rc.top, turn: rc.turn, start: rc.start,
        step: rc.step, swing: cfg.feel === 'brazilian' ? 0.5 : SWING, choruses: cfg.choruses,
      }), (m, t) => {
        const r = run.noteOn(m, t);
        return r ? [r] : [];
      });
      if (g.mode === 'together') comper(cfg.together!.lhDrill, (m, t) => g.voicing.noteOn(m, t), (m) => g.voicing.noteOff(m));
    }
    return lanes;
  }

  /**
   * Play's band: the piano comps in plain rootless voicings in a varied rhythm; with Walking bass on (swing), the bass
   * walks Walking's Mixed patterns, every device in the vocabulary (`bandWalkLane`). Nothing is graded.
   */
  private bandLanes(): AutoLane[] {
    return [...this.bandPianoLane(), ...this.bandWalkLane()];
  }

  /** The band's piano: plain rootless voicings in the band's rhythm (asked as it goes: it may change while playing). */
  private bandPianoLane(): AutoLane[] {
    const cfg = this.cfg;
    const comp = createAutoComper({
      chart: cfg.chart, drill: getVoicingDrill(BAND_COMP_DRILL), range: BAND_COMP_RANGE, choruses: cfg.choruses, suggest: 'plan',
      rhythm: () => cfg.bandRhythm?.() ?? bandRhythm(cfg.feel), feel: cfg.feel, vary: true, chord: cfg.bandChord,
    });
    return [{
      hand: 'lh', band: true, feed: () => [], off: () => {}, queue: [],
      between: (a, b) => comp.between(a, b).map((v) => ({ ...v, key: `${v.c}:${v.hit}` })),
      at: (b) => { const v = comp.at(b); return v && { ...v, key: `${v.c}:${v.hit}` }; },
    }];
  }

  /**
   * The band's bass, with Walking bass on (swing), in any mode the band plays the bass in: it walks Walking's Mixed
   * patterns, every device in the vocabulary, instead of the backing's plain walk. Nothing is graded. Made either way:
   * Walking bass can be switched while playing.
   */
  private bandWalkLane(): AutoLane[] {
    const cfg = this.cfg;
    if (cfg.feel === 'brazilian') return [];
    const walk = createAutoWalk({ chart: cfg.chart, drillId: BAND_WALK, choruses: cfg.choruses });
    const strike = (n: { i: number; beat: number; dur: number; vel: number; midi: number }): Strike => ({ key: String(n.i), beat: n.beat, dur: n.dur, vel: n.vel, notes: [n.midi] });
    return [{
      hand: 'rh', band: true, bass: true, feed: () => [], off: () => {}, queue: [],
      between: (a, b) => walk.between(a, b).map(strike),
      at: (b) => { const n = walk.at(b); return n && strike(n); },
    }];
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

  /**
   * Stop & go on Walking: hold the clock at the line's next note, once its timing window has passed (a note in time
   * never stops the band); returns its beat.
   */
  private holdLine(g: Grader): number | null {
    const b = g.waitBeat();
    if (b !== null) this.stopGo!.hold(b + Math.min(this.cfg.toleranceMs / 1000 / this.stopGo!.spb, 0.45 * g.step));
    return b;
  }

  /** Stop & go on Walking: a note played right lets the clock go on, to wait at the next. */
  private watchLine(g: Grader): void {
    if (!this.stopGo || g.waitBeat() === this.lineWait) return;
    this.stopGo.release();
    this.lineWait = this.holdLine(g);
  }

  /** Stop & go on Walking: the beat of the line's next note to play right (where the clock waits, or will), else null. */
  lineWaitBeat(): number | null { return this.stopGo ? this.lineWait : null; }

  /** Stop & go: what the clock is stopped at, waiting for a voicing or a note (null while it's running). */
  waiting(): Waiting | null {
    if (this.paused || !this.stopGo) return null;
    if (!this.stopGo.stoppedAt(this.tempoMap.toInner(this.audio.heardNow()))) return null;
    if (this.waitFor) return { key: this.waitFor.c, chord: this.waitFor.chord };
    if (this.lineWait === null || this.grading.mode !== 'line') return null;
    const h = this.grading.grader.hintFor(this.hintTime());
    return { key: this.lineWait, chord: h.chord, want: h.want };
  }

  start(): void {
    if (this.startBeat === 0) { this.run(-this.countInBeats); return; }
    // mid-chart: a bar of clicks before the start beat, then the band from there
    this.countIn(this.tempoMap.beatToTime(this.startBeat), this.tempoMap.secondsPerBeatAt(this.startBeat));
    this.run(this.startBeat);
  }

  /** A bar of count-in clicks ending at time `at`. */
  private countIn(at: number, spb: number): void {
    const clicks = backingEvents(this.cfg.chart, -this.countInBeats, 0, { walking: false, countInBeats: this.countInBeats, endBeat: 0 });
    playBackingEvents(this.audio, this.out, new ConstantTempoMap(at, 60 / spb), clicks);
  }

  private run(fromBeat: number): void {
    const { chart, walking, feel } = this.cfg;
    const g = this.grading;
    // in the other modes (and under Hands together's line or solo) you are the comping
    // Walking: you are the bass, and the piano comps for you
    const bassist = !this.cfg.free && isWalkDrill(this.cfg.exerciseId);
    const bandWalk = this.lanes.some((l) => l.band && l.bass); // the band's walking line (every mode but Walking), while Walking bass is on
    const comp = g.mode !== 'free' && bassist || (g.mode === 'line' || g.mode === 'solo' || g.mode === 'run') && !voicingGraderOf(g) && !this.cfg.bandPiano;
    const opts = { walking, feel, comp, bass: !bassist, countInBeats: this.countInBeats, endBeat: this.endBeat };
    this.transport.start({
      tempoMap: this.tempoMap,
      fromBeat,
      toBeat: this.endBeat,
      now: () => this.audio.ctx.currentTime,
      onWindow: (from, to) => {
        // Walking bass and Auto-play as they are now (switched while playing)
        const walkOn = this.walkingNow();
        const dr = this.cfg.drumsLive?.();
        const o = { ...opts, walking: walkOn, bass: opts.bass && !(bandWalk && walkOn && feel !== 'brazilian'), drums: dr?.style, swing: dr?.swing };
        this.makeAuto();
        let events = backingEvents(chart, from, to, o);
        if (from === this.resumeFrom) {
          // coming back in mid-chord: the bass and piano of the chord already under way, from here on
          this.resumeFrom = null;
          const segStart = from - mod(from, chart.totalBeats) + chart.segAt(from).startBeat;
          if (segStart < from) {
            const held = backingEvents(chart, segStart, segStart + 1, o)
              .filter((e) => (e.instrument === 'bass' || e.instrument === 'comp') && e.beat + e.dur > from + 0.05)
              .map((e) => (e.beat >= from ? e : { ...e, beat: from, dur: e.beat + e.dur - from }));
            events = [...held, ...events];
          }
        }
        playBackingEvents(this.audio, this.out, this.tempoMap, events);
        for (const lane of this.lanes) this.playAuto(lane, from, to);
        if (from === this.autoResume) this.autoResume = null; // each hand has picked up what was under way
      },
    });
  }

  /** Auto-play: sound a hand's strikes in [from, to) and queue them for the grader. */
  private playAuto(lane: AutoLane, from: number, to: number): void {
    if (lane.band ? lane.bass && !this.walkingNow() : !this.autoNow) return; // switched off: nothing new from this hand
    const shift = lane.band || lane.written ? 0 : this.cfg.autoShift?.() ?? 0;
    const gain = lane.band ? 1 : this.cfg.autoGain?.(lane.hand) ?? 1;
    const range = !lane.band && lane.span && this.cfg.autoRange?.(lane.hand);
    const sound = (v: Strike, beat: number) => {
      const vel = (range ? normalizeVel(v.vel, lane.span!, range) : v.vel) * gain;
      const t = this.tempoMap.beatToTime(beat);
      const dur = this.tempoMap.beatToTime(v.beat + v.dur) - t;
      const piano = lane.band ? undefined : this.cfg.pianoOut; // the band's piano is the band's
      // both hands on the piano (its volume: the Comping piano slider), or on the player's keyboard (MIDI out);
      // a walking line on the band's bass, as written (no octave up: it's the bass)
      for (const n of v.notes) {
        if (lane.bass) { this.audio.bass(t, n, dur, this.out.bass); continue; }
        const m = n + shift;
        if (piano) piano.play(t, m, dur, vel);
        else if (lane.written) this.audio.piano(t, m, dur, vel, this.out.comp);
        else if (lane.hand === 'rh') this.audio.lead(this.cfg.leadVoice?.() ?? 'piano', t, m, dur, vel, this.out.lead); // the line: the melody's sound, its own slider
        else this.audio.ep(t, m, dur, vel, this.out.comp);
      }
    };
    if (from === this.autoResume) {
      // coming back in mid-strike: what was already under way, from here on (the grader has it already)
      const v = lane.at(from);
      if (v && v.beat < from) sound(v, from);
    }
    for (const v of lane.between(from, to)) {
      if (lane.queue.some((q) => q.key === v.key)) continue;
      sound(v, v.beat);
      // a walking line sounds as written on the band's bass (no octave up): it lights where it's heard, too
      lane.queue.push({ ...v, down: false, shift: lane.bass ? 0 : shift });
    }
  }
  private autoResume: number | null = null;

  /** Auto-play: feed each strike to the grader as it is heard, and let it go at its end. */
  private feedAuto(now: number): SessionEvent[] {
    const out: SessionEvent[] = [];
    for (const lane of this.lanes) {
      for (const q of [...lane.queue]) {
        const on = this.tempoMap.beatToTime(q.beat);
        if (!q.down && on <= now) {
          q.down = true;
          for (const m of q.notes) { out.push(...lane.feed(m, on)); if (!lane.band) this.cfg.onAutoNote?.(m + q.shift, true, lane.hand); }
        }
        if (q.down && this.tempoMap.beatToTime(q.beat + q.dur) <= now) {
          for (const m of q.notes) { lane.off(m); if (!lane.band) this.cfg.onAutoNote?.(m + q.shift, false, lane.hand); }
          lane.queue.splice(lane.queue.indexOf(q), 1);
        }
      }
    }
    return out;
  }

  /** Auto-play: let go of every key (stopping). */
  private releaseAuto(): void {
    for (const lane of this.lanes) {
      for (const q of lane.queue) if (q.down && !lane.band) for (const m of q.notes) this.cfg.onAutoNote?.(m + q.shift, false, lane.hand);
      lane.queue = [];
    }
  }

  get paused(): boolean { return this.tempoMap.paused; }

  /** Silence the band and hold the clock on the next whole beat. */
  pause(): void {
    if (this.stopped || this.paused) return;
    this.transport.stop();
    this.out.kill();
    this.cfg.pianoOut?.silence();
    this.tempoMap.pause(this.audio.heardNow());
    // what hasn't been heard yet is played again after the resume
    const held = this.tempoMap.heldBeat!;
    for (const lane of this.lanes) lane.queue = lane.queue.filter((q) => q.down || q.beat < held);
  }

  /** Count in a bar, then go on from the beat the pause held. */
  resume(): void {
    if (this.stopped || !this.paused) return;
    const beat = this.tempoMap.heldBeat!;
    const spb = this.recountSpb = this.tempoMap.secondsPerBeatAt(beat);
    const at = this.tempoMap.resume(this.countInBeats * spb);
    this.out = this.audio.createSessionOutput();
    this.countIn(at, spb);
    this.resumeFrom = beat;
    this.autoResume = beat;
    this.run(beat);
  }

  /** Counting in again after a resume: the count-in beat being heard (0-based), else null. */
  recountBeat(): number | null {
    const left = this.tempoMap.untilResumed(this.audio.heardNow());
    if (left === null) return null;
    const k = this.countInBeats - left / this.recountSpb;
    return Math.max(0, Math.floor(k + 1e-6));
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.transport.stop();
    this.out.kill();
    this.cfg.pianoOut?.silence();
    this.releaseAuto();
  }

  /** Grading clock: what the player is hearing now, corrected for input latency. */
  private gradeTime(heard: number): number { return heard - this.cfg.latencyOffsetMs / 1000; }

  noteOn(midi: number, perfTs: number): SessionEvent[] {
    if (this.stopped || this.paused || this.autoNow || this.grading.mode === 'free') return []; // auto-play: the app is the one playing; Play: nothing graded
    const t = this.gradeTime(this.audio.perfToHeard(perfTs));
    if (this.grading.mode === 'together') {
      if (midi < this.cfg.together!.split) return this.grading.voicing.noteOn(midi, t);
      const r = this.grading.run.noteOn(midi, t);
      return r ? [r] : [];
    }
    if (this.grading.mode === 'voicing') return this.watch(this.grading.grader.noteOn(midi, t));
    if ((this.grading.mode === 'line' || this.grading.mode === 'solo') && this.grading.lh && midi < this.cfg.lh!.split) return this.grading.lh.noteOn(midi, t);
    if (this.grading.mode === 'run' && midi < this.cfg.run!.split) return []; // the left hand: free to comp
    const r = this.grading.grader.noteOn(midi, t);
    if (this.grading.mode === 'line') this.watchLine(this.grading.grader);
    return r ? [r] : [];
  }

  noteOff(midi: number): void {
    if (this.autoNow || this.grading.mode === 'free') return;
    if (this.grading.mode === 'voicing') this.grading.grader.noteOff(midi);
    if (this.grading.mode === 'together' && midi < this.cfg.together!.split) this.grading.voicing.noteOff(midi);
    if ((this.grading.mode === 'line' || this.grading.mode === 'solo') && this.grading.lh && midi < this.cfg.lh!.split) this.grading.lh.noteOff(midi);
  }

  /** Call every frame: closes expired targets and reports misses (and, for voicings, finished chords). */
  tick(): SessionEvent[] {
    if (this.paused) return [];
    const t = this.gradeTime(this.audio.heardNow());
    const fed = this.lanes.length ? this.feedAuto(t) : [];
    if (this.grading.mode === 'together') return [...fed, ...this.grading.run.tick(t), ...this.grading.voicing.tick(t)];
    if (this.grading.mode === 'voicing' && this.autoMade) return [...fed, ...this.grading.grader.tick(t)]; // Auto-play's hands (the band's bass is no reason)
    if (this.grading.mode === 'line' || this.grading.mode === 'solo') return [...fed, ...this.grading.grader.tick(t), ...(this.grading.lh?.tick(t) ?? [])];
    if (this.grading.mode === 'run' || this.grading.mode === 'etude') return [...fed, ...this.grading.grader.tick(t)];
    if (this.grading.mode === 'free') return [];
    return this.watch(this.grading.grader.tick(t));
  }

  /** Beat position the player is hearing right now (before `startBeat` during the count-in). */
  heardBeat(): number { return this.tempoMap.timeToBeat(this.audio.heardNow()); }

  /** Grading-clock time to ask for hints at: now, or the first beat during the count-in. */
  hintTime(): number { return Math.max(this.gradeTime(this.audio.heardNow()), this.tempoMap.beatToTime(this.startBeat)); }

  get finished(): boolean {
    const g = this.grading;
    const lh = g.mode === 'line' || g.mode === 'solo' ? g.lh : undefined;
    const done = g.mode === 'free' || (g.mode === 'together' ? g.run.done() && g.voicing.done() : g.grader.done()) && (lh?.done() ?? true);
    return done && this.heardBeat() >= this.endBeat;
  }
}
