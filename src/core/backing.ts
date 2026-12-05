// Backing-track generation as pure data: note events in beats.
// The engine decides how to sound them (built-in synth today; samples or MIDI out later).
import type { Chart, Segment } from './chart';
import type { Chord } from './chords';
import { mod } from './notes';

export type Instrument = 'bass' | 'comp' | 'ride' | 'hat' | 'click';

export interface BackingEvent {
  beat: number; // global beat (negative = count-in)
  dur: number; // in beats
  instrument: Instrument;
  midi?: number; // pitched instruments
  vel: number; // 0..1
  accent?: boolean; // click: downbeat
}

export interface BackingOptions {
  walking: boolean;
  countInBeats: number; // beats of count-in before beat 0
  endBeat: number; // stop generating at this global beat (Infinity = loop)
  swing?: number; // position of the swung eighth within a beat (0.5 straight, 2/3 triplet swing)
  comp?: boolean; // include the comping piano (default true); off when the player is the one comping
}

const SWING = 2 / 3;

/** Put a pitch class at or above `lo`, within one octave. */
export const fitRange = (pc: number, lo: number): number => lo + mod(pc - lo, 12);

/** Rootless-ish close voicing around E3–Eb4 for comping. */
export function voicing(chord: Chord): number[] {
  let rels: number[];
  if (chord.type === 'dim7') rels = [0, 3, 6, 9];
  else if (chord.type === 'm7b5') rels = [3, 6, 10, 5];
  else if (chord.third === 5) rels = [5, 10, 2, 7];
  else if (chord.dominant) {
    if (chord.flags.alt) rels = [4, 10, 3, 8];
    else if (chord.fifths.includes(8)) rels = [4, 10, 2, 8];
    else rels = [4, 10, chord.ninth, 9];
  } else rels = [chord.third, chord.seventh, 2, chord.fifths[0]];
  return [...new Set(rels)].map((r) => fitRange(chord.root.pc + r, 52)).sort((a, b) => a - b);
}

/** Bass and comping for one chord segment that starts at global beat `g`. */
export function segmentEvents(seg: Segment, g: number, chart: Chart, walking: boolean, comp = true): BackingEvent[] {
  const ev: BackingEvent[] = [];
  const c = seg.chord;
  const n = seg.beats;
  const root = fitRange(c.root.pc, 33);
  const fifth = root + (c.fifths[0] ?? 7);
  const nextRoot = fitRange(chart.segAt(g + n).chord.root.pc, 33);
  const bass = (off: number, midi: number, dur: number) => ev.push({ beat: g + off, dur, instrument: 'bass', midi, vel: 1 });

  if (walking) {
    const approach = (from: number) => (Math.abs(nextRoot + 1 - from) < Math.abs(nextRoot - 1 - from) ? nextRoot + 1 : nextRoot - 1);
    let line: number[];
    if (n >= 4) line = [root, root + c.third, fifth, approach(fifth), ...Array(n - 4).fill(fifth)];
    else if (n === 3) line = [root, fifth, approach(fifth)];
    else if (n === 2) line = [root, approach(root)];
    else line = [root];
    line.forEach((m, i) => bass(i, m, 0.95));
  } else if (n >= 4) {
    bass(0, root, 1.9);
    bass(2, fifth, n - 2 - 0.1);
  } else {
    bass(0, root, n * 0.95);
  }

  if (!comp) return ev;
  const v = voicing(c);
  const hit = (off: number, dur: number, vel: number) => v.forEach((midi) => ev.push({ beat: g + off, dur, instrument: 'comp', midi, vel }));
  if (n >= 4) { hit(0, 0.8, 1); hit(1 + SWING, 1.2, 0.85); } // Charleston
  else if (n >= 2) hit(0, 1.3, 1);
  else hit(0, 0.7, 0.9);
  return ev;
}

/** Ride / hi-hat for one beat of a bar. */
export function drumEvents(g: number, beatInBar: number, swing = SWING): BackingEvent[] {
  const ev: BackingEvent[] = [{ beat: g, dur: 1, instrument: 'ride', vel: beatInBar % 2 === 1 ? 1 : 0.8 }];
  if (beatInBar % 2 === 1) {
    ev.push({ beat: g, dur: 0.25, instrument: 'hat', vel: 1 });
    ev.push({ beat: g + swing, dur: 1 - swing, instrument: 'ride', vel: 0.55 });
  }
  return ev;
}

/**
 * Every backing event whose *trigger beat* (integer beat it belongs to) is in [from, to).
 * Events may extend past `to` (a chord held for a bar is generated when the bar starts).
 */
export function backingEvents(chart: Chart, from: number, to: number, o: BackingOptions): BackingEvent[] {
  const out: BackingEvent[] = [];
  for (let b = Math.ceil(from); b < to; b++) {
    if (b < -o.countInBeats || b >= o.endBeat) continue;
    if (b < 0) {
      const k = b + o.countInBeats;
      out.push({ beat: b, dur: 0.1, instrument: 'click', vel: 1, accent: k === 0 });
      if (k % 2 === 1) out.push({ beat: b, dur: 0.25, instrument: 'hat', vel: 1 });
      continue;
    }
    const { beatInBar } = chart.barAt(b);
    out.push(...drumEvents(b, beatInBar, o.swing));
    const seg = chart.segAt(b);
    if (seg.startBeat === mod(b, chart.totalBeats)) out.push(...segmentEvents(seg, b, chart, o.walking, o.comp ?? true));
  }
  return out;
}
