// The clock: a lookahead scheduler that walks musical time (beats) through a TempoMap.
// Every 25 ms it asks for whatever falls in the next ~150 ms of audio time, expressed as a beat window.
import type { TempoMap } from '../core/tempoMap';

export interface TransportOptions {
  tempoMap: TempoMap;
  fromBeat: number; // first beat to schedule (negative for a count-in)
  toBeat: number; // stop scheduling here (Infinity = run until stop())
  /** Schedule everything whose trigger beat is in [from, to). */
  onWindow(from: number, to: number): void;
  lookahead?: number; // seconds
  interval?: number; // ms
  now(): number; // audio-clock time
}

export class Transport {
  private timer: ReturnType<typeof setInterval> | null = null;
  private scheduledTo = 0;
  private opts: TransportOptions | null = null;

  get running(): boolean { return this.timer !== null; }
  get tempoMap(): TempoMap | null { return this.opts?.tempoMap ?? null; }
  /** The first beat not yet scheduled: a tempo change from here on is heard as it is. */
  get scheduledBeat(): number { return this.scheduledTo; }

  start(opts: TransportOptions): void {
    this.stop();
    this.opts = opts;
    this.scheduledTo = opts.fromBeat;
    this.timer = setInterval(() => this.pump(), opts.interval ?? 25);
    this.pump();
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private pump(): void {
    const o = this.opts;
    if (!o) return;
    const horizon = Math.min(o.tempoMap.timeToBeat(o.now() + (o.lookahead ?? 0.15)), o.toBeat);
    // advance in whole beats so a beat's events are generated together
    const to = Math.min(Math.ceil(horizon), o.toBeat);
    if (to > this.scheduledTo) {
      o.onWindow(this.scheduledTo, to);
      this.scheduledTo = to;
    }
  }
}
