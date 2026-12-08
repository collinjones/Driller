import { describe, expect, it } from 'vitest';
import { hzOf, midiOfHz, PitchTracker, yin, type NoteEvent } from './pitch';

const SR = 48000;

/** A plucked-string-ish tone: harmonics falling off, a strong 2nd (the octave trap), decaying. */
function tone(midi: number, ms: number, amp = 0.3, opts: { decay?: number; cents?: number; phase?: number } = {}): Float32Array {
  const n = Math.round((ms / 1000) * SR);
  const f = hzOf(midi) * Math.pow(2, (opts.cents ?? 0) / 1200);
  const out = new Float32Array(n);
  const harm = [1, 0.9, 0.5, 0.35, 0.2, 0.12];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let s = 0;
    for (let h = 0; h < harm.length; h++) s += harm[h] * Math.sin(2 * Math.PI * f * (h + 1) * t + (opts.phase ?? 0) * h);
    out[i] = amp * s * Math.exp(-t * (opts.decay ?? 1.2)) * Math.min(1, i / 48); // a 1 ms attack
  }
  return out;
}
const silence = (ms: number) => new Float32Array(Math.round((ms / 1000) * SR));
function noise(ms: number, amp: number): Float32Array {
  let seed = 7;
  const out = new Float32Array(Math.round((ms / 1000) * SR));
  for (let i = 0; i < out.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; out[i] = amp * (seed / 0x3fffffff - 1); }
  return out;
}
function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Runs the tracker over the audio in 128-sample blocks, as an audio worklet hands them over. */
function track(audio: Float32Array, lo = 23, hi = 67) {
  const tr = new PitchTracker({ sr: SR, lo, hi });
  const events: NoteEvent[] = [];
  const frames = [];
  for (let i = 0; i < audio.length; i += 128) {
    const blk = audio.subarray(i, i + 128);
    for (const f of tr.push(blk, ((i + blk.length - 1) / SR) * 1000)) { frames.push(f); events.push(...f.events); }
  }
  return { events, frames, tr };
}
const ons = (ev: NoteEvent[]) => ev.filter((e) => e.type === 'on').map((e) => e.midi);

describe('yin', () => {
  it('reads bass and guitar notes to within a few cents', () => {
    for (const m of [23, 28, 33, 38, 43, 52, 64, 76]) {
      const buf = tone(m, 120, 0.3, { decay: 0 });
      const r = yin(buf.subarray(0, 4096), SR, 28, 1300);
      expect(r, `midi ${m}`).not.toBeNull();
      expect(Math.abs(midiOfHz(r!.hz) - m) * 100, `midi ${m}`).toBeLessThan(5);
      expect(r!.clarity).toBeGreaterThan(0.8);
    }
  });
  it('finds nothing in noise', () => {
    const r = yin(noise(100, 0.3).subarray(0, 4096), SR, 28, 1300);
    expect(r === null || r.clarity < 0.8).toBe(true);
  });
});

describe('PitchTracker', () => {
  it('a plucked note: on near the pluck, off when it stops', () => {
    const { events } = track(concat(silence(100), tone(28, 600), silence(200)));
    expect(events.map((e) => e.type + e.midi)).toEqual(['on28', 'off28']);
    const on = events[0];
    expect(on.t).toBeGreaterThan(90);
    expect(on.t).toBeLessThan(115); // stamped at the pluck, not when it was read
    expect(events[1].t).toBeGreaterThan(690);
  });

  it('a line of plucked notes, low B on a 5-string to the top of a 4-string', () => {
    const notes = [23, 28, 31, 35, 40, 43, 47, 55, 62];
    const { events } = track(concat(silence(50), ...notes.map((m) => tone(m, 300))));
    expect(ons(events)).toEqual(notes);
  });

  it('the same note plucked again is a new note', () => {
    const { events } = track(concat(silence(50), tone(33, 300, 0.3, { decay: 4 }), tone(33, 300, 0.3, { phase: 1 })));
    expect(events.map((e) => e.type + e.midi)).toEqual(['on33', 'off33', 'on33']);
  });

  it('a slide or hammer-on (no pluck) still changes the note', () => {
    const a = tone(36, 300, 0.3, { decay: 0 }), b = tone(38, 300, 0.3, { decay: 0 });
    // the second note carries on at the first's level, no gap, no rise
    const { events } = track(concat(silence(50), a, b, silence(150)));
    expect(ons(events)).toEqual([36, 38]);
  });

  it('nothing from noise under the gate or hum-free silence', () => {
    expect(track(concat(silence(200), noise(300, 0.002), silence(100))).events).toEqual([]);
  });

  it('the tuner: cents off the nearest note', () => {
    const { frames } = track(concat(silence(50), tone(33, 500, 0.3, { decay: 0, cents: -18 })));
    const last = frames.filter((f) => f.note !== null).slice(-5);
    expect(last.length).toBe(5);
    for (const f of last) { expect(f.note).toBe(33); expect(Math.abs(f.cents + 18)).toBeLessThanOrEqual(2); }
  });

  it('a guitar range tracker, high notes', () => {
    const notes = [40, 52, 64, 76, 83];
    const { events } = track(concat(silence(50), ...notes.map((m) => tone(m, 250))), 40, 86);
    expect(ons(events)).toEqual(notes);
  });
});
