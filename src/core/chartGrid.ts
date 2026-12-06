// The chart builder's model: bars of beat cells, a chord or nothing ("" = the chord before carries on).
// Pure: read from a Chart, edited as a list, written back as chart text (the text stays the source of truth).
import { pageBars, parseChartText, splitBeats, type Chart } from './chart';
import { parseChord } from './chords';

export interface GridBar {
  beats: number;
  /** One per beat: a chord symbol, or "" where the chord before it carries on. */
  cells: string[];
  /**
   * The "and" of each beat, for a beat split in two: null = not split, "" = split but holding, else the chord that
   * starts on the "and". Absent when no beat is split.
   */
  ands?: (string | null)[];
  /** Opens a repeat (|:). */
  start?: boolean;
  /** Closes a repeat (:|), the section played this many times in all. */
  end?: number;
  /** In numbered ending n (bars in a row with the same number are one ending). */
  ending?: number;
}

/** The bar's repeat marks only, to carry them over when its cells change shape. */
const marksOf = (bar: GridBar): Pick<GridBar, 'start' | 'end' | 'ending'> =>
  ({ ...(bar.start && { start: true }), ...(bar.end !== undefined && { end: bar.end }), ...(bar.ending !== undefined && { ending: bar.ending }) });

/** The "and" of beat k: null when the beat isn't split. */
export const andOf = (bar: GridBar, k: number): string | null => bar.ands?.[k] ?? null;

/** Split beat k in two (an empty "and", holding), or join it again (dropping its "and" chord). */
export function toggleSplit(bar: GridBar, k: number): GridBar {
  const ands = bar.ands?.slice() ?? Array<string | null>(bar.beats).fill(null);
  ands[k] = ands[k] === null ? '' : null;
  return { beats: bar.beats, cells: bar.cells.slice(), ...(ands.some((a) => a !== null) && { ands }), ...marksOf(bar) };
}

/** Meters the builder offers, in quarter-note beats. */
export const GRID_METERS = [2, 3, 4, 5, 6, 7];

/** The chart's bars as cells: each chord on the beat it starts. With repeats, the bars as written, with their marks. */
export function gridFromChart(chart: Chart): GridBar[] {
  const form = chart.form?.written;
  return pageBars(chart).map((b, w) => {
    const cells = Array<string>(b.beats).fill('');
    const ands = Array<string | null>(b.beats).fill(null);
    for (const s of b.segments) {
      const at = s.startBeat - b.startBeat;
      if (Number.isInteger(at)) cells[at] = s.sym;
      else ands[Math.floor(at)] = s.sym;
    }
    const f = form?.[w];
    return {
      beats: b.beats, cells, ...(ands.some((a) => a !== null) && { ands }),
      ...(f?.start && { start: true }), ...(f?.end !== undefined && { end: f.end }), ...(f?.ending !== undefined && { ending: f.ending }),
    };
  });
}

export const emptyBar = (beats = 4): GridBar => ({ beats, cells: Array<string>(beats).fill('') });

/** A bar in another meter: cells past the new end are dropped, new ones carry the chord on. */
export function resizeBar(bar: GridBar, beats: number): GridBar {
  const cells = bar.cells.slice(0, beats);
  while (cells.length < beats) cells.push('');
  const ands = bar.ands?.slice(0, beats);
  while (ands && ands.length < beats) ands.push(null);
  return { beats, cells, ...(ands?.some((a) => a !== null) && { ands }), ...marksOf(bar) };
}

/** Why a cell can't be read, or null. Blank cells hold the chord before; the chart's first beat can't. */
export function cellError(bars: readonly GridBar[], bar: number, beat: number): string | null {
  const sym = bars[bar]?.cells[beat]?.trim() ?? '';
  if (!sym) return bar === 0 && beat === 0 ? 'The first beat needs a chord' : null;
  if (/[|%\s,]/.test(sym) || sym === '/' || sym === '.') return `"${sym}" isn't a chord`;
  try { parseChord(sym); return null; } catch (e) { return (e as Error).message; }
}

/** Why the "and" of a beat can't be read, or null. The text writes a chord on an "and" after a held beat only. */
export function andError(bars: readonly GridBar[], bar: number, beat: number): string | null {
  const sym = andOf(bars[bar], beat)?.trim() ?? '';
  if (!sym) return null;
  if (bars[bar].cells[beat]?.trim()) return 'Two chords in one beat: leave the beat empty, so the chord before carries on to the "and"';
  if (/[|%\s,]/.test(sym) || sym === '/' || sym === '.') return `"${sym}" isn't a chord`;
  try { parseChord(sym); return null; } catch (e) { return (e as Error).message; }
}

/** Every cell that can't be read, as "bar:beat" keys (0-based), "bar:beat&" for an "and". */
export function gridErrors(bars: readonly GridBar[]): Map<string, string> {
  const out = new Map<string, string>();
  bars.forEach((b, i) => b.cells.forEach((_, k) => {
    const e = cellError(bars, i, k);
    if (e) out.set(`${i}:${k}`, e);
    const a = andError(bars, i, k);
    if (a) out.set(`${i}:${k}&`, a);
  }));
  return out;
}

const same = (a: GridBar, b: GridBar) => a.beats === b.beats && a.cells.every((c, i) => c.trim() === b.cells[i].trim())
  && a.cells.every((_, i) => (andOf(a, i)?.trim() || '') === (andOf(b, i)?.trim() || ''));

/** One bar as text: plain chords where they split the bar evenly, else one token per beat with "/" holds. */
function barText(bar: GridBar): string {
  const cells = bar.cells.map((c) => c.trim());
  const ands = cells.map((_, k) => andOf(bar, k)?.trim() || '');
  if (ands.some(Boolean)) {
    // a token a beat; a beat with a chord on its "and" is "," (half held) and the chord, which fills out the beat
    const toks = cells.flatMap((c, k) => (ands[k] ? [',', ands[k]] : [c || '/']));
    while (toks.length > 1 && toks[toks.length - 1] === '/') toks.pop(); // the last chord takes the rest
    return toks.join(' ');
  }
  const starts = cells.flatMap((c, i) => (c ? [i] : []));
  if (!starts.length) return '/'; // the whole bar holds the chord before
  if (starts[0] === 0) {
    const durs = starts.map((s, i) => (starts[i + 1] ?? bar.beats) - s);
    const even = splitBeats(bar.beats, starts.length);
    if (durs.every((d, i) => d === even[i])) return starts.map((s) => cells[s]).join(' ');
  }
  // trailing holds can go: the last chord takes the rest of the bar
  let end = cells.length;
  while (end > 1 && !cells[end - 1] && end - 1 > starts[starts.length - 1]) end--;
  const toks = cells.slice(0, end).map((c) => c || '/');
  // ...but then a bar of fewer tokens with no "/" would read as an even split: keep one hold
  if (!toks.includes('/') && end < cells.length) toks.push('/');
  return toks.join(' ');
}

/**
 * The grid as chart text, `perLine` bars to a line; a meter is written where it changes, "%" for a bar repeated,
 * "|:" ":|" (x3) for repeats, "[1" for an ending and "]" after an ending that follows its repeat.
 */
export function gridToText(bars: readonly GridBar[], perLine = 4): string {
  let meter = 4;
  const pieces = bars.map((b, i) => {
    const ts = b.beats !== meter ? `${b.beats}/4 ` : '';
    meter = b.beats;
    let body = ts + (i > 0 && same(b, bars[i - 1]) && b.cells.some((c) => c.trim()) ? '%' : barText(b));
    const e = b.ending;
    if (e !== undefined && e !== bars[i - 1]?.ending) body = `[${e} ` + body;
    if (e !== undefined && e !== bars[i + 1]?.ending && b.end === undefined) body += ' ]';
    return { left: b.start ? '|:' : '|', body, right: b.end !== undefined ? ` :|${b.end > 2 ? ' x' + b.end : ''}` : '' };
  });
  const lines: string[] = [];
  for (let i = 0; i < pieces.length; i += perLine) {
    const line = pieces.slice(i, i + perLine);
    lines.push(line.map((p) => `${p.left} ${p.body}${p.right}`).join(' ') + (line[line.length - 1].right ? '' : ' |'));
  }
  return lines.join('\n');
}

/** Why the grid's repeats can't be played (an unclosed "|:", an ending away from its repeat…), or null. */
export function formError(bars: readonly GridBar[]): string | null {
  if (!bars.some((b) => b.start || b.end !== undefined || b.ending !== undefined)) return null;
  try { parseChartText(gridToText(bars)); return null; } catch (e) { return (e as Error).message; }
}

/** Chord qualities on the builder's palette: [symbol suffix, label]. */
export const QUALITIES: [string, string][] = [
  ['maj7', 'maj7'], ['6', '6'], ['m7', 'm7'], ['m6', 'm6'], ['mMaj7', 'mMaj7'], ['7', '7'], ['9', '9'], ['13', '13'],
  ['7b9', '7b9'], ['7#9', '7#9'], ['7#11', '7#11'], ['7alt', '7alt'], ['7sus4', '7sus4'], ['m7b5', 'ø7'], ['dim7', 'o7'],
  ['maj7#11', 'maj7#11'], ['m9', 'm9'], ['m11', 'm11'], ['maj9', 'maj9'], ['7b13', '7b13'],
];

export const ROOTS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

/** A cell's symbol with a new root, its quality kept ("Dm7" + "G" = "Gm7"); a blank cell becomes the bare root. */
export function withRoot(sym: string, root: string): string {
  const m = /^[A-G](?:b|#)?(.*)$/.exec(sym.trim());
  return root + (m ? m[1] : '');
}

/** A cell's symbol with a new quality, its root kept (C if it had none). Slash basses are dropped. */
export function withQuality(sym: string, q: string): string {
  const m = /^([A-G](?:b|#)?)/.exec(sym.trim());
  return (m ? m[1] : 'C') + q;
}
