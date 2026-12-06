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
  /** Added by a practice option (core/reharm), not written in the chart. */
  added?: 'tension' | 'approach';
}

export interface Bar {
  index: number;
  startBeat: number;
  beats: number; // time-signature numerator (quarter-note beats)
  segments: Segment[];
  repeat: boolean; // written as "%": the previous bar again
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
  repeat?: boolean; // a repeat of the previous bar ("%")
  added?: ('tension' | 'approach' | undefined)[]; // per chord: added by a practice option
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
    const bar: Bar = { index: bi, startBeat: beat, beats: spec.beats, segments: [], repeat: !!spec.repeat && bi > 0 };
    spec.chords.forEach((sym, ci) => {
      const added = spec.added?.[ci];
      const seg: Segment = { index: segments.length, sym, chord: parseChord(sym), startBeat: beat, beats: durs[ci], bar: bi, ...(added && { added }) };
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
      specs.push({ beats: beatsPerBar, chords: prev.chords.slice(), repeat: true });
      continue;
    }
    if (chords.length > beatsPerBar) {
      throw new Error(`Bar ${specs.length + 1} has ${chords.length} chords but only ${beatsPerBar} beats`);
    }
    specs.push({ beats: beatsPerBar, chords });
  }
  return buildChart(specs);
}

/** Bars drawn as one tile: a bar and the "%" repeats after it. */
export interface BarGroup {
  bars: Bar[];
  /** Chord labels across the tile: a chord held over the bar line is one label. */
  labels: { sym: string; beats: number; start: number; added?: Segment['added'] }[]; // start: chart-local beat
}

/**
 * Group bars for display: a "%" bar joins the bar before it, so a held chord reads as one long bar.
 * Groups never cross a row of `perRow` bars, so every bar keeps its place in the grid.
 */
export function barGroups(chart: Chart, perRow = 4): BarGroup[] {
  const groups: BarGroup[] = [];
  for (const bar of chart.bars) {
    const last = groups[groups.length - 1];
    if (last && bar.repeat && bar.index % perRow !== 0) last.bars.push(bar);
    else groups.push({ bars: [bar], labels: [] });
  }
  for (const g of groups) {
    for (const seg of g.bars.flatMap((b) => b.segments)) {
      const prev = g.labels[g.labels.length - 1];
      if (prev && prev.sym === seg.sym) prev.beats += seg.beats;
      else g.labels.push({ sym: seg.sym, beats: seg.beats, start: seg.startBeat, ...(seg.added && { added: seg.added }) });
    }
  }
  return groups;
}
