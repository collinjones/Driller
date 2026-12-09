// Backing-track generation as pure data: note events in beats.
// The engine decides how to sound them (built-in synth today; samples or MIDI out later).
import type { Chart, Segment } from './chart';
import { bassPc, type Chord } from './chords';
import { mod } from './notes';

export type Instrument = 'bass' | 'comp' | 'ride' | 'hat' | 'kick' | 'rim' | 'click';

/** The groove the band plays. */
export type Feel = 'swing' | 'brazilian';

export const FEELS: { id: Feel; name: string; description: string }[] = [
  { id: 'swing', name: 'Swing', description: 'Swung ride, hi-hat on 2 and 4, two-feel or walking bass, Charleston comping.' },
  {
    id: 'brazilian', name: 'Brazilian (straight 8ths)',
    description: 'Even eighths on the cymbal, cross-stick on a bossa clave, kick on 1 and 3 with pickups, two-feel Latin bass. The light Brazilian feel of tunes like 500 Miles High or Spain.',
  },
];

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
  feel?: Feel; // default 'swing'
  comp?: boolean; // include the comping piano (default true); off when the player is the one comping
  bass?: boolean; // include the bass (default true); off when the player is the bassist (Walking)
}

export const SWING = 2 / 3;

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

/** Bass and comping for one chord segment that starts at global beat `g`. Walking bass is a swing thing: other feels ignore it. */
export function segmentEvents(seg: Segment, g: number, chart: Chart, walking: boolean, comp = true, feel: Feel = 'swing', withBass = true): BackingEvent[] {
  const ev: BackingEvent[] = [];
  const c = seg.chord;
  const n = seg.beats;
  // a slash chord's bass (Emaj7/D#: D#) stands in for the root, and the line walks up the chord from it
  const root = fitRange(bassPc(c), 33);
  // the next of the chord's root, 3rd and 5th more than a whole step above `m` (D# G# B on Emaj7/D#; E G C on C/E)
  const above = (m: number) => Math.min(...[0, c.third, ...c.fifths].map((r) => m + 3 + mod(c.root.pc + r - m - 3, 12)));
  // the half-note partner: the chord's 5th, or its root where the bass is the 5th (C/G: G, C)
  const slashFifth = (): number => { const f = root + mod(c.root.pc + (c.fifths[0] ?? 7) - root, 12); return f === root ? root + mod(c.root.pc - root, 12) : f; };
  const fifth = c.bass ? slashFifth() : root + (c.fifths[0] ?? 7);
  const nextRoot = fitRange(bassPc(chart.segAt(g + n).chord), 33);
  const bass = (off: number, midi: number, dur: number) => withBass && ev.push({ beat: g + off, dur, instrument: 'bass', midi, vel: 1 });

  if (feel === 'brazilian') {
    // two-feel with a pickup into each half: root (1, 2&), fifth (3, 4&)
    if (n >= 4) { bass(0, root, 1.4); bass(1.5, root, 0.45); bass(2, fifth, n - 2 - 0.6); bass(n - 0.5, fifth, 0.45); }
    else if (n >= 2) { bass(0, root, 1.4); bass(1.5, fifth, n - 1.5 - 0.05); }
    else bass(0, root, n * 0.95);
  } else if (walking) {
    const approach = (from: number) => (Math.abs(nextRoot + 1 - from) < Math.abs(nextRoot - 1 - from) ? nextRoot + 1 : nextRoot - 1);
    let line: number[];
    if (n >= 4) {
      const second = c.bass ? above(root) : root + c.third, third = c.bass ? above(second) : fifth;
      line = [root, second, third, approach(third), ...Array(n - 4).fill(third)];
    }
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
  if (feel === 'brazilian') {
    // straight-eighth anticipations on the clave's first bar: 1, 2&, 4
    if (n >= 4) { hit(0, 1.2, 1); hit(1.5, 0.4, 0.8); hit(3, 0.9, 0.85); }
    else if (n >= 2) { hit(0, 1.2, 1); hit(1.5, 0.4, 0.8); }
    else hit(0, 0.7, 0.9);
  } else if (n >= 4) { hit(0, 0.8, 1); hit(1 + SWING, 1.2, 0.85); } // Charleston
  else if (n >= 2) hit(0, 1.3, 1);
  else hit(0, 0.7, 0.9);
  return ev;
}

/** Cross-stick on a 3-2 bossa clave over two bars of 4: beats 1, 2&, 4 | 2, 3&. */
const CLAVE: [number[], number[]] = [[0, 1.5, 3], [1, 2.5]];

/**
 * Brazilian drums for one beat: even eighths on the cymbal, hi-hat foot on 2 and 4, kick on 1 and 3 with a
 * pickup on the "and" before each (the surdo's "ba-boom"), cross-stick on the clave. `barIndex` picks the clave bar.
 */
export function brazilianDrumEvents(g: number, beatInBar: number, barIndex: number): BackingEvent[] {
  const ev: BackingEvent[] = [
    { beat: g, dur: 0.5, instrument: 'ride', vel: 0.7 },
    { beat: g + 0.5, dur: 0.5, instrument: 'ride', vel: 0.45 },
  ];
  if (beatInBar % 2 === 1) ev.push({ beat: g, dur: 0.25, instrument: 'hat', vel: 0.6 });
  if (beatInBar % 2 === 0) ev.push({ beat: g, dur: 0.5, instrument: 'kick', vel: 0.9 });
  else ev.push({ beat: g + 0.5, dur: 0.5, instrument: 'kick', vel: 0.55 });
  for (const at of CLAVE[barIndex % 2]) {
    if (at >= beatInBar && at < beatInBar + 1) ev.push({ beat: g + at - beatInBar, dur: 0.25, instrument: 'rim', vel: 0.8 });
  }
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
    const { bar, beatInBar } = chart.barAt(b);
    const feel = o.feel ?? 'swing';
    out.push(...(feel === 'brazilian' ? brazilianDrumEvents(b, beatInBar, bar.index) : drumEvents(b, beatInBar, o.swing)));
    const seg = chart.segAt(b);
    if (seg.startBeat === mod(b, chart.totalBeats)) out.push(...segmentEvents(seg, b, chart, o.walking, o.comp ?? true, feel, o.bass ?? true));
    const half = chart.segAt(b + 0.5); // a chord that starts on the "and" of this beat
    if (half.startBeat === mod(b + 0.5, chart.totalBeats) && b + 0.5 < o.endBeat) out.push(...segmentEvents(half, b + 0.5, chart, o.walking, o.comp ?? true, feel, o.bass ?? true));
  }
  return out;
}
