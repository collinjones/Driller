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

/** A beat with no new chord in a bar: "/" (lead-sheet slash) or ".". */
export const isHold = (tok: string): boolean => tok === '/' || tok === '.';

/** Longest bar the text format takes, in quarter-note beats. */
export const MAX_BAR_BEATS = 12;

/**
 * Text chart format.
 *   | Dm7 G7 | Cmaj7 | % |       bars split by "|"; chords in a bar share it evenly
 *   | Dm7 / G7 C7 |              "/" (or ".") holds the chord before it one more beat: 2 + 1 + 1
 *   | / / F7 Bb7 |               a bar starting on "/" carries on the chord of the bar before
 *   3/4 | Cm7 | F7 |             a time signature applies to its bar and the bars after it
 *   "%" repeats the previous bar.
 * With a "/" in a bar, every token is one beat and the last chord takes any beats left over.
 */
export function parseChartText(text: string): Chart {
  const specs: BarSpec[] = [];
  let beatsPerBar = 4;
  for (const piece of text.replace(/\n/g, ' ').split('|')) {
    const toks = piece.trim().split(/\s+/).filter(Boolean);
    const cells: string[] = [];
    for (const tok of toks) {
      const ts = /^(\d+)\/(\d+)$/.exec(tok);
      if (ts) {
        if (ts[2] !== '4') throw new Error(`Only x/4 time signatures are supported, counted in quarter notes (got ${tok}; try ${ts[2] === '8' && +ts[1] % 2 === 0 ? `${+ts[1] / 2}/4` : 'a /4 meter'})`);
        const n = +ts[1];
        if (n < 1 || n > MAX_BAR_BEATS) throw new Error(`A bar can be 1 to ${MAX_BAR_BEATS} beats long (got ${tok})`);
        beatsPerBar = n;
      } else cells.push(tok);
    }
    if (!cells.length) continue;
    const bar = specs.length + 1;
    if (cells.length === 1 && cells[0] === '%') {
      const prev = specs[specs.length - 1];
      if (!prev) throw new Error('"%" with no previous bar');
      const same = prev.beats === beatsPerBar;
      specs.push({ beats: beatsPerBar, chords: prev.chords.slice(), ...(same && prev.durations && { durations: prev.durations.slice() }), repeat: true });
      continue;
    }
    if (cells.includes('%')) throw new Error(`Bar ${bar}: "%" goes in a bar of its own`);
    if (cells.length > beatsPerBar) {
      throw new Error(`Bar ${bar} has ${cells.length} ${cells.some(isHold) ? 'beats written' : 'chords'} but only ${beatsPerBar} beats`);
    }
    if (!cells.some(isHold)) { specs.push({ beats: beatsPerBar, chords: cells }); continue; }
    // one token per beat: a chord starts on its beat, a hold carries the chord before it on
    const chords: string[] = [], durations: number[] = [];
    cells.forEach((c, i) => {
      if (!isHold(c)) { chords.push(c); durations.push(1); return; }
      if (i > 0) { durations[durations.length - 1]++; return; }
      const prev = specs[specs.length - 1];
      if (!prev) throw new Error(`Bar ${bar} starts with "${c}": there's no chord before it to hold`);
      chords.push(prev.chords[prev.chords.length - 1]);
      durations.push(1);
    });
    durations[durations.length - 1] += beatsPerBar - cells.length;
    specs.push({ beats: beatsPerBar, chords, durations });
  }
  return buildChart(specs);
}

/** Bars `from`–`to` (0-based, inclusive) as a chart of their own: a section to loop. */
export function sliceChart(chart: Chart, from: number, to: number): Chart {
  const lo = Math.max(0, Math.min(from, to)), hi = Math.min(chart.bars.length - 1, Math.max(from, to));
  return buildChart(chart.bars.slice(lo, hi + 1).map((b, i) => ({
    beats: b.beats,
    chords: b.segments.map((s) => s.sym),
    durations: b.segments.map((s) => s.beats),
    added: b.segments.map((s) => s.added),
    repeat: i > 0 && b.repeat,
  })));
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
