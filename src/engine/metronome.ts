// The header's metronome: a click a beat at the tempo set, on its own, apart from the transport (no chart, no band,
// no session). A lookahead scheduler on the audio clock: every tick it books the clicks falling in the next
// LOOKAHEAD seconds, each a beat after the last at the tempo read as it's booked, so a tempo change is heard from the next
// beat still to book.

/** How far ahead clicks are booked (s), and how often it looks (ms). */
export const LOOKAHEAD = 0.12;
export const TICK_MS = 25;

export interface MetronomeHost {
  /** The audio clock, in seconds. */
  now(): number;
  /** Sound a click at audio time t (accent: the bar's first beat). */
  click(t: number, accent: boolean): void;
  /** The tempo, read for every beat booked. */
  bpm(): number;
  /** Called with each click's audio time as it's booked (the button's flash). */
  beat?(t: number, accent: boolean): void;
}

export class Metronome {
  private timer: ReturnType<typeof setInterval> | null = null;
  private last: number | null = null; // the last click booked (audio time); null: the first is still to come
  private first = 0;
  private count = 0;

  constructor(private host: MetronomeHost, private beatsPerBar = 4) {}

  get running(): boolean { return this.timer !== null; }

  /** Start clicking, the first click a moment from now (so it's heard whole). */
  start(): void {
    if (this.timer) return;
    this.first = this.host.now() + 0.06;
    this.last = null;
    this.count = 0;
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /**
   * Book every click due before now + LOOKAHEAD, each a beat after the last at the tempo read as it's booked. A clock
   * that ran away (a tab asleep) skips on, never a burst.
   */
  tick(): void {
    const now = this.host.now();
    for (;;) {
      let t = this.last === null ? this.first : this.last + 60 / Math.max(1, this.host.bpm());
      if (t < now - 0.05) t = now + 0.02;
      if (t >= now + LOOKAHEAD) return;
      const accent = this.count % this.beatsPerBar === 0;
      this.host.click(t, accent);
      this.host.beat?.(t, accent);
      this.count++;
      this.last = t;
    }
  }
}
