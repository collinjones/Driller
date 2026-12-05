// The chart model: bars (with their own length in beats) holding chord segments.
// Formats (text today; MusicXML / iReal later) are importers that produce a Chart.
import { parseChord, type Chord } from './chords';
import { mod } from './notes';

export interface Segment {
  index: number;
  sym: string;
  chord: Chord;
  startBeat: number; // chart-local beat where this chord starts
  beats: number;
  bar: number;
}

export interface Bar {
  index: number;
  startBeat: number;
  beats: number; // time-signature numerator (quarter-note beats)
  segments: Segment[];
}

export interface BarPosition {
  bar: Bar;
  beatInBar: number;
}

export interface Chart {
  bars: Bar[];
  segments: Segment[];
  totalBeats: number;
  /** Segment sounding at a global beat (wraps around for later choruses). */
  segAt(globalBeat: number): Segment;
  /** Bar and beat-in-bar for a global beat. */
  barAt(globalBeat: number): BarPosition;
}

export interface BarSpec {
  beats: number;
  chords: string[];
  durations?: number[]; // beats per chord; defaults to an even split
}

/** Split `beats` over `n` chords: even when possible, otherwise extra beats go to the earlier chords. */
export function splitBeats(beats: number, n: number): number[] {
  const base = Math.floor(beats / n);
  const extra = beats - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

export function buildChart(specs: BarSpec[]): Chart {
  if (!specs.length) throw new Error('Chart is empty');
  const bars: Bar[] = [];
  const segments: Segment[] = [];
  let beat = 0;
  specs.forEach((spec, bi) => {
    if (spec.chords.length > spec.beats) throw new Error(`Bar ${bi + 1} has more chords than beats`);
    const durs = spec.durations ?? splitBeats(spec.beats, spec.chords.length);
    const bar: Bar = { index: bi, startBeat: beat, beats: spec.beats, segments: [] };
    spec.chords.forEach((sym, ci) => {
      const seg: Segment = { index: segments.length, sym, chord: parseChord(sym), startBeat: beat, beats: durs[ci], bar: bi };
      segments.push(seg);
      bar.segments.push(seg);
      beat += durs[ci];
    });
    bars.push(bar);
  });
  const totalBeats = beat;
  const beatToSeg: Segment[] = new Array(totalBeats);
  const beatToBar: Bar[] = new Array(totalBeats);
  for (const s of segments) for (let b = s.startBeat; b < s.startBeat + s.beats; b++) beatToSeg[b] = s;
  for (const b of bars) for (let k = 0; k < b.beats; k++) beatToBar[b.startBeat + k] = b;

  return {
    bars, segments, totalBeats,
    segAt: (g) => beatToSeg[mod(Math.floor(g), totalBeats)],
    barAt: (g) => {
      const local = mod(Math.floor(g), totalBeats);
      const bar = beatToBar[local];
      return { bar, beatInBar: local - bar.startBeat };
    },
  };
}

/**
 * Text chart format.
 *   | Dm7 G7 | Cmaj7 | % |       bars split by "|"; chords in a bar share it evenly
 *   3/4 | Cm7 | F7 |             a time signature applies to the bars after it
 *   "%" repeats the previous bar.
 */
export function parseChartText(text: string): Chart {
  const specs: BarSpec[] = [];
  let beatsPerBar = 4;
  for (const piece of text.replace(/\n/g, ' ').split('|')) {
    const toks = piece.trim().split(/\s+/).filter(Boolean);
    const chords: string[] = [];
    for (const tok of toks) {
      const ts = /^(\d+)\/(\d+)$/.exec(tok);
      if (ts) {
        if (ts[2] !== '4') throw new Error(`Only x/4 time signatures are supported (got ${tok})`);
        beatsPerBar = +ts[1];
      } else chords.push(tok);
    }
    if (!chords.length) continue;
    if (chords.length === 1 && chords[0] === '%') {
      const prev = specs[specs.length - 1];
      if (!prev) throw new Error('"%" with no previous bar');
      specs.push({ beats: beatsPerBar, chords: prev.chords.slice() });
      continue;
    }
    if (chords.length > beatsPerBar) {
      throw new Error(`Bar ${specs.length + 1} has ${chords.length} chords but only ${beatsPerBar} beats`);
    }
    specs.push({ beats: beatsPerBar, chords });
  }
  return buildChart(specs);
}
