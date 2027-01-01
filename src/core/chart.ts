// The chart model: bars (with their own length in beats) holding chord segments.
// Formats are importers that produce a Chart: the app's chart text; iReal Pro's notation, read as that text (core/ireal).
import { parseChord, type Chord } from './chords';
import { mod } from './notes';
import { irealToChartText, looksLikeIReal, parseIReal } from './ireal';

export interface Segment {
  index: number;
  sym: string;
  chord: Chord;
  startBeat: number; // chart-local beat where this chord starts
  beats: number;
  bar: number;
  /** Added by a practice option (core/reharm; 'dark': Think's Darkest setting; 'dial': its dial's colours on the chord), not written in the chart. */
  added?: 'tension' | 'approach' | 'sub' | 'dark' | 'dial' | 'passing';
  /** A passing diminished (`reharm.passingDims`): the chord it passes between inversions of. */
  over?: Chord;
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
  /** The chart as written, when it has repeats: `bars` are as played, the form maps them to the bars on the page. */
  form?: Form;
}

/** A bar as written on the page. */
export interface FormBar {
  /** The played bar of its first time through. */
  first: number;
  /** Opens a repeat (|:). */
  start?: boolean;
  /** Closes a repeat (:|), played this many times in all. */
  end?: number;
  /** In a numbered ending (1., 2.: [1 [2), played on that time through. */
  ending?: number;
}

/** Where a played bar is on the page. */
export interface PlayedBar {
  /** Its written bar. */
  written: number;
  /** Time through its repeat (1-based) of `of`; 1 of 1 outside repeats. */
  pass: number;
  of: number;
  /** The written bar closing its repeat (:|), -1 outside repeats. */
  end: number;
}

export interface Form {
  written: FormBar[];
  played: PlayedBar[];
}

export interface BarSpec {
  beats: number;
  chords: string[];
  durations?: number[]; // beats per chord; defaults to an even split
  repeat?: boolean; // a repeat of the previous bar ("%")
  added?: (Segment['added'])[]; // per chord: added by a practice option
}

/** Split `beats` over `n` chords: even when possible, otherwise extra beats go to the earlier chords. */
export function splitBeats(beats: number, n: number): number[] {
  const base = Math.floor(beats / n);
  const extra = beats - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

const EPS = 1e-6;

export function buildChart(specs: BarSpec[], form?: Form): Chart {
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
  const beatToBar: Bar[] = new Array(totalBeats);
  for (const b of bars) for (let k = 0; k < b.beats; k++) beatToBar[b.startBeat + k] = b;

  return {
    bars, segments, totalBeats, ...(form && { form }),
    segAt: (g) => {
      // exact, so a chord on a half beat (2&) takes over from its own moment, not from the next whole beat
      const local = mod(g, totalBeats);
      const segs = beatToBar[Math.floor(local + EPS)].segments;
      let hit = segs[0];
      for (const s of segs) if (s.startBeat <= local + EPS) hit = s;
      return hit;
    },
    barAt: (g) => {
      const local = mod(Math.floor(g), totalBeats);
      const bar = beatToBar[local];
      return { bar, beatInBar: local - bar.startBeat };
    },
  };
}

/** A beat with no new chord in a bar: "/" (lead-sheet slash) or ".". */
export const isHold = (tok: string): boolean => tok === '/' || tok === '.';
/** Half a beat with no new chord: ",". */
export const isHalfHold = (tok: string): boolean => tok === ',';

/** Longest bar the text format takes, in quarter-note beats. */
export const MAX_BAR_BEATS = 12;

/**
 * Text chart format.
 *   | Dm7 G7 | Cmaj7 | % |       bars split by "|"; chords in a bar share it evenly
 *   | Dm7 / G7 C7 |              "/" (or ".") holds the chord before it one more beat: 2 + 1 + 1
 *   | / / F7 Bb7 |               a bar starting on "/" carries on the chord of the bar before
 *   3/4 | Cmaj7 , G7 |           "," holds half a beat: Cmaj7 on 1, G7 on the 2&; a chord on a half beat fills out its beat
 *   3/4 | Cm7 | F7 |             a time signature applies to its bar and the bars after it
 *   "%" repeats the previous bar.
 *   |: Cmaj7 | A7 | Dm7 | G7 :|  a repeat: played twice; ":| x3" three times. With no "|:", back to the start
 *                                (or to the bar after the last ":|")
 *   |: C | A7 | [1 Dm7 | G7 :| [2 Dm7 G7 | C ||   numbered endings: [1 on the first time, [2 the last; the last
 *                                ending runs to "]" or "||" (else as long as the first ending)
 * With a "/" or "," in a bar, every token is one beat ("," half a beat) and the last chord takes any beats left over.
 */
export function parseChartText(text: string): Chart {
  if (looksLikeIReal(text)) {
    // iReal Pro's notation (a song's music, or a link: its first song) reads as the chart text it stands for
    const song = parseIReal(text)?.songs[0];
    return parseChartText(irealToChartText(song ? song.music : text));
  }
  const specs: WrittenSpec[] = [];
  let beatsPerBar = 4;
  let nextStart = false, nextEnding: number | undefined;
  const src = text.replace(/\n/g, ' ')
    .replace(/:\|\|?(?:\s*[x×](\d+)\b)?/g, (_m, n: string | undefined) => ` @end${n ?? ''} |`)
    .replace(/\|\|?:/g, '| @start ')
    .replace(/\|\|/g, '| @close |');
  for (const piece of src.split('|')) {
    const toks = piece.trim().split(/\s+/).filter(Boolean);
    const cells: string[] = [];
    let start = false, end: number | undefined, ending: number | undefined, close = false;
    for (const tok of toks) {
      const ts = /^(\d+)\/(\d+)$/.exec(tok);
      const endM = /^@end(\d*)$/.exec(tok), endingM = /^\[(\d+)\.?$/.exec(tok);
      if (tok === '@start') start = true;
      else if (endM) {
        end = endM[1] ? +endM[1] : 2;
        if (end < 2 || end > 16) throw new Error(`A repeat plays 2 to 16 times (got x${end})`);
      } else if (tok === '@close' || tok === ']') close = true;
      else if (endingM) {
        ending = +endingM[1];
        if (ending < 1 || ending > 16) throw new Error(`Endings are numbered 1 to 16 (got [${ending})`);
      } else if (ts) {
        if (ts[2] !== '4') throw new Error(`Only x/4 time signatures are supported, counted in quarter notes (got ${tok}; try ${ts[2] === '8' && +ts[1] % 2 === 0 ? `${+ts[1] / 2}/4` : 'a /4 meter'})`);
        const n = +ts[1];
        if (n < 1 || n > MAX_BAR_BEATS) throw new Error(`A bar can be 1 to ${MAX_BAR_BEATS} beats long (got ${tok})`);
        beatsPerBar = n;
      } else cells.push(tok);
    }
    if (!cells.length) {
      // markers on their own: a start or an ending opens the next bar, an end or a close shuts the one before
      if (start) nextStart = true;
      if (ending !== undefined) nextEnding = ending;
      if (end !== undefined || close) {
        const prev = specs[specs.length - 1];
        if (!prev) throw new Error(`"${end !== undefined ? ':|' : '||'}" with no bar before it`);
        if (end !== undefined) prev.end = end;
        if (close) prev.close = true;
      }
      continue;
    }
    const marks = { start: start || nextStart, end, endingMark: ending ?? nextEnding, close };
    nextStart = false; nextEnding = undefined;
    const bar = specs.length + 1;
    if (cells.length === 1 && cells[0] === '%') {
      const prev = specs[specs.length - 1];
      if (!prev) throw new Error('"%" with no previous bar');
      const same = prev.beats === beatsPerBar;
      specs.push({ beats: beatsPerBar, chords: prev.chords.slice(), ...(same && prev.durations && { durations: prev.durations.slice() }), repeat: true, ...marks });
      continue;
    }
    if (cells.includes('%')) throw new Error(`Bar ${bar}: "%" goes in a bar of its own`);
    const timed = cells.some((c) => isHold(c) || isHalfHold(c));
    if (!timed && cells.length > beatsPerBar) {
      throw new Error(`Bar ${bar} has ${cells.length} chords but only ${beatsPerBar} beats`);
    }
    if (!timed) { specs.push({ beats: beatsPerBar, chords: cells, ...marks }); continue; }
    // one token per beat ("," half of one): a chord starts where the one before ends and fills out its beat
    const chords: string[] = [], durations: number[] = [];
    let at = 0;
    cells.forEach((c) => {
      const half = isHalfHold(c);
      if (!isHold(c) && !half) {
        const len = Number.isInteger(at) ? 1 : Math.ceil(at) - at; // a chord on a half beat: to the next beat
        chords.push(c); durations.push(len); at += len; return;
      }
      const len = half ? 0.5 : 1;
      if (!chords.length) {
        const prev = specs[specs.length - 1];
        if (!prev) throw new Error(`Bar ${bar} starts with "${c}": there's no chord before it to hold`);
        chords.push(prev.chords[prev.chords.length - 1]);
        durations.push(len);
      } else durations[durations.length - 1] += len;
      at += len;
    });
    if (at > beatsPerBar + 1e-9) throw new Error(`Bar ${bar} has ${at} beats written but only ${beatsPerBar} beats`);
    durations[durations.length - 1] += beatsPerBar - at;
    specs.push({ beats: beatsPerBar, chords, durations, ...marks });
  }
  if (nextStart || nextEnding !== undefined) throw new Error(`"${nextStart ? '|:' : '[' + nextEnding}" with no bar after it`);
  if (!specs.some((w) => w.start || w.end !== undefined || w.endingMark !== undefined)) return buildChart(specs);
  const form = playForm(specs);
  return buildChart(form.played.map((p, i) => {
    const { beats, chords, durations, repeat } = specs[p.written];
    // "%" joins the bar before only where that bar comes before it as played too
    return { beats, chords, ...(durations && { durations }), repeat: !!repeat && i > 0 && form.played[i - 1].written === p.written - 1 };
  }), form);
}

/** A bar as parsed, with its repeat marks. */
interface WrittenSpec extends BarSpec {
  start?: boolean;
  end?: number;
  endingMark?: number;
  close?: boolean;
}

/** The order the written bars play in, through repeats and endings. */
function playForm(ws: WrittenSpec[]): Form {
  const n = ws.length;
  const where = (w: number) => `bar ${w + 1}`;
  interface Repeat { s: number; e: number; times: number; body: number[]; inside: { k: number; bars: number[] }[]; final: number[] }
  const repeats: Repeat[] = [];
  const ending: (number | undefined)[] = Array(n).fill(undefined);
  let open: number | null = null, after = 0; // an explicit "|:", and where an implicit repeat would start
  for (let w = 0; w < n; w++) {
    if (ws[w].start) {
      if (open !== null) throw new Error(`Repeats can't be nested: a second "|:" at ${where(w)} before the ":|"`);
      open = w;
    }
    if (ws[w].end === undefined) continue;
    const s = open ?? after;
    // numbered endings inside: each from its mark to the next one, the last up to this ":|"
    const marks: number[] = [];
    for (let k = s; k <= w; k++) if (ws[k].endingMark !== undefined) marks.push(k);
    const inside = marks.map((m, i) => ({ k: ws[m].endingMark!, bars: range(m, (marks[i + 1] ?? w + 1) - 1) }));
    const body = range(s, (marks[0] ?? w + 1) - 1);
    if (!body.length) throw new Error(`The repeat at ${where(s)} starts with an ending`);
    // the ending after the ":|": up to "]" / "||", else as long as the first ending
    let final: number[] = [];
    if (w + 1 < n && ws[w + 1].endingMark !== undefined) {
      const firstLen = inside[0]?.bars.length ?? 1;
      const stop = (k: number) => k + 1 >= n || ws[k].end !== undefined || !!ws[k + 1].start || ws[k + 1].endingMark !== undefined;
      let last = -1;
      for (let k = w + 1; k < n; k++) {
        if (ws[k].close) { last = k; break; }
        if (stop(k)) break;
      }
      if (last < 0) for (last = w + 1; last - w < firstLen && !stop(last);) last++;
      final = range(w + 1, last);
    }
    for (const e of inside) for (const k of e.bars) ending[k] = e.k;
    for (const k of final) ending[k] = ws[w + 1].endingMark;
    repeats.push({ s, e: w, times: ws[w].end!, body, inside, final });
    open = null;
    after = (final.length ? final[final.length - 1] : w) + 1;
  }
  if (open !== null) throw new Error(`The repeat at ${where(open)} has no ":|"`);
  ws.forEach((x, w) => {
    if (x.endingMark !== undefined && ending[w] === undefined) throw new Error(`The ending [${x.endingMark} at ${where(w)} isn't next to a repeat`);
  });

  const played: PlayedBar[] = [];
  for (let w = 0; w < n;) {
    const r = repeats.find((x) => x.s === w);
    if (!r) {
      played.push({ written: w, pass: 1, of: 1, end: -1 });
      w++;
      continue;
    }
    for (let pass = 1; pass <= r.times; pass++) {
      const bars = r.body.slice();
      if (r.inside.length && !(pass === r.times && r.final.length)) {
        // the ending for this time through: the highest numbered one up to it
        const fit = r.inside.filter((e) => e.k <= pass);
        bars.push(...(fit.length ? fit.reduce((a, b) => (b.k > a.k ? b : a)) : r.inside[0]).bars);
      }
      for (const b of bars) played.push({ written: b, pass, of: r.times, end: r.e });
    }
    for (const b of r.final) played.push({ written: b, pass: 1, of: 1, end: -1 });
    w = (r.final.length ? r.final[r.final.length - 1] : r.e) + 1;
  }
  const written: FormBar[] = ws.map((x, w) => {
    const first = played.findIndex((p) => p.written === w);
    if (first < 0) throw new Error(`The ending at ${where(w)} is never played: number the endings 1, 2, … up to the repeat's count`);
    return { first, ...(x.start && { start: true }), ...(x.end !== undefined && { end: x.end }), ...(ending[w] !== undefined && { ending: ending[w] }) };
  });
  return { written, played };
}

const range = (a: number, b: number): number[] => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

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
  /** Their places on the page (written bar numbers, 0-based): the same as the bars' own without repeats. */
  written: number[];
  /** Chord labels across the tile: a chord held over the bar line is one label. */
  labels: { sym: string; beats: number; start: number; added?: Segment['added'] }[]; // start: chart-local beat
  /** Its first chord is the one the bar before ended on: drawn as "%". Not at a row's start, a repeat sign or an ending, where the name is written. */
  again?: boolean;
}

/** The bars as written on the page: each one's first time through when the chart has repeats. */
export function pageBars(chart: Chart): Bar[] {
  return chart.form ? chart.form.written.map((w) => chart.bars[w.first]) : chart.bars;
}

/**
 * Group bars for display: a "%" bar joins the bar before it, so a held chord reads as one long bar.
 * Groups never cross a row of `perRow` bars, so every bar keeps its place in the grid, nor a repeat sign or an ending.
 * With repeats, the bars are the page's: each written once.
 */
export function barGroups(chart: Chart, perRow = 4): BarGroup[] {
  const groups: BarGroup[] = [];
  const form = chart.form?.written;
  pageBars(chart).forEach((bar, w) => {
    const last = groups[groups.length - 1];
    const apart = form && (form[w].start || form[w - 1]?.end !== undefined || form[w].ending !== form[w - 1]?.ending);
    if (last && bar.repeat && w % perRow !== 0 && !apart) { last.bars.push(bar); last.written.push(w); }
    else {
      const prev = last?.bars[last.bars.length - 1].segments.at(-1);
      const again = !!prev && w % perRow !== 0 && !apart && prev.sym === bar.segments[0]?.sym;
      groups.push({ bars: [bar], written: [w], labels: [], ...(again && { again }) });
    }
  });
  for (const g of groups) {
    for (const seg of g.bars.flatMap((b) => b.segments)) {
      const prev = g.labels[g.labels.length - 1];
      if (prev && prev.sym === seg.sym) prev.beats += seg.beats;
      else g.labels.push({ sym: seg.sym, beats: seg.beats, start: seg.startBeat, ...(seg.added && { added: seg.added }) });
    }
  }
  return groups;
}

/**
 * A beat as drawn (its bar's first time through) as played on the time through in view, where the player is at played
 * bar `at` (-1: not started): the next time that bar is played from `at` on, or if it isn't played again, the last
 * time it was. So on a repeat's 2nd time, its bars read as the 2nd time's, ahead and behind. Identity without repeats.
 */
export function passBeat(chart: Chart, drawnBeat: number, at: number): number {
  if (!chart.form) return drawnBeat;
  const { bar, beatInBar } = chart.barAt(drawnBeat);
  const w = chart.form.played[bar.index].written;
  const times = chart.form.played.flatMap((p, i) => (p.written === w ? [i] : []));
  const i = times.find((k) => k >= at) ?? times[times.length - 1];
  return chart.bars[i].startBeat + beatInBar + (drawnBeat - Math.floor(drawnBeat));
}

/** A chart-local beat as drawn: the same beat in its bar's first time through (identity without repeats). */
export function pageBeat(chart: Chart, chartBeat: number): number {
  if (!chart.form) return chartBeat;
  const { bar, beatInBar } = chart.barAt(chartBeat);
  const first = chart.bars[chart.form.written[chart.form.played[bar.index].written].first];
  return first.startBeat + beatInBar + (chartBeat - Math.floor(chartBeat));
}
