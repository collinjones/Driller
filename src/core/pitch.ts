// Pitch from audio, one note at a time: a bass or guitar through an audio interface. Pure: samples in, readings and
// note on/off out. Chords are never read (see the instrument layer: single notes only).
//
// YIN (de Cheveigné & Kawahara 2002) finds the period; a tracker turns the readings into notes: a rise in level is an
// onset (its time is the note's); a steady change of pitch while it rings is a slide or hammer-on (a new note, no rise);
// the level falling away ends it.
//
// After a pluck only what came since it is read, and read every STEP samples until it's decided: the window grows with
// the note, so a note is known after two or three of its own periods, not two of the instrument's lowest (a G on a bass
// needs ~30 ms, not the ~75 ms a low B's window takes). A short window can't be fooled into reading an octave up: a
// sound that repeats clearly at a period has nothing an octave below it.

export const hzOf = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
export const midiOfHz = (hz: number): number => 69 + 12 * Math.log2(hz / 440);

/** How good a dip at half the period must be to be read as the note (an octave up from the longer period's). */
const OCTAVE_UP_OK = 0.4;

export interface PitchRead { hz: number; /** 1 - YIN's dip: 1 a pure tone, below ~.8 noise. */ clarity: number }

/**
 * YIN over `buf` (sample rate `sr`), for a fundamental between `minHz` and `maxHz`. The buffer must hold at least twice
 * the longest period. Null when nothing periodic is there.
 */
export function yin(buf: ArrayLike<number>, sr: number, minHz: number, maxHz: number, threshold = 0.15): PitchRead | null {
  const tauMin = Math.max(2, Math.floor(sr / maxHz));
  const tauMax = Math.min(Math.ceil(sr / minHz), Math.floor(buf.length / 2));
  if (tauMax <= tauMin + 2) return null;
  const w = buf.length - tauMax;
  const d = new Float64Array(tauMax + 2);
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    let sum = 0;
    for (let j = 0; j < w; j++) { const x = buf[j] - buf[j + tau]; sum += x * x; }
    d[tau] = sum;
  }
  // cumulative mean normalised difference
  const c = new Float64Array(tauMax + 2);
  c[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= tauMax + 1; tau++) { run += d[tau]; c[tau] = run > 0 ? (d[tau] * tau) / run : 1; }
  let best = -1;
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (c[tau] < threshold) {
      while (tau + 1 <= tauMax && c[tau + 1] < c[tau]) tau++;
      best = tau;
      break;
    }
  }
  if (best < 0) {
    // nothing under the threshold: the deepest dip, if it's any good at all
    for (let tau = tauMin; tau <= tauMax; tau++) if (best < 0 || c[tau] < c[best]) best = tau;
    if (best < 0 || c[best] > 0.5) return null;
  }
  // still falling at the longest period searched: the dip is past it (a window short of two of its periods), not here
  if (best >= tauMax) return null;
  // a dip at twice the period is as much a repeat as the period's own: when half the period (a note an octave up)
  // dips well enough to be a note by itself, that's the note. Longer periods score a little better (the cumulative
  // mean), so a note with something an octave down in it (a lower string ringing along) would otherwise read low.
  // How clear it is stays the longer period's: the sound is as periodic as it was, only which repeat is the note moved
  const clear = c[best];
  for (;;) {
    const h = Math.round(best / 2);
    let m = -1;
    for (let tau = Math.max(tauMin, h - 2); tau <= Math.min(tauMax, h + 2); tau++) if (m < 0 || c[tau] < c[m]) m = tau;
    if (m < 0 || m >= best || c[m] >= OCTAVE_UP_OK || c[m] >= c[m - 1] || c[m] >= c[m + 1]) break;
    best = m;
  }
  // parabolic interpolation around the dip
  let t = best;
  if (best > 1 && best < tauMax + 1) {
    const a = c[best - 1], b = c[best], e = c[best + 1];
    const den = a + e - 2 * b;
    if (den > 0) t = best + (a - e) / (2 * den);
  }
  return { hz: sr / t, clarity: Math.max(0, 1 - Math.min(clear, c[best])) };
}

export type NoteEvent = { type: 'on'; midi: number; vel: number; t: number } | { type: 'off'; midi: number; t: number };

/** One analysis step (a hop): what the tuner shows, and the notes it started or ended. */
export interface PitchFrame {
  /** The time of the hop's last sample (the caller's clock, ms). */
  t: number;
  /** The hop's level, dBFS. */
  level: number;
  /** The pitch read, if any, and the nearest note and how far off it is (smoothed for a tuner). */
  hz: number | null;
  note: number | null;
  cents: number;
  events: NoteEvent[];
}

export interface TrackerOptions {
  sr: number;
  /** The instrument's lowest and highest notes (MIDI): readings outside them (a note's margin) are ignored. */
  lo: number;
  hi: number;
  /** Below this level (dBFS) it's silence. */
  gate?: number;
}

/** Samples per hop at the input rate; at 48 kHz about 10.7 ms. */
export const HOP = 512;
/** While a pluck is undecided, it's read this often (samples): a quarter of a hop. */
const STEP = 128;
/** The window after a pluck starts this long after it (ms): the pick's scrape isn't the note. */
const PICK_MS = 2;
/** A pluck is read from this little of it (ms) at the soonest. */
const MIN_READ_MS = 5;
/** How clear a reading from a window shorter than half the full one must be to start the note. */
const EARLY_CLARITY = 0.9;
/** A rise this many dB over the quietest of the last few hops is an onset (a pluck). */
const RISE_DB = 6;
/** Hops of the same reading to start a note after an onset, and to change note with no onset (a slide, a hammer-on). */
const AFTER_ONSET = 2;
const LEGATO = 3;
/** With no pluck, a leap wider than this needs LEGATO_LEAP hops; YIN's favourite slips (an octave, an octave and a
 *  5th, two octaves) LEGATO_SLIP: a passing misreading never lasts that long. */
const LEGATO_STEP = 5, LEGATO_LEAP = 5, LEGATO_SLIP = 8;
const SLIPS = [12, 19, 24];
/** A plucked note read an octave low at first (an early reading) is put right quickly this soon after its pluck. */
const EARLY_FIX_MS = 250;
/** With no pluck, only a clear reading changes the note, and never this far down the note's tail (it drifts there). */
const LEGATO_CLARITY = 0.9;
const TAIL_DB = 24;
/** A note dies when the level falls this far below its peak (or under the gate's release). */
const DECAY_DB = 36;
const RELEASE_DB = 6;
/** An onset not resolved into a note within this long is dropped. */
const ONSET_WAIT_MS = 350;
/** Loud but no pitch for this long: the note is over (muted, scraped). */
const LOST_MS = 180;
const MIN_CLARITY = 0.8;
/** Rising hops this close together are one onset. */
const REFRACTORY_MS = 60;

/** Turns an input's samples into pitch readings and notes. */
export class PitchTracker {
  readonly sr: number;
  readonly lo: number;
  readonly hi: number;
  gate: number;
  /** The window (input-rate samples), decimated by `dec` before YIN. */
  private readonly dec: number;
  private readonly win: Float32Array;
  private readonly minHz: number;
  private readonly maxHz: number;
  private filled = 0;
  private hopAt = 0;
  /** Samples pushed, all told; and the sample the last pluck came at (null: none in the window). */
  private pos = 0;
  private onsetPos: number | null = null;
  /** The last frame, for the frames read between hops (they carry its level and tuner). */
  private last: PitchFrame | null = null;
  private hopSq = 0;
  /** Each hop's energy (mean square), and the smoothed level per hop, for the last few hops. */
  private sq: number[] = [];
  private levels: number[] = [];
  /** Hops the level is measured over: a whole period of the lowest note at least (a hop is shorter than a low B's). */
  private readonly span: number;
  private cur: number | null = null;
  private peak = -120;
  private onsetAt: number | null = null;
  private cand: { m: number; n: number; t: number } | null = null;
  private lostSince: number | null = null;
  /** When the note sounding was plucked (null: it came by a slide). */
  private pluckedAt: number | null = null;
  private lastRise = -1e9;
  private tune: number[] = [];

  constructor(o: TrackerOptions) {
    this.sr = o.sr;
    this.lo = o.lo;
    this.hi = o.hi;
    this.gate = o.gate ?? -48;
    this.minHz = hzOf(o.lo - 1.5);
    this.maxHz = hzOf(o.hi + 1.5);
    // ~11 kHz or more after decimation (and 6 harmonics of the top note): bass and guitar both go to a quarter at 44.1/48k
    this.dec = Math.max(1, Math.floor(o.sr / Math.max(11025, 6 * this.maxHz)));
    const tauMax = Math.ceil(o.sr / this.dec / this.minHz) + 2;
    const len = 2 * tauMax * this.dec;
    this.win = new Float32Array(Math.ceil(len / HOP) * HOP);
    this.span = Math.max(2, Math.ceil(o.sr / this.minHz / HOP));
  }

  /** The window's length in ms: how long after an onset the pitch can be read. */
  get windowMs(): number { return (this.win.length / this.sr) * 1000; }

  /** Feed samples; `tEnd` is the time (ms) of the last one. One frame per hop completed. */
  push(samples: ArrayLike<number>, tEnd: number): PitchFrame[] {
    const out: PitchFrame[] = [];
    const n = samples.length;
    const msPer = 1000 / this.sr;
    for (let i = 0; i < n; i++) {
      const x = samples[i];
      // the window slides by one hop at a time: write into its tail
      this.win[this.win.length - HOP + this.hopAt] = x;
      this.hopSq += x * x;
      this.pos++;
      if (++this.hopAt === HOP) {
        const t = tEnd - (n - 1 - i) * msPer;
        out.push(this.last = this.frame(t));
        this.win.copyWithin(0, HOP);
        this.hopAt = 0;
        this.hopSq = 0;
      } else if (this.hopAt % STEP === 0 && this.onsetAt !== null && this.last) {
        // a pluck not yet read: try again now, not at the hop's end
        const ev = this.between(tEnd - (n - 1 - i) * msPer);
        if (ev.length) out.push({ ...this.last, t: tEnd - (n - 1 - i) * msPer, events: ev });
      }
    }
    return out;
  }

  /** Forget everything (a note sounding is ended at `t`). */
  reset(t: number): NoteEvent[] {
    const ev: NoteEvent[] = this.cur !== null ? [{ type: 'off', midi: this.cur, t }] : [];
    this.cur = null; this.onsetAt = null; this.pluckedAt = null; this.cand = null; this.lostSince = null; this.lastRise = -1e9; this.tune = []; this.sq = []; this.levels = [];
    this.win.fill(0); this.filled = 0; this.hopAt = 0; this.hopSq = 0; this.onsetPos = null; this.last = null;
    return ev;
  }

  /** Where the samples written so far end in the window. */
  private get head(): number { return this.win.length - HOP + this.hopAt; }

  /** Samples since the last pluck (its scrape left out) that the window holds; the whole window if none or more. */
  private span0(): number {
    if (this.onsetPos === null) return this.head;
    return Math.min(this.head, this.pos - this.onsetPos - Math.round((PICK_MS / 1000) * this.sr));
  }

  /** YIN over the window's last `len` samples (all it holds, by default). */
  private read(len = this.span0()): PitchRead | null {
    const d = this.dec, n = Math.floor(len / d), from = this.head - n * d;
    if (n < 8) return null;
    const buf = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < d; k++) s += this.win[from + i * d + k];
      buf[i] = s / d;
    }
    return yin(buf, this.sr / d, this.minHz, this.maxHz);
  }

  /** The note a reading is, if it's clear enough and the instrument can play it. */
  private noteOf(r: PitchRead | null): number | null {
    if (!r || r.clarity < MIN_CLARITY) return null;
    const m = Math.round(midiOfHz(r.hz));
    return m >= this.lo - 1 && m <= this.hi + 1 ? m : null;
  }

  /**
   * One reading of a pluck not yet decided: two alike in a row start the note, at the pluck's time. Read from a window
   * still short of half the full one, only a very clear reading counts.
   */
  private pluckRead(r: PitchRead | null, level: number): NoteEvent[] {
    const m = this.noteOf(r);
    const early = this.span0() < this.win.length * 0.55;
    if (m === null || (early && r!.clarity < EARLY_CLARITY)) { this.cand = null; return []; }
    this.cand = this.cand && this.cand.m === m ? { ...this.cand, n: this.cand.n + 1 } : { m, n: 1, t: this.onsetAt! };
    if (this.cand.n < AFTER_ONSET || level <= this.gate) return [];
    const ev: NoteEvent[] = [];
    if (this.cur !== null) ev.push({ type: 'off', midi: this.cur, t: this.onsetAt! });
    const vel = Math.round(30 + Math.max(0, Math.min(1, (this.peak - this.gate) / 40)) * 90);
    ev.push({ type: 'on', midi: m, vel, t: this.onsetAt! });
    this.cur = m;
    this.lostSince = null;
    this.pluckedAt = this.onsetAt;
    this.onsetAt = null;
    this.cand = null;
    return ev;
  }

  /** A read between hops, while a pluck is undecided. */
  private between(t: number): NoteEvent[] {
    if (this.onsetAt === null || t - this.onsetAt > ONSET_WAIT_MS) return [];
    if (this.span0() < (MIN_READ_MS / 1000) * this.sr) return [];
    return this.pluckRead(this.read(), this.last!.level);
  }

  /** At a rising hop: the sample in it where the pluck came (the first stretch clearly louder than the hop before). */
  private findOnset(prevSq: number): number {
    const B = 32, base = this.win.length - HOP;
    const e: number[] = [];
    for (let k = 0; k < HOP; k += B) { let s = 0; for (let j = 0; j < B; j++) s += this.win[base + k + j] ** 2; e.push(s / B); }
    const peak = Math.max(...e), thr = Math.min(peak, Math.max(2 * prevSq, 0.25 * peak));
    const k = e.findIndex((x) => x >= thr);
    return this.pos - HOP + k * B;
  }

  private frame(t: number): PitchFrame {
    this.sq.push(this.hopSq / HOP);
    if (this.sq.length > this.span) this.sq.shift();
    const level = 10 * Math.log10(this.sq.reduce((a, b) => a + b, 0) / this.sq.length + 1e-12);
    this.filled = Math.min(this.win.length, this.filled + HOP);
    const hopMs = (HOP / this.sr) * 1000;
    const events: NoteEvent[] = [];
    const end = (at: number) => { if (this.cur !== null) events.push({ type: 'off', midi: this.cur, t: at }); this.cur = null; };
    const start = (m: number, at: number) => {
      end(at);
      const vel = Math.round(30 + Math.max(0, Math.min(1, (this.peak - this.gate) / 40)) * 90);
      events.push({ type: 'on', midi: m, vel, t: at });
      this.cur = m;
      this.lostSince = null;
    };

    // the level before this rise could have started: the quietest of the hops a whole span back
    const back = this.levels.slice(0, Math.max(1, this.levels.length - this.span + 1));
    const quiet = back.length ? Math.min(...back) : -120;
    this.levels.push(level);
    if (this.levels.length > 2 * this.span) this.levels.shift();

    // silence: whatever rang is over
    if (level < this.gate - RELEASE_DB || (this.cur !== null && level < this.peak - DECAY_DB)) {
      end(t);
      this.onsetAt = null; this.cand = null; this.tune = [];
      return { t, level, hz: null, note: null, cents: 0, events };
    }
    const rise = level > this.gate && level > quiet + RISE_DB;
    // a rise lasts a few hops (the quietest hop before it stays in view): only its first is the onset
    if (rise && t - this.lastRise > REFRACTORY_MS) {
      this.onsetPos = this.findOnset(this.sq.length > 1 ? this.sq[this.sq.length - 2] : 0);
      this.onsetAt = t - ((this.pos - 1 - this.onsetPos) / this.sr) * 1000;
      this.cand = null; this.peak = level;
    }
    if (rise) { this.lastRise = t; this.peak = Math.max(this.peak, level); }
    else if (this.onsetAt !== null || this.cur !== null) this.peak = Math.max(this.peak, level);
    if (this.onsetAt !== null && t - this.onsetAt > ONSET_WAIT_MS) this.onsetAt = null;

    // the window: what came since the last pluck, once there's enough of it; else the whole of it once half full
    if (this.onsetPos !== null && this.pos - this.onsetPos >= this.win.length) this.onsetPos = null;
    const len = this.span0();
    const enough = this.onsetPos !== null ? len >= (MIN_READ_MS / 1000) * this.sr : this.filled >= this.win.length * 0.5;
    const r = level > this.gate - RELEASE_DB && enough ? this.read(len) : null;
    const ok = r && r.clarity >= MIN_CLARITY ? r : null;
    const usable = this.noteOf(r);

    if (usable === null) {
      if (this.cur !== null && level > this.gate - RELEASE_DB) {
        this.lostSince ??= t;
        if (t - this.lostSince > LOST_MS) end(t);
      }
    } else {
      this.lostSince = null;
      if (this.onsetAt !== null) {
        // a pluck: the window holds only it, read every STEP samples till it's known (between hops too)
        events.push(...this.pluckRead(r, level));
      } else if (usable !== this.cur && (this.cur === null || (ok!.clarity >= LEGATO_CLARITY && level > this.peak - TAIL_DB))) {
        // no pluck: a slide or a hammer-on, or a note that crept in softly; the wider the leap, the longer it must
        // hold (a misreading flickers for a hop or two), YIN's slips longest
        this.cand = this.cand && this.cand.m === usable ? { ...this.cand, n: this.cand.n + 1 } : { m: usable, n: 1, t: t - hopMs };
        const leap = this.cur === null ? 0 : Math.abs(usable - this.cur);
        // read an octave low at the pluck: right it as soon as the readings agree
        const early = leap === 12 && usable > this.cur! && this.pluckedAt !== null && t - this.pluckedAt < EARLY_FIX_MS;
        const need = early ? LEGATO : SLIPS.includes(leap) ? LEGATO_SLIP : leap > LEGATO_STEP ? LEGATO_LEAP : LEGATO;
        if (this.cand.n >= need && level > this.gate) {
          start(usable, early ? this.pluckedAt! : this.cand.t);
          this.cand = null;
          if (!early) this.pluckedAt = null;
        }
      } else if (usable !== this.cur) {
        this.cand = null; // unclear, or in the tail: the note stays
      } else this.cand = null;
    }

    // the tuner: the median of the last few readings near the same note
    let hz: number | null = null, note: number | null = null, cents = 0;
    if (ok && level > this.gate - RELEASE_DB) {
      if (this.tune.length && Math.abs(midiOfHz(this.tune[this.tune.length - 1]) - midiOfHz(ok.hz)) > 0.6) this.tune = [];
      this.tune.push(ok.hz);
      if (this.tune.length > 5) this.tune.shift();
      hz = [...this.tune].sort((a, b) => a - b)[this.tune.length >> 1];
      const f = midiOfHz(hz);
      note = Math.round(f);
      cents = Math.round((f - note) * 100);
    } else this.tune = [];
    return { t, level, hz, note, cents, events };
  }
}
