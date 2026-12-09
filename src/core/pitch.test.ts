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

  it("a note is known as soon as a few of its own periods are in, not the lowest string's", () => {
    // on a 5-string (a low B's window is ~75 ms): a G2 needs ~3 of its 10 ms periods, a low E ~2 of its 24 ms
    for (const [m, within] of [[23, 75], [28, 60], [43, 32], [55, 22]]) {
      const { frames } = track(concat(silence(100), tone(m, 400), silence(100)));
      const f = frames.find((x) => x.events.some((e) => e.type === 'on'))!;
      const on = f.events.find((e) => e.type === 'on')!;
      expect(on.midi, `midi ${m}`).toBe(m);
      expect(f.t - 100, `midi ${m} read after`).toBeLessThan(within);
      expect(Math.abs(on.t - 100), `midi ${m} stamped`).toBeLessThan(3); // to the sample it came at, near enough
    }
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

  it('a passing misreading mid-note never becomes a note: a short blip, an octave slip', () => {
    // one held note, its pitch flickering for ~30 ms to another note (no pluck), then back
    const held = (m: number, ms: number, amp: number) => tone(m, ms, amp, { decay: 0 });
    for (const other of [35, 45, 52]) {
      const { events } = track(concat(silence(50), held(33, 400, 0.3), held(other, other === 35 ? 30 : 60, 0.3), held(33, 300, 0.3), silence(150)));
      expect(ons(events), `blip to ${other}`).toEqual([33]);
    }
  });

  it('a wide slide still changes the note, given time', () => {
    const { events } = track(concat(silence(50), tone(33, 300, 0.3, { decay: 0 }), tone(41, 300, 0.3, { decay: 0 }), silence(150)));
    expect(ons(events)).toEqual([33, 41]);
  });

  it("nothing changes in a note's faded tail", () => {
    // the note dies away 30 dB, then the last of it reads as another pitch: still the same note, then over
    const tail = tone(38, 200, 0.3 * Math.pow(10, -30 / 20), { decay: 0 });
    const { events } = track(concat(silence(50), tone(33, 400, 0.3, { decay: 0 }), tail, silence(150)));
    expect(ons(events)).toEqual([33]);
  });

  it('a lower string ringing along an octave down: still the note played, not the octave below', () => {
    // the note, with its octave below in it at up to 0.7 of its strength (a sympathetic open string)
    const withLow = (m: number, ms: number, low: number) => {
      const t = tone(m, ms), f = hzOf(m) / 2;
      return t.map((x, i) => x + 0.3 * low * Math.sin(Math.PI * 2 * f * (i / SR) + 0.4) * Math.exp(-(i / SR) * 1.2) * Math.min(1, i / 48));
    };
    for (const m of [40, 45, 47, 52, 55]) {
      for (const low of [0.3, 0.5]) expect(ons(track(concat(silence(50), withLow(m, 400, low), silence(150))).events), `${m} with its octave below at ${low}`).toEqual([m]);
      // as loud as 0.7: it may start an octave low, but it's put right at once, at the pluck's time
      const { events } = track(concat(silence(50), withLow(m, 400, 0.7), silence(150)));
      const on = events.filter((e) => e.type === 'on');
      expect(on[on.length - 1].midi, `${m} at 0.7`).toBe(m);
      expect(on.length).toBeLessThanOrEqual(2);
      expect(on[on.length - 1].t).toBeLessThan(80);
      if (on.length === 2) expect(events.find((e) => e.type === 'off')!.t).toBeLessThan(250);
    }
  });

  it('a weak fundamental is still the note, not the octave above', () => {
    const weak = (m: number, ms: number, fund: number) => {
      const n = Math.round((ms / 1000) * SR), f = hzOf(m), harm = [fund, 0.9, 0.5, 0.35, 0.2, 0.12];
      return Float32Array.from({ length: n }, (_, i) => {
        let s = 0;
        for (let h = 0; h < harm.length; h++) s += harm[h] * Math.sin(2 * Math.PI * f * (h + 1) * (i / SR) + h);
        return 0.3 * s * Math.exp(-(i / SR) * 1.2) * Math.min(1, i / 48);
      });
    };
    for (const m of [28, 33, 40, 45]) for (const fund of [0.3, 0.1, 0]) {
      const { events } = track(concat(silence(50), weak(m, 400, fund), silence(150)));
      expect(ons(events), `${m}, fundamental ${fund}`).toEqual([m]);
    }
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
