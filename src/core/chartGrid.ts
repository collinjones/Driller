// The chart builder's model: bars of beat cells, a chord or nothing ("" = the chord before carries on).
// Pure: read from a Chart, edited as a list, written back as chart text (the text stays the source of truth).
import { splitBeats, type Chart } from './chart';
import { parseChord } from './chords';

export interface GridBar {
  beats: number;
  /** One per beat: a chord symbol, or "" where the chord before it carries on. */
  cells: string[];
}

/** Meters the builder offers, in quarter-note beats. */
export const GRID_METERS = [2, 3, 4, 5, 6, 7];

/** The chart's bars as cells: each chord on the beat it starts. */
export function gridFromChart(chart: Chart): GridBar[] {
  return chart.bars.map((b) => {
    const cells = Array<string>(b.beats).fill('');
    for (const s of b.segments) cells[s.startBeat - b.startBeat] = s.sym;
    return { beats: b.beats, cells };
  });
}

export const emptyBar = (beats = 4): GridBar => ({ beats, cells: Array<string>(beats).fill('') });

/** A bar in another meter: cells past the new end are dropped, new ones carry the chord on. */
export function resizeBar(bar: GridBar, beats: number): GridBar {
  const cells = bar.cells.slice(0, beats);
  while (cells.length < beats) cells.push('');
  return { beats, cells };
}

/** Why a cell can't be read, or null. Blank cells hold the chord before; the chart's first beat can't. */
export function cellError(bars: readonly GridBar[], bar: number, beat: number): string | null {
  const sym = bars[bar]?.cells[beat]?.trim() ?? '';
  if (!sym) return bar === 0 && beat === 0 ? 'The first beat needs a chord' : null;
  if (/[|%\s]/.test(sym) || sym === '/' || sym === '.') return `"${sym}" isn't a chord`;
  try { parseChord(sym); return null; } catch (e) { return (e as Error).message; }
}

/** Every cell that can't be read, as "bar:beat" keys (0-based). */
export function gridErrors(bars: readonly GridBar[]): Map<string, string> {
  const out = new Map<string, string>();
  bars.forEach((b, i) => b.cells.forEach((_, k) => {
    const e = cellError(bars, i, k);
    if (e) out.set(`${i}:${k}`, e);
  }));
  return out;
}

const same = (a: GridBar, b: GridBar) => a.beats === b.beats && a.cells.every((c, i) => c.trim() === b.cells[i].trim());

/** One bar as text: plain chords where they split the bar evenly, else one token per beat with "/" holds. */
function barText(bar: GridBar): string {
  const cells = bar.cells.map((c) => c.trim());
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

/** The grid as chart text, `perLine` bars to a line; a meter is written where it changes, "%" for a bar repeated. */
export function gridToText(bars: readonly GridBar[], perLine = 4): string {
  let meter = 4;
  const pieces = bars.map((b, i) => {
    const ts = b.beats !== meter ? `${b.beats}/4 ` : '';
    meter = b.beats;
    return ts + (i > 0 && same(b, bars[i - 1]) && b.cells.some((c) => c.trim()) ? '%' : barText(b));
  });
  const lines: string[] = [];
  for (let i = 0; i < pieces.length; i += perLine) lines.push('| ' + pieces.slice(i, i + perLine).join(' | ') + ' |');
  return lines.join('\n');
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
